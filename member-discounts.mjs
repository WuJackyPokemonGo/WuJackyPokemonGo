// 會員中心「我的折扣」：只顯示伺服器給的、還能用的個人折扣。折多少、能不能用一律以結帳時伺服器算的為準。
// 結帳設定（config）的 discounts.personal 已經不含用過、收回、過期的，也沒有原因；開著頁面時到期的在這裡收起。
import {foldText} from './discounts.mjs';
const time=v=>v==null?Infinity:Date.parse(v);
// 回傳折扣清單；資料庫沒有折扣功能是空清單；內容看不懂就丟錯誤，由畫面說讀不到，不能當成沒有折扣。
export function ownDiscounts(config){if(!config||typeof config!=='object')throw Error('config');if(config.discounts==null)return [];const list=config.discounts.personal;if(!Array.isArray(list))throw Error('discounts');
 return list.map(d=>{if(!['percent','fixed'].includes(d?.kind)||!Number.isSafeInteger(d.value)||d.value<1||Number.isNaN(time(d.expires_at)))throw Error('discount');return {id:d.id,kind:d.kind,value:d.value,expires_at:d.expires_at??null}})}
export const usable=(list,now)=>list.filter(d=>time(d.expires_at)>now);
// 下一張到期的時間；沒有就是 null。
export const nextExpiry=(list,now)=>{const t=Math.min(...usable(list,now).map(d=>time(d.expires_at)));return Number.isFinite(t)?t:null};
const money=v=>'NT$ '+Number(v).toLocaleString('en-US');
export const discountAmount=d=>d.kind==='percent'?[foldText(d.value),`${d.value}% off`]:[`折 ${money(d.value)}`,`${money(d.value)} off`];
export const discountNote=count=>count>1?['結帳自動套用，每張限用一次；一筆訂單只用折最多的一張。海外付款以報價為準。','Applied automatically at checkout. Each can be used once, and an order uses the one that saves the most. Overseas payments follow our quote.']
 :['結帳自動套用，限用一次。海外付款以報價為準。','Applied automatically at checkout. Can be used once. Overseas payments follow our quote.'];

// 補償餘額：{balance, entries}。資料庫沒有這個功能是 null；內容看不懂就丟錯誤，不能當成 0 元。
export function ownCredit(config){const c=config?.credit;if(c==null)return null;if(!Number.isSafeInteger(c.balance)||c.balance<0||!Array.isArray(c.entries))throw Error('credit');return {balance:c.balance,entries:c.entries.map(e=>{if(!Number.isSafeInteger(e?.amount)||Number.isNaN(Date.parse(e.created_at)))throw Error('credit');return e})}}
export function creditLine(e){const code=e.order_code||'';return e.source==='round_up'?[`無卡存款差額 ${code}`,`Cardless deposit difference ${code}`]:e.source==='converted'?['會員折扣轉入','Moved from a member discount']:e.kind==='hold'?[`訂單 ${code} 折抵`,`Used on order ${code}`]:e.kind==='return'?[`訂單 ${code} 取消，歸還`,`Returned from cancelled order ${code}`]:e.kind==='adjust'?['店家更正','Correction by the shop']:['店家補償','Credit from the shop']}
export const creditAmount=n=>(n<0?'−':'+')+money(Math.abs(n));
