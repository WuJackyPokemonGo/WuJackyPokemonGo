// 目前是備份、或結帳設定讀不到時，自己再試：回到畫面、恢復連線、每 60 秒左右一次。
// 每次都加隨機延遲，避免大家同時打；頁面在背景時不排、不打。
export function createCatalogRetry({needed,run,doc=document,win=window,timers=globalThis,random=Math.random,every=60000,spread=15000,soon=3000}){
 let timer=null,busy=false;
 const stop=()=>{timers.clearTimeout(timer);timer=null};
 const plan=ms=>{stop();if(doc.hidden||busy||!needed())return;timer=timers.setTimeout(due,ms)};
 const next=()=>plan(every+random()*spread),shortly=()=>plan(500+random()*soon);
 // 等的時候可能已經恢復，或別的讀取正在跑：到點先看還需不需要。還需要時才打；不需要就停，之後由呼叫端再排。
 const due=()=>{timer=null;if(!doc.hidden&&needed())return now()};
 async function now(){stop();if(busy)return;busy=true;try{await run()}catch{}finally{busy=false;next()}}
 doc.addEventListener('visibilitychange',()=>doc.hidden?stop():shortly());
 win.addEventListener('online',shortly);win.addEventListener('pageshow',e=>{if(e.persisted)shortly()});
 return {next,now};
}
// 有限次的退避重試：結帳設定讀到過、最近一次卻失敗時用。每次等久一點，次數用完後改成每 5～10 分鐘低頻再試；
// 恢復連線、回到畫面、返回快取，或呼叫 again() 時重新算次數。頁面在背景時不排。
export function createBackoff({needed,run,onChange=()=>{},doc=document,win=window,timers=globalThis,random=Math.random,waits=[2000,5000,15000,30000,60000],slow=300000}){
 let timer=null,busy=false,tries=0,ended=false;// ended：快的次數已用完，現在是低頻重試
 const stop=()=>{timers.clearTimeout(timer);timer=null};
 const plan=()=>{if(timer||busy||doc.hidden||!needed())return;timer=timers.setTimeout(due,tries<waits.length?waits[tries]*(1+random()*.25):slow*(1+random()))};
 async function due(){timer=null;if(doc.hidden||!needed())return;tries++;busy=true;try{await run()}catch{}finally{busy=false;ended=tries>=waits.length;plan();onChange()}}
 const again=()=>{tries=0;ended=false;stop();plan();onChange()};
 doc.addEventListener('visibilitychange',()=>doc.hidden?stop():again());
 win.addEventListener('online',again);win.addEventListener('pageshow',e=>{if(e.persisted)again()});
 return {next:plan,again,done:()=>ended};
}
// 回到前景、恢復連線、返回快取：資料放太久（needed 說了算）就重讀一次。三個事件常一起來，合成一次。平常不排時間、不輪詢。
export function createReturnCheck({needed,run,doc=document,win=window,timers=globalThis,wait=300}){
 let timer=null;
 const check=()=>{if(doc.hidden||timer!==null)return;timer=timers.setTimeout(()=>{timer=null;if(!doc.hidden&&needed())run()},wait)};
 doc.addEventListener('visibilitychange',check);win.addEventListener('online',check);win.addEventListener('pageshow',e=>{if(e.persisted)check()});
}
