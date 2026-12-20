(()=>{
const $=id=>document.getElementById(id), cfg=window.SWIFT_DRIP_CONFIG;
const say=(msg,bad=false)=>{const el=$('global-status');el.textContent=msg;el.className='status'+(bad?' error':'')};
if(!window.supabase||!cfg)return say('Check Supabase and config.js.',true);
const db=supabase.createClient(cfg.supabaseUrl,cfg.supabaseAnonKey);
const result=$('customer-result'), start=$('start-scan'), stop=$('stop-scan');
const help=$('reader').previousElementSibling;
if(help?.tagName==='P')help.textContent='Scan the customer card and verify the transaction. You can leave the receipt blank.';
let scanner, profile, card, token, busy=false;
result.innerHTML=`<p class="eyebrow">CUSTOMER CARD</p><h2 id="code"></h2><p id="summary"></p>
<label>Transaction<select id="mode" style="padding:13px;font-size:16px;border-radius:9px"><option value="add">Add stamps</option></select></label>
<div id="amount"><label>Quantity (1–10)<input id="qty" type="number" min="1" max="10" step="1" inputmode="numeric" value="1"></label>
<div class="row-actions" id="quick"></div></div>
<label>Receipt or reference (optional)<input id="ref" maxlength="80" placeholder="Blank = automatic, or enter 3–80 characters"></label>
<label id="reasonBox" hidden>Reason for removal<input id="why" maxlength="200" placeholder="Example: Duplicate drink on order 125"></label>
<p id="preview" aria-live="polite"></p><button id="save" class="button full">Review</button>`;
const mode=$('mode'),qty=$('qty'),save=$('save');
const show=(el,on)=>el.classList.toggle('hidden',!on);
$('reasonBox').hidden=false;
function lock(on){busy=on;for(const el of document.querySelectorAll('#customer-result input,#customer-result select,#customer-result button,#logout,#start-scan,#stop-scan'))el.disabled=on;
if(!on){start.disabled=!!scanner;stop.disabled=!scanner;if(card)preview()}}
async function run(fn){
 if(busy)return;
 lock(true);say('');
 try{await fn()}catch(e){say(e.message||String(e),true)}finally{lock(false)}
}
async function read(request){const {data,error}=await request;if(error)throw error;return data}
async function session(){
 const {session}=await read(db.auth.getSession());if(!session)return;
 profile=await read(db.from('staff_profiles').select('display_name,role,active,branch_id,branches(name,active)').eq('user_id',session.user.id).single());
 if(!profile.active||!profile.branches?.active)throw Error('An active profile and branch are required.');
 if(['owner','manager'].includes(profile.role))mode.add(new Option('Remove stamps','remove'));
 mode.add(new Option('Redeem one free medium drink','redeem'));
 $('scan-status').textContent=profile.display_name+' · '+profile.branches.name;
 show($('login-panel'),false);show($('staff-panel'),true);
}
$('login-form').onsubmit=e=>{e.preventDefault();run(async()=>{
 await read(db.auth.signInWithPassword({email:$('email').value.trim(),password:$('password').value}));
 $('password').value='';await session()
})};
async function closeCamera(){const s=scanner;if(!s)return;if(s.isScanning)await s.stop();scanner=null;s.clear()}
$('logout').onclick=()=>run(async()=>{await closeCamera();await read(db.auth.signOut());location.reload()});
stop.onclick=()=>run(closeCamera);
let automaticRef;
function reset(){automaticRef=null;card=null;token=null;show(result,false);$('ref').value=$('why').value='';qty.value=1;mode.value='add'}
start.onclick=()=>run(async()=>{
 reset();const s=scanner=new Html5Qrcode('reader');
 try{await s.start({facingMode:'environment'},{fps:10},value=>{
 if(scanner!==s||busy)return;
 run(async()=>{
 await closeCamera();
 const key=value.trim().split('#').pop();
 if(!/^[a-f0-9]{64}$/.test(key))throw Error('Scan the personal Swift Drip QR.');
 const data=await read(db.rpc('staff_lookup_card',{p_token:key}));
 token=key;card=data;
 $('code').textContent=data.customer_code;
 $('summary').textContent=balance(data.stamp_count);
 mode.querySelector('[value=redeem]').disabled=data.stamp_count<data.stamps_required;
 show(result,true);preview();result.scrollIntoView({block:'nearest'});
 })
 })}catch(e){scanner=null;throw e}
});
function balance(n){return n+' stamps · '+Math.floor(n/card.stamps_required)+' free medium drink(s) available'}
function delta(){return mode.value==='redeem'?-card.stamps_required:qty.valueAsNumber*(mode.value==='remove'?-1:1)}
function preview(){
 const redeem=mode.value==='redeem',remove=mode.value==='remove',d=delta(),next=card.stamp_count+d;
 show($('amount'),!redeem);show($('reasonBox'),remove);
 const valid=redeem||(qty.validity.valid&&Number.isInteger(d)&&d!==0);
 $('preview').textContent=!valid?'Choose 1–10 stamps.':next<0?'Insufficient stamps.':'After transaction · '+balance(next);
 save.textContent=redeem?'Redeem one medium drink':(remove?'Remove ':'Add ')+(valid?Math.abs(d):'')+' stamp(s)';
 save.style.background=remove?'#952f25':'';
 save.disabled=busy||!valid||next<0||($('ref').value.trim().length>0&&$('ref').value.trim().length<3)||(remove&&$('why').value.trim().length<3)
}
for(const n of [1,2,3,4,5,10]){
 const b=document.createElement('button');b.className='button secondary';b.textContent=n;b.onclick=()=>{qty.value=n;preview()};$('quick').append(b)
}
result.oninput=preview;mode.onchange=preview;
save.onclick=()=>run(async()=>{
 const entered=$('ref').value.trim();
 const d=delta(),ref=entered||(automaticRef ||= 'AUTO-'+crypto.randomUUID()),redeem=mode.value==='redeem';
 if(!confirm(card.customer_code+' · '+save.textContent+'?\n'+card.stamp_count+' → '+(card.stamp_count+d)+' stamps\nReference '+(entered||'automatic')))return;
 const args={p_token:token,p_receipt_reference:ref};
 const data=await read(redeem?db.rpc('staff_redeem_reward',args):db.rpc('staff_adjust_stamps',{...args,p_delta:d,p_reason:$('why').value.trim(),p_expected:card.stamp_count}));
 say('Recorded '+(d>0?'+':'')+d+' · '+balance(data.stamp_count)+' · '+ref);reset()
});
run(session)
})();
