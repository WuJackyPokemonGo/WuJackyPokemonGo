// 後台訂單的重點計算（純函式）：下一步、應收、對帳差額、要處理的清單、已等多久、提醒時間。
// 只讀後台已經拿得到的欄位；不改狀態、不改金額規則。
import {ownerStatus,CLOCK_METHODS,isOverseas,overseasCurrency,taipeiShort,p8591Region,P8591_REGION_NAME} from './checkout-service.mjs';
const HOUR=3600e3,OPEN=['pending_review','awaiting_payment'];
export const nt=v=>'NT$ '+Number(v||0).toLocaleString('en-US');
const ms=v=>{const t=v?new Date(v).getTime():NaN;return Number.isFinite(t)?t:null};
const unpaid=s=>!!s&&!s.auto_cancelled&&OPEN.includes(s.status)&&!(s.received>0);
// 要 Jacky 動手的六種單；其他（等客人付款、已結束）回 null。
export function actionKind(o){if(o?.status==='refund_pending')return 'refund';if(!o||o.auto_cancelled)return null;
 if(o.status==='arrived_for_check')return 'to_deliver';
 // 收到一部分、或收齊了但狀態還沒到待交付
 if(['paid_awaiting_purchase','ordered_from_supplier'].includes(o.status)||OPEN.includes(o.status)&&o.received>0)return 'money';
 if(!unpaid(o))return null;
 if(o.payment_reported)return 'reported';
 if(o.payment_method==='p8591')return o.p8591?.store_until?null:'awaiting_store';
 if(isOverseas(o.payment_method))return o.overseas?.contacted_at?null:'awaiting_contact';
 return null}
export const ACTION_LABEL={reported:'付款待確認',to_deliver:'已付款・待交付',awaiting_store:'待開 8591 賣場',awaiting_contact:'海外單待聯繫',money:'收款待處理',refund:'退款待處理'};
// 超過幾小時就標紅。8591、海外對客人承諾 12 小時內；其他是後台自己的提醒值，沒有對客人承諾。
export const LATE_HOURS={reported:3,to_deliver:12,awaiting_store:12,awaiting_contact:12,money:12,refund:12};
// 從哪個時間開始算等待。清單沒有「確認收款的時間」，待交付只能從付款回報（沒有就從下單）算起，畫面要寫明。
export function waitStart(o){const kind=actionKind(o),reported=ms(o?.reported_at),created=ms(o?.created_at);
 if((kind==='reported'||kind==='to_deliver')&&reported!=null)return {at:reported,basis:'回報付款後'};
 // 沒有記錄「何時改成退款中」，只能從訂單最後一次更新算。
 if(kind==='refund'&&ms(o.updated_at)!=null)return {at:ms(o.updated_at),basis:'訂單最後更新後'};
 if((kind==='money'||o?.manual)&&ms(o?.received_at)!=null)return {at:ms(o.received_at),basis:'最近收款後'};
 return {at:created,basis:'下單後'}}
export function waitText(diff){const m=Math.max(0,Math.floor(diff/60e3));if(m<1)return '剛剛';if(m<60)return `已等 ${m} 分鐘`;const h=Math.floor(m/60);if(h<48)return `已等 ${h} 小時`;const d=Math.floor(h/24),r=h%24;return `已等 ${d} 天${r?` ${r} 小時`:''}`}
export function actionQueue(orders,now=Date.now()){return (orders||[]).map(o=>{const kind=actionKind(o);if(!kind)return null;const {at,basis}=waitStart(o),waited=at==null?0:Math.max(0,now-at);
  return {id:o.id,code:o.code,kind,label:ownerStatus(o).label||ACTION_LABEL[kind],waited,basis,text:at==null?'時間不明':waitText(waited),late:waited>=LATE_HOURS[kind]*HOUR,order:o}}).filter(Boolean)
 .sort((a,b)=>b.waited-a.waited||String(a.code).localeCompare(String(b.code)))}
// 分頁標題的件數：和「現在要處理」同一組。
export const todoCount=counts=>['reported','to_deliver','awaiting_store','awaiting_contact','money','refund'].reduce((n,k)=>n+Number(counts?.[k]||0),0);
// 收到的錢都退完了，只差改狀態。
export const refundDone=s=>s?.status==='refund_pending'&&Number(s.received)>0&&Number(s.refunded)>=Number(s.received);
// 狀態旁的一句白話：現在要做什麼。
export function nextStep(s,{report=null,now=Date.now()}={}){if(!s)return '';
 const region=P8591_REGION_NAME[p8591Region(s)][0],late=t=>ms(t)!=null&&ms(t)<now;
 if(s.status==='refund_pending')return refundDone(s)?'款項已全部退完，請按「標記為已退款」。':s.refunded>0?`已退 ${nt(s.refunded)}，還有 ${nt(s.received-s.refunded)} 沒退。退完後請記錄退款。`:'退款處理中：實際退款後，請記錄退款。';
 if(s.auto_cancelled)return CLOCK_METHODS.includes(s.payment_method)?'期限內沒有付款回報，系統已自動取消。客人說已付款時，請先對帳。':'逾時未付款，系統已自動取消。不用處理。';
 if(s.status==='completed')return '已完成交付，不用處理。';
 if(s.status==='cancelled')return '已取消，不用處理。';
 if(s.status==='refunded')return '已退款，不用處理。';
 if(s.status==='arrived_for_check')return '已收款，請把商品交給客人。';
 if(unpaid(s)){
  if(s.payment_reported){const d=reconcile(s,report);return d&&d.diff?'客人說付了，但金額不同，請先對帳。':'客人說付了，請對帳。'}
  if(s.payment_method==='p8591')return s.p8591?.store_until?'賣場已開，等客人在 8591 付款。':late(s.p8591?.due_at)?`已超過 12 小時，請馬上開 8591 ${region}專屬賣場。`:`請開 8591 ${region}專屬賣場，再傳 LINE 給客人。`;
  if(isOverseas(s.payment_method))return s.overseas?.contacted_at?`已聯繫，等客人付${overseasCurrency(s.payment_method)[0]}。`:late(s.overseas?.due_at)?'已超過 12 小時，請馬上用 LINE 聯繫客人報價。':'請用 LINE 聯繫客人報價。';
  if(s.expired)return '付款期限已過，系統會自動取消。';
  if(s.pay_closed)return '付款期限已過，等客人補回報；沒回報會自動取消。';
  return '等客人付款，現在不用處理。';
 }
 if(s.status==='ordered_from_supplier')return '已收款、訂購中：到貨後請更新狀態再交付。';
 if(ownerStatus(s).next==='pay')return '款項已收齊，請確認後安排交付。';
 if(s.received>0&&s.received<s.total)return `只收到 ${nt(s.received)}，還差 ${nt(s.total-s.received)}。`;
 if(s.received>s.total)return `已收 ${nt(s.received)}，比應收多 ${nt(s.received-s.total)}，請核對。`;
 return '處理中，請到「更多資料」查看。'}
// 期限的一句話；沒有就回空字串。
export function deadlineText(s,now=Date.now()){if(!unpaid(s)||s.payment_reported)return '';
 if(s.payment_method==='p8591')return s.p8591?.store_until?`賣場保留到 ${taipeiShort(s.p8591.store_until)}，逾時自動取消`:s.p8591?.due_at?`${ms(s.p8591.due_at)<now?'原本應':'請'}在 ${taipeiShort(s.p8591.due_at)} 前開立`:'';
 if(isOverseas(s.payment_method))return s.overseas?.contacted_at?(s.hold_until?`保留到 ${taipeiShort(s.hold_until)}，逾時自動取消`:''):s.overseas?.due_at?`${ms(s.overseas.due_at)<now?'原本應':'請'}在 ${taipeiShort(s.overseas.due_at)} 前聯繫`:'';
 return s.hold_until&&!s.expired&&!s.pay_closed?`付款期限 ${taipeiShort(s.hold_until)}`:''}
// 最大的那個數字。8591 沒開賣場時，要用的是含手續費的開賣場金額；應收另外標。
export function mainAmount(s,settlement=null){const total=Number(s?.total||0);
 if(['refund_pending','refunded'].includes(s?.status)&&!s.auto_cancelled)return {label:'訂單金額',value:total,note:`已收 ${nt(s.received)}，已退 ${nt(s.refunded)}`};
 if(s?.auto_cancelled||s?.status==='cancelled')return {label:'訂單金額',value:total,note:'沒有要收款'};
 // 無卡存款存到整百：對銀行帳看實際收到的金額。
 if(settlement?.to_credit>0)return {label:'實際收到',value:Number(settlement.received),note:`貨款 ${nt(settlement.goods)}＋轉補償餘額 ${nt(settlement.to_credit)}`};
 if(settlement&&settlement.gap>0)return {label:'實收金額',value:settlement.received,note:`應收 ${nt(total)}，少收 ${nt(settlement.gap)}`};
 if(['arrived_for_check','completed'].includes(s?.status))return {label:'已收金額',value:Number(s.received||0),note:s.received===total?'已收齊':`訂單金額 ${nt(total)}`};
 if(s?.received>0&&s.received<total)return {label:'還差金額',value:total-s.received,note:`應收 ${nt(total)}，已收 ${nt(s.received)}`};
 if(unpaid(s)&&s.payment_method==='p8591'&&s.p8591?.payable!=null&&!s.p8591.store_until)return {label:'8591 開賣場金額',value:s.p8591.payable,note:`你的應收 ${nt(total)}，8591 手續費 ${nt(s.p8591.fee)}（買家付）`};
 if(s?.payment_method==='p8591'&&s.p8591?.payable!=null)return {label:'應收金額',value:total,note:`8591 開賣場金額 ${nt(s.p8591.payable)}，含手續費 ${nt(s.p8591.fee)}（買家付）`};
 if(isOverseas(s?.payment_method))return {label:'應收金額',value:total,note:`台幣參考價，實際收${overseasCurrency(s.payment_method)[0]}`};
 return {label:'應收金額',value:total,note:''}}
// 應收和客人回報的差額。diff>0 是客人多報，<0 是少報。
export function reconcile(s,report){if(!s||!report||!Number.isFinite(Number(report.amount))||report.amount==null)return null;const up=s.credit?.deposit?s.credit:null,due=Number(up?.deposit??s.total),reported=Number(report.amount),diff=reported-due;
 // 下單時同意存到整百的，應收看應存金額。
 if(up&&!diff)return {due,reported,diff,text:`金額相符（存到整百，多存 ${nt(up.extra)}）`};
 return {due,reported,diff,text:diff===0?'金額相符':diff>0?`客人多回報 ${nt(diff)}`:`客人少回報 ${nt(-diff)}`}}
// 提醒時間。「明天早上 10 點」用台灣日期的隔天。
export const REMIND_CHOICES=[['1h','1 小時後'],['3h','3 小時後'],['morning','明天早上 10 點']];
export function remindAt(choice,now=Date.now()){if(choice==='1h')return now+HOUR;if(choice==='3h')return now+3*HOUR;
 if(choice==='morning'){const tw=new Date(now+8*HOUR);return Date.UTC(tw.getUTCFullYear(),tw.getUTCMonth(),tw.getUTCDate()+1,2)}
 throw Error('unknown reminder')}
