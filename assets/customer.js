(()=>{
 const $=id=>document.getElementById(id),cfg=window.SWIFT_DRIP_CONFIG,key='swift_drip_card_token';
 const say=m=>$('status').textContent=m;
 let token,url,loading=false,last;
 $('save-link').disabled=true;
 $('reward-note').textContent='Checking rewards…';
 $('reward-note').insertAdjacentHTML('beforebegin',`
 <section aria-label="Free medium drinks" aria-live="polite" style="display:grid;grid-template-columns:1fr 1fr;background:#343331;border:1px solid #504b43;border-radius:14px;padding:13px 0;margin-top:18px;text-align:center;font-size:12px;color:#eee9df;font-variant-numeric:tabular-nums">
 <div><strong id="ready-count" style="display:block;color:#f0c68c;font-size:27px">—</strong>Drinks available</div>
 <div style="border-left:1px solid #5a564f"><strong id="used-count" style="display:block;color:white;font-size:27px">—</strong>Drinks redeemed</div>
 </section>`);
 async function fetchCard(){
 if(loading)return;loading=true;
 try{
 const db=client;
 const {data,error}=token?await db.rpc('get_loyalty_card',{p_token:token}):await db.rpc('create_loyalty_card');
 if(error)throw error;
 const card=token?data:{...data.card,drinks_redeemed:0};
 if(!token)token=data.card_token;
 if(!url){
 url=location.origin+location.pathname+'#'+token;
 history.replaceState(null,'',url);
 try{localStorage.setItem(key,token)}catch{}
 $('customer-id').textContent=card.customer_code;
 $('save-link').disabled=false;
 $('customer-qr').replaceChildren();
new QRCode($('customer-qr'), {
  text: url,
  width: 260,
  height: 260,
  colorDark: "#000000",
  colorLight: "#ffffff",
  correctLevel: QRCode.CorrectLevel.M
});
 const n=Number(card.stamp_count),t=Number(card.stamps_required),r=Math.floor(n/t),p=n%t;
 const used=card.drinks_redeemed;
 const state=[n,t,used].join('/');
 if(last!==state){
 $('ready-count').textContent=String(r);
 $('used-count').textContent=used==null?'—':String(used);
 $('stamp-grid').innerHTML=Array.from({length:t},(_,i)=>i<p?'<div class="stamp earned">☕</div>':'<div class="stamp">·</div>').join('');
 $('stamp-count').textContent=n+(n===1?' stamp':' stamps');
 $('stamp-message').textContent=p+' / '+t+' toward next drink';
 $('progress').style.width=p/t*100+'%';
 $('reward-note').textContent=(r?'Show your QR code to claim a free medium drink. ':'')+(t-p)+(t-p===1?' more stamp':' more stamps')+' until your next free medium drink.';
 last=state;
 }
 if($('status').classList.contains('error'))say('Balance updated.');
 $('status').classList.remove('error')
 }catch(e){$('status').classList.add('error');say('Check card or connection. '+e.message)}
 finally{loading=false}
 }
 let client;
 try{
 client=supabase.createClient(cfg.supabaseUrl,cfg.supabaseAnonKey);
 token=location.hash.slice(1);if(!token)token=localStorage.getItem(key);
 $('save-link').onclick=async()=>{try{await navigator.clipboard.writeText(url);say('Private link copied.')}catch{prompt('Copy your private link',url)}};
 fetchCard();
 const refresh=()=>{if(token&&!document.hidden)fetchCard()};
 window.addEventListener('hashchange',()=>location.reload());
 document.addEventListener('visibilitychange',refresh);setInterval(refresh,15000)
 }catch(e){say(e.message)}
})();
