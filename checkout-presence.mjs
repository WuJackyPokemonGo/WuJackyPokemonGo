// 後台「正在結帳」的會員端：已登入會員打開結帳頁時，回報目前步驟。只送步驟和這次開頁的隨機代號。
// 不能影響結帳：不更新登入憑證、不顯示錯誤、失敗不補送；伺服器說不行（例如 SQL 還沒套用）就停，連續三次沒回應也停。
import {SUPABASE_URL,SUPABASE_PUBLISHABLE_KEY} from './site-config.mjs';
export const BEAT=60000;
// state：回傳 'cart'、'form'、'sending'，不在結帳就回空字串。session：目前的登入（{access_token,expires_at}）。
export function createPresence({state,session,doc,win,fetcher=(...a)=>fetch(...a),now=()=>Date.now(),later=(f,ms)=>setTimeout(f,ms),cancel=t=>clearTimeout(t),page=crypto.randomUUID()}){
 let off=false,here=false,sent='',at=0,timer=null,flight=null,token='',lost=0;
 const usable=()=>{const s=session();return s?.access_token&&now()<s.expires_at?s.access_token:''};
 async function post(step,extra={}){const r=await fetcher(SUPABASE_URL+'/rest/v1/rpc/checkout_presence',{method:'POST',headers:{apikey:SUPABASE_PUBLISHABLE_KEY,'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify({p_step:step,p_page:page}),...extra});return r.status}
 function beat(step){flight?.abort();const mine=flight=new AbortController(),limit=later(()=>mine.abort(),8000);here=true;sent=step;at=now();
  post(step,{signal:mine.signal}).catch(()=>0).then(status=>{cancel(limit);if(flight!==mine)return;flight=null;
   if(status>=200&&status<300)lost=0;else if(status>=400&&status<500||++lost>=3){off=true;cancel(timer)}})}
 // 離開：頁面關掉時也送得出去；沒送到就由伺服器 5 分鐘後當成離開。
 function leave(){cancel(timer);if(!here)return;here=false;sent='';const f=flight;flight=null;f?.abort();if(!off)post('left',{keepalive:true}).catch(()=>{})}
 function check(){cancel(timer);if(off||doc.visibilityState!=='visible')return;
  const step=state();if(!step)return leave();
  const fresh=usable();if(!fresh)return session()?undefined:leave();
  token=fresh;if(step!==sent||now()-at>=BEAT)beat(step);
  timer=later(sync,Math.max(1000,BEAT-(now()-at)))}
 function sync(){try{check()}catch{off=true}}
 const quietLeave=()=>{try{leave()}catch{}};
 doc.addEventListener('visibilitychange',sync);win.addEventListener('pagehide',quietLeave);win.addEventListener('pageshow',e=>{if(e.persisted)sync()});
 return {sync}}
