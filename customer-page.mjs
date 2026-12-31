// 單一客人頁（C3）：上方是和「客人名單」同一份統計（buildRoster 的 purchases，數字一致），
// 下方是完整時間軸：詢問、報價、付款、訂單、交貨，新的在上。客人名單的「客人頁」與 CRM 卡片的「客人頁」開的是同一頁。
// 純資料整理（customerTimeline）不碰畫面，方便測試；renderCustomerPage 只負責畫。
import {CASE_STATUS} from './crm-cases.mjs';
import {CATEGORY_LABELS} from './crm-threads-import.mjs';
import {noteLine,noteTitle,orderNote} from './order-note.mjs';

export const KIND_LABELS={inquiry:'詢問',quote:'報價',payment:'付款',order:'訂單',delivery:'交貨'};
const ORDER_STATUS={pending_review:'待確認',awaiting_payment:'待付款',paid_awaiting_purchase:'已收款',ordered_from_supplier:'訂購中',arrived_for_check:'已到貨',completed:'已完成',cancelled:'已取消',refund_pending:'退款中',refunded:'已退款'};
const DEAL_STATUS={suggested:'成交建議・待你確認（未計入）',accepted:'已接受（已計入）',rejected:'已略過（不計入）'};
const ms=v=>typeof v==='number'?v:Date.parse(v);
const iso=v=>{const t=ms(v);return Number.isFinite(t)?new Date(t).toISOString():null};
const twd=n=>'NT$'+Number(n??0).toLocaleString('en-US');

// entry：buildRoster 的一位客人（可為 null，例如只有 Threads 私訊、還沒有客人資料）
// crm：crmRows 的一列（可為 null，例如只有網站訂單的客人）
export function customerTimeline({entry=null,crm=null}={}){
 const ev=[];const add=(at,kind,title,detail='',extra={})=>{const t=iso(at);if(t)ev.push({at:t,kind,title,detail,...extra})};
 const counted=new Set((entry?.purchases??[]).flatMap(p=>[p.source+':'+p.id,...(p.alsoThreads?['threads:'+p.alsoThreads]:[])]));
 for(const i of crm?.inquiries??[])add(i.occurred_at,'inquiry',(CATEGORY_LABELS[i.category]??i.category)+((i.terms??[]).length?'：'+i.terms.join('、'):''),i.excerpt??'');
 for(const c of crm?.cases??[]){const e=c.evidence??{};
  if(c.status==='quoted'||c.status==='quote_lapsed')add(c.last_at,'quote',`${CASE_STATUS[c.status]}：${(c.items??[]).join('、')||'（品項未辨識）'}`,c.excerpt??'');
  if(e.paid_ms)add(e.paid_ms,'payment',`客人說已付款（${CASE_STATUS[c.status]??c.status}）：${(c.items??[]).join('、')||'（品項未辨識）'}`,'聊天判斷，確認入帳請走訂單流程')}
 for(const d of crm?.deals??[]){const e=d.evidence??{};
  if(e.amount_excerpt||e.amount_basis)add(ms(d.occurred_at)-1,'quote',`成交金額依據：${e.amount_basis||'—'}`,e.amount_excerpt??'');
  add(d.occurred_at,'delivery',`交貨：${(d.items??[]).map(i=>i.text).join(' + ')||'（品項未辨識）'}（${d.qty??1} 隻）`,`${d.amount_twd!=null?twd(d.amount_twd):'金額待填'}${d.refund_twd?`，退款 ${twd(d.refund_twd)}`:''}・${DEAL_STATUS[d.status]??d.status}`,{counted:counted.has('threads:'+d.id)})}
 const shownOrders=new Set();
 for(const p of entry?.purchases??[]){
  if(p.source==='order'){shownOrders.add(p.id);add(p.date+'T'+(p.time||'00:00')+':00+08:00','order',`網站訂單 ${p.ref||String(p.id).slice(0,8)}：${p.item}`,`${twd(p.amount)}・${ORDER_STATUS[p.status]??'已收款'}`,{counted:true,note:p.orderNote})}
  else if(p.source==='history')add(p.date+'T'+(p.time||'00:00')+':00+08:00','order',`歷史購買：${p.item}`,`${twd(p.amount)}${p.channel?'・'+p.channel:''}${p.alsoThreads?'・與 Threads 成交為同一筆（只算一次）':''}`,{counted:true})}
 for(const o of crm?.orders??[]){
  if(!shownOrders.has(o.id))add(o.created_at,'order',`網站訂單 ${String(o.id).slice(0,8)}`,`${twd(o.public_subtotal_twd??o.received_amount_twd??0)}・${ORDER_STATUS[o.status]??o.status}・未計入（尚未收款或已取消）`,{counted:false,note:orderNote(o)});
  if(o.status==='completed'&&o.completed_at)add(o.completed_at,'delivery',`網站訂單 ${String(o.id).slice(0,8)} 已完成交貨`,'')}
 return ev.sort((a,b)=>b.at.localeCompare(a.at)||a.kind.localeCompare(b.kind));
}

export function summaryOf(entry){return entry?{count:entry.count,total:entry.total,lastDate:entry.lastDate,daysSince:entry.daysSince,items:entry.items}:{count:0,total:0,lastDate:'',daysSince:null,items:[]}}

function el(tag,text,cls){const n=document.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n}
// 畫在 host 裡（客人名單的明細視窗）。kinds：要顯示的類別（預設全部）。
// 精簡版（Jacky 12/09）：上方只放數字、聯絡方式、備註；統計說明收進「數字怎麼算？」；沒有紀錄的類別不顯示按鈕。
export function renderCustomerPage(host,{entry=null,crm=null,kinds=null,onEdit=null}={}){
 host.replaceChildren();const s=summaryOf(entry);
 const head=el('div',null,'customer-page-head');
 head.append(el('p',`${s.count} 次・${twd(s.total)}・最後 ${s.lastDate||'—'}${s.daysSince!=null?`（${s.daysSince} 天前）`:''}`,'customer-page-stats'));
 const flags=[];if(entry?.doNotMarket)flags.push('勿發廣告');if(crm?.features?.channel)flags.push(crm.features.channel);if(crm?.features?.regular)flags.push('熟客');
 if(flags.length)head.append(el('p',flags.join('・'),'customer-page-flags'));
 const contacts=(entry?.contacts??[]).map(x=>x.platform+' '+x.handle);if(contacts.length)head.append(el('p','聯絡：'+contacts.join('・'),'customer-page-line'));
 const other=[...(entry?.otherAliases??[]),...(entry?.namesSeen??[])];if(other.length)head.append(el('p','也叫：'+other.join('、'),'customer-page-line muted'));
 if(entry?.note)head.append(el('p','備註：'+entry.note,'customer-page-line'));
 if(onEdit){const b=el('button','編輯客人資料','alt customer-page-edit');b.type='button';b.onclick=onEdit;head.append(b)}
 const how=el('details',null,'customer-page-how');how.append(el('summary','數字怎麼算？'),el('small','和「客人名單」同一份統計：已收款以上的網站訂單、匯入的歷史購買、已接受的 Threads 成交（同一天同金額的歷史購買與 Threads 成交只算一次）。成交建議要按「接受」才計入。','muted'));head.append(how);
 host.append(head);
 const events=customerTimeline({entry,crm});const used=Object.keys(KIND_LABELS).filter(k=>events.some(e=>e.kind===k));
 const filter=el('div',null,'crm-chips');const active=new Set(kinds??Object.keys(KIND_LABELS));const list=el('ol',null,'customer-timeline');const many=used.length>1;
 const draw=()=>{list.replaceChildren();const shown=events.filter(e=>active.has(e.kind));
  if(!shown.length)list.append(el('li','沒有紀錄。','muted'));
  for(const e of shown.slice(0,300)){const li=el('li',null,'timeline-item timeline-'+e.kind);li.dataset.kind=e.kind;
   const date=new Date(e.at).toLocaleDateString('sv-SE',{timeZone:'Asia/Taipei'});
   li.append(el('span',many?`${date}・${KIND_LABELS[e.kind]}`:date,'timeline-when'),el('strong',e.title.replace(/^歷史購買：/,'')));
   if(e.detail)li.append(el('small',e.detail,'muted'));if(e.counted===false)li.append(el('small','未計入統計','timeline-uncounted'));if(e.note)li.append(noteLine(e.note.text,noteTitle(e.note.self)));list.append(li)}
  if(shown.length>300)list.append(el('li',`另有 ${shown.length-300} 筆較早的紀錄。`,'muted'))};
 for(const k of used){const l=KIND_LABELS[k],n=events.filter(e=>e.kind===k).length;const b=el('button',`${l} ${n}`,'crm-chip'+(active.has(k)?' on':''));b.type='button';b.dataset.kind=k;b.setAttribute('aria-pressed',active.has(k));
  b.onclick=()=>{active.has(k)?active.delete(k):active.add(k);b.classList.toggle('on',active.has(k));b.setAttribute('aria-pressed',active.has(k));draw()};filter.append(b)}
 host.append(el('h4',`紀錄（${events.length}）`));if(many)host.append(filter);host.append(list);draw();
 return {events};
}
