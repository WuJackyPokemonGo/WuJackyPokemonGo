// 同一個瀏覽器開好幾個結帳分頁時，同一份購物車（或同一次立即購買）一次只讓一頁送出。
// 只記錄「哪一種來源、什麼時候開始」；不放訂單編號、查詢碼、聯絡資料。
// 有 Web Locks 就用它：分頁關掉或當掉，瀏覽器會自動放開。沒有的話改用 localStorage 定期報到，停止報到就失效。
export const LOCK_KEY='wj_checkout_sending_v1';
const ATTEMPT_KEY='wj_checkout_attempt_v1',PREFIX='wj-order|',GATE='wj-order-gate';
export const LEFT_MS=2*60*60*1000,ALIVE_MS=90*1000,DONE_MS=2*60*60*1000;
// 會員只留一個比對用的短代碼，不放帳號編號。
export function personTag(id){if(!id)return 'guest';let h=2166136261;for(const c of String(id))h=Math.imul(h^c.charCodeAt(0),16777619);return (h>>>0).toString(36)}
export function createOrderLock({locks,local,session,now=()=>Date.now(),wait=ms=>new Promise(r=>setTimeout(r,ms)),every=(f,ms)=>setInterval(f,ms),stop=id=>clearInterval(id),random=()=>crypto.randomUUID()}={}){
 let mine=null,free=null,beat=null;
 const read=()=>{try{const v=JSON.parse(local().getItem(LOCK_KEY)||'[]');return (Array.isArray(v)?v:[]).filter(e=>e&&typeof e.key==='string'&&Number.isFinite(e.at)&&Math.abs(now()-e.at)<(e.state==='done'?DONE_MS:LEFT_MS)||e&&Number.isFinite(e?.seen)&&Math.abs(now()-e.seen)<ALIVE_MS)}catch{return []}};
 const write=list=>{try{list.length?local().setItem(LOCK_KEY,JSON.stringify(list)):local().removeItem(LOCK_KEY);return true}catch{return false}};
 const others=()=>read().filter(e=>e.tab!==mine?.tab);
 const put=()=>write([...others(),{...mine,seen:now(),state:'sending'}]);
 const remember=v=>{try{v?session().setItem(ATTEMPT_KEY,JSON.stringify(v)):session().removeItem(ATTEMPT_KEY)}catch{}};
 // 同一個來源，而且是同一個人（或其中一方是訪客，分不出是不是同一個人）。
 const clash=(e,want)=>e.key===want.key&&e.tab!==want.tab&&(e.who===want.who||e.who==='guest'||want.who==='guest');
 const nameOf=e=>PREFIX+[e.key,e.who,e.tab].join('|');
 const parse=name=>{const [key,who,tab]=name.slice(PREFIX.length).split('|');return {key,who,tab}};
 function hold(){if(!locks||free)return Promise.resolve();return new Promise(granted=>{const until=new Promise(r=>{free=r});locks.request(nameOf(mine),()=>{granted();return until}).catch(()=>granted())})}
 function start(){put();remember(mine);if(beat===null)beat=every(()=>{if(mine)put()},5000)}
 const left=(want,force)=>!force&&read().some(e=>e.state!=='done'&&clash(e,want));
 const done=want=>!!want.stamp&&read().some(e=>e.state==='done'&&e.key===want.key&&e.stamp===want.stamp);
 // 'ok'：可以送出；'busy'：另一頁正在送或結果未明；'left'：另一頁結果未明就關掉了，請客人先確認；'done'：這次立即購買已經在另一頁下單。
 async function acquire({key,who,stamp=null,force=false}){const want={key,who:personTag(who),tab:random(),at:now(),...(stamp?{stamp}:{})};
  if(locks)try{let result='ok';await locks.request(GATE,{signal:AbortSignal.timeout(5000)},async()=>{
    const held=((await locks.query()).held||[]).map(l=>l.name).filter(n=>n.startsWith(PREFIX)).map(parse);
    result=held.some(e=>clash(e,want))?'busy':done(want)?'done':left(want,force)?'left':'ok';
    if(result==='ok'){if(force)write(read().filter(e=>!clash(e,want)));mine=want;await hold();start()}});return result}catch{if(mine===want)release()}
  // 沒有 Web Locks：先寫下自己，等一下再讀一次，還是自己才送。
  const active=()=>read().some(e=>e.state!=='done'&&clash(e,want)&&Math.abs(now()-e.seen)<ALIVE_MS);
  if(active())return 'busy';if(done(want))return 'done';if(left(want,force))return 'left';
  mine=want;if(!write([...read().filter(e=>!(force&&clash(e,want))),{...want,seen:now(),state:'sending'}])){start();return 'ok'}
  await wait(150);const first=read().filter(e=>e.state!=='done'&&Math.abs(now()-e.seen)<ALIVE_MS&&(e.tab===want.tab||clash(e,want))).sort((a,b)=>a.at-b.at||(a.tab<b.tab?-1:1))[0];
  if(first?.tab!==want.tab){release();return 'busy'}
  start();return 'ok'}
 // 結果未明：繼續占著，直到這一頁確認完或關掉。重新整理後用同一筆紀錄接回來。
 function keep({key='cart',who}={}){if(!mine){let saved=null;try{saved=JSON.parse(session().getItem(ATTEMPT_KEY)||'null')}catch{}
   mine=saved?.tab&&saved.key?{...saved,who:personTag(who)}:{key,who:personTag(who),tab:random(),at:now()}}
  hold();start()}
 function release(ordered=false){if(!mine)return;const list=others();if(ordered&&mine.stamp)list.push({key:mine.key,who:mine.who,stamp:mine.stamp,tab:mine.tab,at:now(),state:'done'});
  write(list);remember(null);if(beat!==null)stop(beat);beat=null;mine=null;free?.();free=null}
 // 開頁時沒有待確認的訂單：把這個分頁上次留下的紀錄清掉。
 function clear(){let saved=null;try{saved=JSON.parse(session().getItem(ATTEMPT_KEY)||'null')}catch{}if(saved?.tab){write(read().filter(e=>e.tab!==saved.tab||e.state==='done'));remember(null)}}
 return {acquire,keep,release,clear,get held(){return !!mine}};
}
