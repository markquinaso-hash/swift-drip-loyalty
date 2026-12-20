(()=>{
 const $=id=>document.getElementById(id),cfg=window.SWIFT_DRIP_CONFIG,key='swift_drip_card_token';
 const say=m=>$('status').textContent=m;
 let token,url,loading=false,last;
 $('save-link').disabled=true;
 async function fetchCard(){
 if(loading)return;loading=true;
 try{
 const db=client;
 const {data,error}=token?await db.rpc('get_loyalty_card',{p_token:token}):await db.rpc('create_loyalty_card');
 if(error)throw error;
 const card=token?data:data.card;
 if(!token)token=data.card_token;
 if(!url){
 url=location.origin+location.pathname+'#'+token;
 history.replaceState(null,'',url);
 try{localStorage.setItem(key,token)}catch{}
 $('customer-id').textContent=card.customer_code;
 $('save-link').disabled=false;
 $('customer-qr').replaceChildren();
 new QRCode($('customer-qr'),{text:url,width:210,height:210,correctLevel:QRCode.CorrectLevel.M});
 }
 const n=Number(card.stamp_count),t=Number(card.stamps_required),r=Math.floor(n/t),p=n%t;
 if(last!==n){
 $('stamp-grid').innerHTML=Array.from({length:t},(_,i)=>i<p?'<div class="stamp earned">☕</div>':'<div class="stamp">·</div>').join('');
 $('stamp-count').textContent=n+' stamps';
 $('stamp-message').textContent=p+' / '+t+' toward next drink';
 $('progress').style.width=p/t*100+'%';
 $('reward-note').textContent=r?r+' free medium drink'+(r===1?'':'s')+' available · '+(t-p)+' stamps to the next reward.':'Collect '+t+' stamps for one free medium drink.';
 last=n;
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
