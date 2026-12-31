// 會員中心「我的折扣」：只顯示伺服器給的、還能用的個人折扣。折多少、能不能用一律以結帳時伺服器算的為準。
// 結帳設定（config）的 discounts.personal 已經不含用過、收回、過期的，也沒有原因；開著頁面時到期的在這裡收起。
import {foldText} from './discounts.mjs';
const time=v=>v==null?Infinity:Date.parse(v);
// 回傳折扣清單；資料庫沒有折扣功能是空清單；內容看不懂就丟錯誤，由畫面說讀不到，不能當成沒有折扣。
export function ownDiscounts(config){if(!config||typeof config!=='object')throw Error('config');if(config.discounts==null)return [];const list=config.discounts.personal;if(!Array.isArray(list))throw Error('discounts');
 return list.map(d=>{if(!['percent','fixed'].includes(d?.kind)||!Number.isSafeInteger(d.value)||d.value<1||Number.isNaN(time(d.expires_at)))throw Error('discount');return {id:d.id,kind:d.kind,value:d.value,expires_at:d.expires_at??null,...(d.min_spend>1?{min_spend:d.min_spend}:{})}})}
export const usable=(list,now)=>list.filter(d=>time(d.expires_at)>now);
// 下一張到期的時間；沒有就是 null。
export const nextExpiry=(list,now)=>{const t=Math.min(...usable(list,now).map(d=>time(d.expires_at)));return Number.isFinite(t)?t:null};
const money=v=>'NT$ '+Number(v).toLocaleString('en-US');
export const discountAmount=d=>d.kind==='percent'?[foldText(d.value),`${d.value}% off`]:[`折 ${money(d.value)}`,`${money(d.value)} off`];
// 最低消費；沒有就是 null。
export const discountMinimum=d=>d.min_spend>1?[`滿 ${money(d.min_spend)} 可用`,`On orders of ${money(d.min_spend)} or more`]:null;
export const discountNote=count=>count>1?['結帳自動套用，每張限用一次；一筆訂單只用折最多的一張。海外付款以報價為準。','Applied automatically at checkout. Each can be used once, and an order uses the one that saves the most. Overseas payments follow our quote.']
 :['結帳自動套用，限用一次。海外付款以報價為準。','Applied automatically at checkout. Can be used once. Overseas payments follow our quote.'];

// 購物餘額：{balance, entries, more}。資料庫沒有這個功能（設定裡沒有 credit）是 null；已登入卻拿不到、內容看不懂就丟錯誤，不能當成 0 元。
const checkEntries=list=>list.map(e=>{if(!Number.isSafeInteger(e?.amount)||Number.isNaN(Date.parse(e.created_at)))throw Error('credit');return e});
export function ownCredit(config){if(!config||!('credit' in config))return null;const c=config.credit;if(!creditReadable(c)||!Array.isArray(c.entries))throw Error('credit');return {balance:c.balance,...creditPage(c)}}
export const creditReadable=c=>Number.isSafeInteger(c?.balance)&&c.balance>=0;
export function creditPage(p){if(!Array.isArray(p?.entries))throw Error('credit');return {entries:checkEntries(p.entries),more:p.more===true}}
// [中文, 英文, 日文]
export function creditLine(e){const c=e.order_code||'',cash=e.kind==='cash_out';
 return e.source==='round_up'?[`無卡存款差額 ${c}`,`Cardless deposit difference ${c}`,`注文 ${c} のカードレス入金差額`]
 :e.source==='overpaid'?[`多付的款項 ${c}`.trim(),`Extra payment ${c}`.trim(),`${c} 超過入金分`.trim()]
 :e.source==='converted'?['會員折扣轉入','Converted from a member discount','会員割引からの移行']
 :cash?(e.state==='pending'?['退還現金處理中','Cash refund in progress','現金で返金手続き中']:e.state==='cancelled'?['退還現金（已取消）','Cash refund (cancelled)','現金返金（取消済み）']:['已退還現金','Refunded in cash','現金で返金済み'])
 :e.kind==='cash_out_cancel'?['退還現金取消，加回','Returned from a cancelled cash refund','現金返金の取消による返還']
 :e.kind==='restore_undo'?[`訂單 ${c} 退款撤回，扣回`,`Taken back: refund withdrawn for order ${c}`,`注文 ${c} の返金取消による差引`]
 :e.kind==='hold'?[`訂單 ${c} 折抵`,`Used on order ${c}`,`注文 ${c} に充当`]
 :e.kind==='return'?[`訂單 ${c} 取消，歸還`,`Returned from cancelled order ${c}`,`注文 ${c} のキャンセルによる返還`]
 :e.kind==='restore'?[`訂單 ${c} 退款，歸還`,`Returned from refunded order ${c}`,`注文 ${c} の返金による返還`]
 :e.kind==='adjust'?['店家更正','Correction by the shop','店舗による調整']:['店家補償','Credit from the shop','店舗による補償']}
export const creditAmount=n=>(n<0?'−':'+')+money(Math.abs(n));
