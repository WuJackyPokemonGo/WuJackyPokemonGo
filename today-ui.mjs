// 今日總覽: the admin's landing page. What needs doing now and today's money, readable on a phone.
const el=(tag,text,cls)=>{const e=document.createElement(tag);if(text!=null)e.textContent=text;if(cls)e.className=cls;return e};
import {isOverseas,orderMethodName,ownerStatus,taipeiShort,CLOCK_METHODS} from './checkout-service.mjs';
import {actionKind,nextStep} from './order-focus.mjs';
import {noteLine,noteTitle} from './order-note.mjs';
import {createActiveBlock,visitorRows} from './active-checkout-ui.mjs';
const money=v=>'NT$ '+Number(v||0).toLocaleString('en-US');
const METHOD={bank:'轉帳／匯款',cardless:'無卡存款',cardless2:'無卡存款（第二家）',p8591:'8591',linepay:'LINE Pay'};
export const TODAY_STEPS=['付款待確認：看付款截圖、對帳戶入帳，再按「✅ 確認收款」。','待交付：把商品交給客人後，按「📦 完成交付」，庫存會自動扣。','8591：客人下單後 12 小時內開專屬賣場，再把 LINE 訊息傳給客人。','海外單（港幣／人民幣／令吉／美元）：12 小時內用 LINE 報價，按「📞 已聯繫」後保留 24 小時。','每天看一次低庫存，該補貨的補貨。'];
export function taipeiDate(now=new Date()){return new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit'}).format(now)}
// Cards in priority order; attention marks the ones that need the owner now.
export function todayCards(report,list){const t=report?.tasks||{},s=report?.summary||{},c=list?.counts||{};
 return [
  {key:'reported',label:'付款待確認',value:c.reported??0,attention:(c.reported??0)>0},
  {key:'to_deliver',label:'已付款・待交付',value:c.to_deliver??t.arrived_for_check??0,attention:(c.to_deliver??t.arrived_for_check??0)>0},
  // 平常沒有，有才出現
  ...(c.money>0?[{key:'money',label:'收款待處理',value:c.money,attention:true}]:[]),...(c.refund>0?[{key:'refund',label:'退款待處理',value:c.refund,attention:true}]:[]),
  {key:'awaiting_store',label:'待開 8591 賣場',value:c.awaiting_store??0,attention:(c.awaiting_store??0)>0},
  {key:'awaiting_contact',label:'海外單待聯繫報價',value:c.awaiting_contact??0,attention:(c.awaiting_contact??0)>0},
  {key:'awaiting',label:'待付款（客人還沒付）',value:(c.awaiting??0)+(c.store_open??0)+(c.contacted??0),attention:false},
  {key:'sales',label:'今日已完成銷售額',value:money(s.sales_twd),attention:false},
  {key:'receipts',label:'今日實際收款',value:money(s.receipts_twd),attention:false},
  {key:'low_stock',label:'低庫存商品',value:t.low_stock??0,attention:false}];
}
const REPORT_CARDS=['sales','receipts','low_stock'];
// Orders the owner should act on, most urgent first.
// Jacky 12/07：平常只看總覽，所以所有還沒結束的單都列出來（已完成、已取消、逾時取消不列）。
const RANK={reported:0,to_deliver:1,awaiting_store:2,awaiting_contact:3,contacted:4,store_open:5,awaiting:6,other:7};
export function todayQueue(list){return (list?.orders||[]).map(o=>({...o,queue:o.state==='other'&&o.status==='arrived_for_check'?'to_deliver':o.state})).filter(o=>o.queue in RANK)
 .sort((a,b)=>RANK[a.queue]-RANK[b.queue]||String(a.created_at).localeCompare(String(b.created_at))).map(o=>({id:o.id,code:o.code,total:o.total,method:isOverseas(o.payment_method)?orderMethodName(o.payment_method)[0]:METHOD[o.payment_method]||o.payment_method||'',name:o.contact?.line_name||'',label:ownerStatus(o).label,queue:o.queue,customer_note:o.customer_note,shopNote:!!o.manual||o.self===false,needsAction:actionKind(o)!=null}))}
// 系統自動取消的單留在總覽，店主按「知道了」才拿掉。手動取消、客人取消不列。
export function todayAutoCancelled(list,dismissed=[]){const seen=new Set((dismissed||[]).map(String));
 return (list?.orders||[]).filter(o=>(o.state==='auto_cancelled'||o.auto_cancelled)&&!seen.has(String(o.id)))
  .sort((a,b)=>String(b.cancelled_at||b.updated_at||b.created_at).localeCompare(String(a.cancelled_at||a.updated_at||a.created_at)))
  .map(o=>({id:o.id,code:o.code,total:o.total,method:isOverseas(o.payment_method)?orderMethodName(o.payment_method)[0]:METHOD[o.payment_method]||o.payment_method||'',name:o.contact?.line_name||'',
   cancelled_at:o.cancelled_at||null,reason:nextStep({...o,auto_cancelled:true})||(CLOCK_METHODS.includes(o.payment_method)?'期限內沒有付款回報，系統已自動取消。':'逾時未付款，系統已自動取消。'),stored:o.cancellation_reason||''}))}
export function initTodayUI({client,run,openOrder,loadList,memberChanges=async()=>0,showCustomers=()=>{},actionRows=()=>[],noteRows=rows=>{for(const [,row] of rows)row.append(noteLine(undefined))},onList=()=>{},readActive=async()=>({state:'missing'}),readVisitors=async()=>({state:'missing'})}){
 const box=document.getElementById('todayWorkspace');if(!box)return {load:async()=>{},clear(){}};
 const cards=el('div',null,'metrics today-cards'),todo=el('div'),queue=el('div'),auto=el('div'),changed=el('div'),date=el('p',null,'muted'),refresh=el('button','↻ 重新整理','alt');refresh.type='button';
 const steps=el('ol',null,'today-steps');for(const s of TODAY_STEPS)steps.append(el('li',s));
 const bar=el('div',null,'bar');bar.append(el('h2','今日總覽'),refresh);
 const active=createActiveBlock({read:readActive,visible:()=>!box.hidden}),visitors=createActiveBlock({title:'正在逛',rows:visitorRows,read:readVisitors,visible:()=>!box.hidden});
 box.append(bar,date,el('h3','現在要處理'),todo,changed,cards,active.box,visitors.box,el('h3','等客人付款'),queue,el('h3','系統自動取消'),auto,el('h3','營運手順'),steps);
 let epoch=0,memberTurn=0;
 // 會員名單較大，只在打開總覽或按重新整理時讀，不跟著輪詢。
 async function loadChanges(){const mine=++memberTurn;let n;try{n=await memberChanges()}catch{if(mine===memberTurn)changed.replaceChildren(el('p','「客人改了資料」讀取失敗，請到客人名單查看。','note-failed'));return}
  if(mine!==memberTurn)return;changed.replaceChildren();if(n>0){const b=el('button',`${n} 位客人改了資料，去看看 →`,'alt member-changes');b.type='button';b.onclick=()=>showCustomers();changed.append(b)}}
 const call=async(fn,args)=>{const {data,error}=await client.rpc(fn,args);if(error)throw error;return data};
 let dismissed=[],dismissReady=false;
 async function readDismissed(){try{const data=await call('admin_checkout',{p_action:'auto_cancel_dismissals',p_payload:{}});dismissed=Array.isArray(data?.ids)?data.ids:[];dismissReady=true}
  catch{dismissed=[];dismissReady=false}}
 async function withCancelDetails(list){const ids=(list?.orders||[]).filter(o=>o.state==='auto_cancelled'||o.auto_cancelled).map(o=>o.id);
  if(!ids.length||!client.from)return list;
  try{const {data,error}=await client.from('orders').select('id,cancelled_at,cancellation_reason,updated_at').in('id',ids);if(error)throw error;
   const extra=new Map((data||[]).map(r=>[r.id,r]));
   return {...list,orders:(list.orders||[]).map(o=>{const r=extra.get(o.id);return r?{...o,cancelled_at:r.cancelled_at||o.cancelled_at,cancellation_reason:r.cancellation_reason||o.cancellation_reason,updated_at:o.updated_at||r.updated_at}:o})};
  }catch{return list}}
 async function load({members=true}={}){if(members)loadChanges();active.load();visitors.load();const version=++epoch,day=taipeiDate();date.textContent=`台灣時間 ${day}`;
  // 報表和訂單分開讀、分開失敗：銷售數字讀不到，訂單照常處理。undefined＝還在讀，null＝讀取失敗。
  let report,list;const draw=()=>cards.replaceChildren(...todayCards(report,list).map(c=>{const from=REPORT_CARDS.includes(c.key)?report:list,d=el('div',null,'metric'+(c.attention?' attention':''));d.append(el('small',c.label),el('strong',from===undefined?'讀取中…':from===null?'讀取失敗':String(c.value)));return d}));
  const get=f=>f().then(v=>v??{},()=>null);if(!cards.childNodes?.length)draw();
  await readDismissed();
  await Promise.all([get(()=>call('admin_business_query',{p_action:'report',p_payload:{from:day,to:day}})).then(v=>{if(version!==epoch)return;report=v;if(list!==undefined)draw()}),
   get(async()=>withCancelDetails(await loadList())).then(v=>{if(version!==epoch)return;list=v;draw();drawOrders(v)})]);
  if(version!==epoch)return;if(!report&&!list)throw Error('今日總覽讀取失敗，請按「重新整理」。')}
 function drawOrders(list){
  const at=box.contains?.(document.activeElement)?document.activeElement.dataset?.order:null;
  if(list)onList(list);todo.replaceChildren(...(list?actionRows(list):[el('p','自助訂單讀取失敗，請按「重新整理」。','note-failed')]));
  if(!list){queue.replaceChildren(el('p','讀取失敗，請按「重新整理」。','note-failed'));auto.replaceChildren();return}
  const rows=todayQueue(list).filter(o=>!o.needsAction);queue.replaceChildren();
  drawAuto(list);
  if(list?.missing?.waiting)queue.append(el('p',`還有 ${list.missing.waiting} 筆沒列出，請到「訂單管理」的自助下單訂單查看。`,'note-failed'));
  if(!rows.length&&!list?.missing?.waiting)queue.append(el('p','沒有等客人付款的訂單。','muted'));
  const unread=[];for(const o of rows){const row=el('div',null,'checkout-row');row.append(el('span',o.label,'status-pill today-'+o.queue),el('strong',o.code),el('span',`${money(o.total)}・${o.method}${o.name?'・'+o.name:''}`));
   const b=el('button','開啟訂單','alt');b.type='button';b.dataset.order=o.id;b.onclick=()=>run(()=>openOrder(o.id));row.append(b);queue.append(row);if(o.customer_note===undefined)unread.push([o.id,row]);else row.append(noteLine(o.customer_note,noteTitle(!o.shopNote)))}
  if(unread.length)noteRows(unread,m=>queue.prepend(m));
  // 自動更新時，用鍵盤停在某張單的人不會被丟回頁首。
  if(at)[...box.querySelectorAll('button[data-order]')].find(b=>b.dataset.order===at)?.focus({preventScroll:true});
 }
 function drawAuto(list){const rows=todayAutoCancelled(list,dismissed);auto.replaceChildren();
  if(!dismissReady)auto.append(el('p','「知道了」要先套用資料庫更新，取消的訂單仍留在訂單管理。','note-failed'));
  if(!rows.length){if(dismissReady)auto.append(el('p','沒有還沒看過的系統自動取消。','muted'));return}
  for(const o of rows){const row=el('div',null,'today-auto-cancel');
   row.append(el('span','系統自動取消','status-pill today-auto'),el('strong',o.code),el('span',`${money(o.total)}・${o.method}${o.name?'・'+o.name:''}`));
   row.append(el('p',o.cancelled_at?`取消時間 ${taipeiShort(o.cancelled_at)}`:'取消時間不明','today-auto-when'));
   row.append(el('p',o.reason,'today-auto-reason'));
   if(o.stored&&o.stored!==o.reason)row.append(el('p','紀錄：'+o.stored,'muted'));
   const actions=el('div',null,'today-auto-actions'),open=el('button','開啟訂單','alt'),ok=el('button','知道了');
   open.type='button';ok.type='button';open.dataset.order=o.id;ok.dataset.dismiss=o.id;
   open.onclick=()=>run(()=>openOrder(o.id));
   ok.onclick=()=>run(async()=>{if(!dismissReady)throw Error('「知道了」還沒辦法記住，請先套用資料庫更新。');await call('admin_checkout',{p_action:'dismiss_auto_cancel',p_payload:{id:o.id}});await load({members:false})});
   actions.append(ok,open);row.append(actions);auto.append(row)}}
 refresh.onclick=()=>run(()=>load());
 return {load,clear(){epoch++;memberTurn++;active.clear();visitors.clear();changed.replaceChildren();cards.replaceChildren();todo.replaceChildren();queue.replaceChildren();auto.replaceChildren()}};
}
