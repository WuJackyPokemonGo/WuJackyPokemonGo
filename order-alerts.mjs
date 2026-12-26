// 後台開著時的提醒：新訂單／付款回報、每張訂單的「提醒我」、聲音、分頁標題件數。
// 關掉後台、登出、手機鎖屏都不會響；那一段由 Discord 通知負責。
import {todoCount,remindAt} from './order-focus.mjs';
export const POLL_MS=3*60e3;// 規定至少 2 分鐘；3 分鐘＝連續看 8 小時約 160 次、整天不關約 480 次
const REMIND_KEY='wj_admin_reminders',SOUND_KEY='wj_admin_sound';
// 提醒只存訂單 id、公開編號和時間，不存客人資料。
export function createReminders(storage){
 const read=()=>{try{const v=JSON.parse(storage.getItem(REMIND_KEY)||'{}');return v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.entries(v).filter(([,r])=>r&&Number.isFinite(r.at)&&typeof r.code==='string')):{}}catch{return {}}};
 const write=v=>{try{storage.setItem(REMIND_KEY,JSON.stringify(v));return true}catch{return false}};
 return {
  get:id=>read()[id]??null,
  set(id,code,at){const v=read();v[id]={code,at};return write(v)},
  remove(id){const v=read();if(!(id in v))return true;delete v[id];return write(v)},
  due:(now=Date.now())=>Object.entries(read()).filter(([,r])=>r.at<=now).map(([id,r])=>({id,...r})).sort((a,b)=>a.at-b.at),
  next(){const t=Object.values(read()).map(r=>r.at);return t.length?Math.min(...t):null}
 }}
// 兩次檢查之間多了什麼。第一次只記基準，不響。
export function pollDiff(before,after){if(!before)return {orders:0,reports:0};
 return {orders:Math.max(0,after.all-before.all),reports:after.reported.filter(id=>!before.reported.includes(id)).length}}
export const snapshotOf=list=>({all:Number(list?.counts?.all||0),reported:(list?.orders||[]).filter(o=>o.state==='reported').map(o=>o.id)});
export function newsText({orders,reports}){return [orders?`${orders} 筆新訂單`:'',reports?`${reports} 筆付款回報`:''].filter(Boolean).join('、')}
// 瀏覽器規定要使用者按過才准出聲，所以要有「開啟聲音」按鈕；重新整理後第一次點畫面會自動恢復。
export function createSound({storage,AudioCtx}){let ctx=null,on=false;try{on=storage.getItem(SOUND_KEY)==='on'}catch{}
 const running=()=>ctx?.state==='running';
 const unlock=async()=>{if(!AudioCtx)return false;try{ctx??=new AudioCtx();if(ctx.state!=='running')await ctx.resume()}catch{return false}return running()};
 const tone=(freq,start)=>{const o=ctx.createOscillator(),g=ctx.createGain(),t=ctx.currentTime+start;o.frequency.value=freq;g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(.35,t+.02);g.gain.exponentialRampToValueAtTime(.0001,t+.45);o.connect(g);g.connect(ctx.destination);o.start(t);o.stop(t+.5)};
 return {
  get state(){return !AudioCtx?'unsupported':!on?'off':running()?'on':'blocked'},
  unlock:async()=>on?unlock():false,
  async set(value){on=value;try{storage.setItem(SOUND_KEY,value?'on':'off')}catch{}if(value)await unlock()},
  play(){if(!on||!running())return false;tone(880,0);tone(1175,.22);return true}
 }}
export const SOUND_TEXT={off:'聲音：關',on:'聲音：開',blocked:'聲音已開，要點一下畫面才會響',unsupported:'這個瀏覽器不支援聲音'};
// fetchList：只抓「付款待確認」和還要動手的單，資料量小；件數規則和總覽相同（open-orders.mjs）。
export function createAlerts({fetchList,reminders,sound,doc,timers=globalThis,now=()=>Date.now(),onNews=()=>{},onDue=()=>{},onCheck=()=>{},onChange=()=>{}}){
 const baseTitle=doc.title;let running=false,epoch=0,base=null,seen=null,pollTimer=null,remindTimer=null,lastPoll=0,busy=false,shown=new Set();
 const setTitle=n=>{doc.title=n>0?`(${n}) ${baseTitle}`:baseTitle};
 const clear=()=>{timers.clearTimeout(pollTimer);timers.clearTimeout(remindTimer);pollTimer=remindTimer=null};
 const schedulePoll=()=>{timers.clearTimeout(pollTimer);pollTimer=null;if(!running||doc.hidden)return;pollTimer=timers.setTimeout(poll,Math.max(0,lastPoll+POLL_MS-now()))};
 async function poll(){if(!running||doc.hidden||busy)return;busy=true;lastPoll=now();const version=epoch;
  try{const list=await fetchList();if(version===epoch)accept(list,true)}catch(error){if(version===epoch)onCheck({ok:false,at:now(),error})}
  finally{busy=false;if(version===epoch)schedulePoll()}}
 // 自己開頁面讀到的清單也拿來當基準，避免 Jacky 剛看過的單又響一次。
 function accept(list,ring=false){if(!running||!list?.counts)return;const after=snapshotOf(list),news=pollDiff(base,after),counts=JSON.stringify(list.counts),changed=seen!==null&&seen!==counts;base=after;seen=counts;setTitle(todoCount(list.counts));onCheck({ok:true,at:now()});
  if(ring&&(news.orders||news.reports)){sound.play();onNews(news,list)}if(ring&&changed)onChange()}
 function checkReminders(){timers.clearTimeout(remindTimer);remindTimer=null;if(!running)return;const due=reminders.due(now()),fresh=due.filter(r=>!shown.has(r.id+':'+r.at));
  if(fresh.length){for(const r of fresh)shown.add(r.id+':'+r.at);sound.play()}onDue(due,fresh);
  // setTimeout 太長會溢位，最多先排 1 小時再重算。
  const next=reminders.next();if(next!=null&&next>now())remindTimer=timers.setTimeout(checkReminders,Math.min(HOUR_MS,next-now()))}
 const onVisible=()=>{if(!running)return;if(doc.hidden){timers.clearTimeout(pollTimer);pollTimer=null;return}checkReminders();schedulePoll()};
 doc.addEventListener('visibilitychange',onVisible);
 return {
  start(){if(running)return;running=true;epoch++;base=seen=null;lastPoll=now();shown=new Set();schedulePoll();checkReminders()},
  stop(){running=false;epoch++;base=seen=null;busy=false;clear();setTitle(0)},
  accept:list=>accept(list,false),get running(){return running},
  remind(id,code,choice){const at=remindAt(choice,now()),saved=reminders.set(id,code,at);checkReminders();return saved?at:null},
  dismiss(id){reminders.remove(id);checkReminders()},checkReminders}
}
const HOUR_MS=3600e3;
