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
