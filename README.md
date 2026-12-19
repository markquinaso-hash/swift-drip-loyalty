# Swift Drip Digital Loyalty — starter application

This is a deployable starter project for an anonymous, QR-based loyalty card.

## Confirmed program rules
- 10 stamps earn one free medium drink.
- Customer cards are anonymous; no customer account or registration.
- Staff must sign in and scan the customer's unique QR code.
- All participating branches share the same stamp balance.
- Every stamp and reward redemption is recorded in a central Supabase database.

## Included
- `index.html`: customer card, anonymous card creation, QR code, stamp progress.
- `staff.html`: staff login, camera QR scanner, receipt-reference stamp issuance.
- `owner.html`: owner-only overview and recent activity.
- `supabase/schema.sql`: tables, RPC functions, role checks, and starter Riverside branch.
- `assets/config.js`: public Supabase project configuration.

## Setup

### 1. Create Supabase project
Create a project at https://supabase.com. Keep the project URL and anon/public key available.

### 2. Create the database
Open Supabase Dashboard → SQL Editor. Run the complete contents of `supabase/schema.sql`.

### 3. Configure the website
Edit `assets/config.js`:
- `supabaseUrl`: your project URL.
- `supabaseAnonKey`: your project's anon/public key.

Never use the `service_role` key in this browser application.

### 4. Create staff accounts
In Supabase Dashboard → Authentication → Users, create a login for each barista/manager/owner. Disable public sign-ups if not needed.

Copy each Auth user UUID. In SQL Editor, assign a profile. Example for an owner:

```sql
insert into public.staff_profiles(user_id, display_name, role, branch_id)
values ('AUTH-USER-UUID', 'Swift Drip Owner', 'owner', null);
```

Example for a Riverside barista:

```sql
insert into public.staff_profiles(user_id, display_name, role, branch_id)
select 'AUTH-USER-UUID', 'Barista Name', 'barista', id
from public.branches where name = 'Riverside';
```

Create a separate Auth user/profile for each staff member. Only owner-role profiles can access the owner overview RPC.

### 5. Deploy
Deploy the project folder to a static HTTPS host such as Vercel or Netlify. Camera access requires HTTPS (or localhost during development). Publish the customer page URL as a QR code at the counter.

## Important operating procedure
1. Customer opens their card link and presents their personal QR.
2. Barista signs in, scans the QR, verifies a qualifying drink purchase, and enters that receipt/order reference.
3. The system records one stamp. A receipt reference cannot be reused at the same branch.
4. At 10 stamps, the customer is eligible for one free medium drink.
5. To redeem, staff must use the `staff_redeem_reward` RPC. The starter staff page currently includes stamp issuance; the redemption action should be added to the staff UI before live launch.

## Before live use — required checks
- Add all participating branches to `branches`.
- Review eligible-product exclusions and train staff to issue stamps only for qualifying purchases.
- Configure Supabase Auth email/password policies and recovery process.
- Test duplicate receipt references, unauthorized users, camera permissions, and reward redemption.
- Add a privacy notice and customer support/recovery process.
- Consider adding a server-side rate limit/CAPTCHA for anonymous card creation to deter automated card generation.

## Current scope / limitations
This is a functional starter codebase, not a live hosted service. It does not contain Swift Drip's Supabase credentials, staff accounts, final branding assets, or a live database. The customer can keep their card by bookmarking the unique link or saving it to their phone. If that private token is lost, there is no identity-based recovery in this anonymous version.
