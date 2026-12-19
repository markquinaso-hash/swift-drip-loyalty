-- Swift Drip Digital Loyalty — initial Supabase schema
-- Run in Supabase SQL Editor using a project owner account.
-- Customer-facing tokens are random and stored only as SHA-256 hashes.
create extension if not exists pgcrypto;

create table if not exists public.branches (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.staff_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null,
  role text not null check (role in ('barista','manager','owner')),
  branch_id uuid references public.branches(id),
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.loyalty_settings (
  id boolean primary key default true check (id),
  stamps_required integer not null default 10 check (stamps_required between 2 and 50),
  reward_name text not null default 'One free medium drink',
  updated_at timestamptz not null default now()
);
insert into public.loyalty_settings(id, stamps_required, reward_name)
values (true, 10, 'One free medium drink') on conflict (id) do nothing;

create table if not exists public.customers (
  id uuid primary key default gen_random_uuid(),
  customer_code text not null unique,
  token_hash text not null unique,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.stamp_transactions (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.customers(id),
  branch_id uuid not null references public.branches(id),
  staff_user_id uuid not null references auth.users(id),
  receipt_reference text not null,
  action text not null check (action in ('stamp','redemption','reversal')),
  stamp_delta integer not null,
  created_at timestamptz not null default now(),
  unique(branch_id, receipt_reference)
);
create index if not exists stamp_transactions_customer_created_idx
  on public.stamp_transactions(customer_id, created_at desc);

alter table public.branches enable row level security;
alter table public.staff_profiles enable row level security;
alter table public.loyalty_settings enable row level security;
alter table public.customers enable row level security;
alter table public.stamp_transactions enable row level security;

-- No direct table access is granted to anonymous customers.
revoke all on public.branches, public.staff_profiles, public.loyalty_settings,
  public.customers, public.stamp_transactions from anon, authenticated;
grant select on public.staff_profiles to authenticated;

create or replace function public.current_staff()
returns public.staff_profiles
language sql stable security definer
set search_path = public
as $$
  select p from public.staff_profiles p
  where p.user_id = auth.uid() and p.active = true
  limit 1;
$$;

create or replace function public.create_loyalty_card()
returns jsonb
language plpgsql security definer
set search_path = public, extensions
as $$
declare
  v_token text;
  v_customer public.customers;
  v_required integer;
begin
  v_token := encode(gen_random_bytes(32), 'hex');
  insert into public.customers(customer_code, token_hash)
  values ('SD-' || upper(substr(encode(gen_random_bytes(5), 'hex'), 1, 8)),
          encode(digest(v_token, 'sha256'), 'hex'))
  returning * into v_customer;
  select stamps_required into v_required from public.loyalty_settings where id = true;
  return jsonb_build_object(
    'card_token', v_token,
    'card', jsonb_build_object('customer_code', v_customer.customer_code,
      'stamp_count', 0, 'stamps_required', v_required)
  );
end;
$$;

create or replace function public.get_loyalty_card(p_token text)
returns jsonb
language plpgsql security definer
set search_path = public, extensions
as $$
declare
  v_customer public.customers;
  v_count integer;
  v_required integer;
begin
  if p_token is null or length(p_token) < 40 or length(p_token) > 100 then
    raise exception 'Invalid loyalty card.';
  end if;
  select * into v_customer from public.customers
  where token_hash = encode(digest(p_token, 'sha256'), 'hex') and active = true;
  if not found then raise exception 'Card not found or inactive.'; end if;
  select coalesce(sum(stamp_delta),0)::integer into v_count
    from public.stamp_transactions where customer_id = v_customer.id;
  select stamps_required into v_required from public.loyalty_settings where id = true;
  return jsonb_build_object('customer_code', v_customer.customer_code,
    'stamp_count', greatest(v_count,0), 'stamps_required', v_required);
end;
$$;

create or replace function public.staff_lookup_card(p_token text)
returns jsonb
language plpgsql security definer
set search_path = public, extensions
as $$
declare
  v_staff public.staff_profiles;
  v_customer public.customers;
  v_count integer;
  v_required integer;
begin
  select * into v_staff from public.current_staff();
  if v_staff.user_id is null then raise exception 'Staff access required.'; end if;
  select * into v_customer from public.customers
    where token_hash = encode(digest(p_token, 'sha256'), 'hex') and active = true;
  if not found then raise exception 'Card not found or inactive.'; end if;
  select coalesce(sum(stamp_delta),0)::integer into v_count
    from public.stamp_transactions where customer_id = v_customer.id;
  select stamps_required into v_required from public.loyalty_settings where id = true;
  return jsonb_build_object('customer_code',v_customer.customer_code,
    'stamp_count',greatest(v_count,0),'stamps_required',v_required);
end;
$$;

create or replace function public.staff_issue_stamp(p_token text, p_receipt_reference text)
returns jsonb
language plpgsql security definer
set search_path = public, extensions
as $$
declare
  v_staff public.staff_profiles;
  v_customer public.customers;
  v_count integer;
  v_required integer;
begin
  select * into v_staff from public.current_staff();
  if v_staff.user_id is null then raise exception 'Staff access required.'; end if;
  if v_staff.branch_id is null then raise exception 'Your staff account has no assigned branch.'; end if;
  if p_receipt_reference is null or length(trim(p_receipt_reference)) < 3 then
    raise exception 'Enter a valid receipt or order reference.';
  end if;
  select * into v_customer from public.customers
    where token_hash = encode(digest(p_token, 'sha256'), 'hex') and active = true
    for update;
  if not found then raise exception 'Card not found or inactive.'; end if;

  select stamps_required into v_required from public.loyalty_settings where id = true;
  select coalesce(sum(stamp_delta),0)::integer into v_count
    from public.stamp_transactions where customer_id = v_customer.id;

  if v_count >= v_required then
    raise exception 'Customer has a reward available. Redeem it before adding more stamps.';
  end if;

  insert into public.stamp_transactions(customer_id, branch_id, staff_user_id,
    receipt_reference, action, stamp_delta)
  values (v_customer.id, v_staff.branch_id, auth.uid(), trim(p_receipt_reference), 'stamp', 1);

  v_count := v_count + 1;
  return jsonb_build_object('customer_code',v_customer.customer_code,
    'stamp_count',v_count,'stamps_required',v_required,
    'reward_available',(v_count >= v_required));
exception when unique_violation then
  raise exception 'This receipt/order reference has already been used at this branch.';
end;
$$;

create or replace function public.staff_redeem_reward(p_token text, p_receipt_reference text)
returns jsonb
language plpgsql security definer
set search_path = public, extensions
as $$
declare
  v_staff public.staff_profiles;
  v_customer public.customers;
  v_count integer;
  v_required integer;
begin
  select * into v_staff from public.current_staff();
  if v_staff.user_id is null or v_staff.branch_id is null then
    raise exception 'Authorized branch staff required.';
  end if;
  if p_receipt_reference is null or length(trim(p_receipt_reference)) < 3 then
    raise exception 'Enter a valid redemption receipt/order reference.';
  end if;
  select * into v_customer from public.customers
    where token_hash = encode(digest(p_token, 'sha256'), 'hex') and active = true
    for update;
  if not found then raise exception 'Card not found or inactive.'; end if;
  select stamps_required into v_required from public.loyalty_settings where id = true;
  select coalesce(sum(stamp_delta),0)::integer into v_count
    from public.stamp_transactions where customer_id = v_customer.id;
  if v_count < v_required then raise exception 'Customer has not earned a reward yet.'; end if;

  insert into public.stamp_transactions(customer_id, branch_id, staff_user_id,
    receipt_reference, action, stamp_delta)
  values (v_customer.id, v_staff.branch_id, auth.uid(), trim(p_receipt_reference), 'redemption', -v_required);

  return jsonb_build_object('customer_code',v_customer.customer_code,
    'stamp_count',v_count-v_required,'stamps_required',v_required,
    'reward_name','One free medium drink');
exception when unique_violation then
  raise exception 'This receipt/order reference has already been used at this branch.';
end;
$$;

create or replace function public.owner_loyalty_overview()
returns jsonb
language plpgsql security definer
set search_path = public
as $$
declare
  v_staff public.staff_profiles;
  v_result jsonb;
begin
  select * into v_staff from public.current_staff();
  if v_staff.user_id is null or v_staff.role <> 'owner' then
    raise exception 'Owner access required.';
  end if;
  select jsonb_build_object(
    'customers',(select count(*) from public.customers where active),
    'stamps',(select coalesce(sum(stamp_delta),0) from public.stamp_transactions where action='stamp'),
    'redemptions',(select count(*) from public.stamp_transactions where action='redemption'),
    'branches',(select count(*) from public.branches where active),
    'recent',coalesce((
      select jsonb_agg(jsonb_build_object(
        'action',t.action,'customer_code',c.customer_code,'branch_name',b.name,'created_at',t.created_at
      ) order by t.created_at desc)
      from (select * from public.stamp_transactions order by created_at desc limit 20) t
      join public.customers c on c.id=t.customer_id
      join public.branches b on b.id=t.branch_id
    ),'[]'::jsonb)
  ) into v_result;
  return v_result;
end;
$$;

grant execute on function public.create_loyalty_card() to anon, authenticated;
grant execute on function public.get_loyalty_card(text) to anon, authenticated;
grant execute on function public.staff_lookup_card(text) to authenticated;
grant execute on function public.staff_issue_stamp(text,text) to authenticated;
grant execute on function public.staff_redeem_reward(text,text) to authenticated;
grant execute on function public.owner_loyalty_overview() to authenticated;

insert into public.branches(name) values ('Riverside') on conflict (name) do nothing;

-- IMPORTANT: Create staff users in Supabase Authentication first.
-- Then add their profiles using the SQL Editor. Example:
-- insert into public.staff_profiles(user_id, display_name, role, branch_id)
-- select 'AUTH-USER-UUID', 'Owner Name', 'owner', null;
-- For baristas, assign the Riverside branch UUID:
-- insert into public.staff_profiles(user_id, display_name, role, branch_id)
-- select 'AUTH-USER-UUID', 'Barista Name', id from public.branches where name='Riverside';


-- Remove PostgreSQL's default PUBLIC execution privilege from security-definer RPCs.
revoke all on function public.current_staff() from public, anon;
revoke all on function public.create_loyalty_card() from public;
revoke all on function public.get_loyalty_card(text) from public;
revoke all on function public.staff_lookup_card(text) from public;
revoke all on function public.staff_issue_stamp(text,text) from public;
revoke all on function public.staff_redeem_reward(text,text) from public;
revoke all on function public.owner_loyalty_overview() from public;

-- Re-apply the intended least-privilege grants after revoking PUBLIC.
grant execute on function public.create_loyalty_card() to anon, authenticated;
grant execute on function public.get_loyalty_card(text) to anon, authenticated;
grant execute on function public.staff_lookup_card(text) to authenticated;
grant execute on function public.staff_issue_stamp(text,text) to authenticated;
grant execute on function public.staff_redeem_reward(text,text) to authenticated;
grant execute on function public.owner_loyalty_overview() to authenticated;
