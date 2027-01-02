import {PAY_ROUTES} from './checkout-service.mjs';
// 付款期限、回報寬限、每單件數上限、未付款筆數上限：前台只顯示結帳設定（config）給的數字。
// 設定讀不到或不合法時改用不含數字的說法，不猜。這裡只產生說明文字；能不能付款、回報、下單的判斷不看這裡，
// 一律照訂單自己的期限（checkout-service.mjs 的 payPhase）和資料庫。範圍和後台設定的限制相同。
const int=(v,min,max)=>{const n=typeof v==='number'?v:typeof v==='string'&&/^\d+$/.test(v)?Number(v):NaN;return Number.isInteger(n)&&n>=min&&n<=max?n:null};
// 正式公開設定目前沒有 max_unpaid_per_buyer；購買須知引用的條款第 7 條有同一上限，設定缺欄時從條款讀，不寫死。
function unpaidFromTerms(config){
 const text=`${config?.terms_zh||''}\n${config?.terms_en||''}`;
 const m=text.match(/最多保有\s*(\d+)\s*筆未付款/)||text.match(/最多\s*(\d+)\s*筆未付款/)||text.match(/only\s+(\d+)\s+unpaid orders?/i);
 return m?int(Number(m[1]),1,20):null;
}
export function orderRules(config){
 const hold=int(config?.hold_minutes,10,1440),grace=int(config?.report_grace_minutes,0,1440);
 return {hold,report:hold!==null&&grace!==null?hold+grace:null,maxUnits:int(config?.max_units,1,99),maxUnpaid:int(config?.max_unpaid_per_buyer,1,20)??unpaidFromTerms(config)};
}
// 60 → 1 小時／1 hour；90 → 90 分鐘／90 minutes。回傳 [中文, 英文]。
export function duration(min){const h=min/60;return Number.isInteger(h)?[`${h} 小時`,`${h} hour${h===1?'':'s'}`]:[`${min} 分鐘`,`${min} minutes`]}
const KEPT=['已回報的訂單會保留到本店確認收款或取消訂單','reported orders stay held until we confirm payment or cancel the order'];
const LINES={
 pay({hold}){if(hold===null)return ['轉帳、無卡存款、LINE Pay：請在訂單頁顯示的付款期限內付清，以實際入帳時間為準。','Bank transfer, cardless deposit and LINE Pay: pay in full by the deadline shown on your order page; the time the money arrives counts.'];
  const [z,e]=duration(hold);return [`轉帳、無卡存款、LINE Pay：下單後 ${z}內付清，以實際入帳時間為準。`,`Bank transfer, cardless deposit and LINE Pay: pay in full within ${e} of ordering; the time the money arrives counts.`]},
 report({hold,report}){if(report===null)return ['付清後請在訂單頁顯示的回報期限前回報付款。付款期限過後請勿再付款。','After paying, report it by the report deadline shown on your order page. Do not pay after the payment deadline.'];
  const [z,e]=duration(report);return report===hold?[`下單後 ${z}內也要在網站回報付款，期限過後請勿再付款。`,`Also report your payment on the site within ${e} of ordering. Do not pay after the deadline.`]
   :[`下單後 ${z}內在網站回報付款。付款期限過後只能回報已完成的付款，不能再付款。`,`Report your payment on the site within ${e} of ordering. After the payment deadline you can only report a payment already made; do not pay then.`]},
 cancel({report}){if(report===null)return [`超過回報期限仍未回報，訂單會自動取消並釋出庫存；${KEPT[0]}。`,`Orders not reported by the deadline are cancelled automatically and the stock is released; ${KEPT[1]}.`];
  const [z,e]=duration(report);return [`下單滿 ${z}仍未回報，訂單會自動取消並釋出庫存；${KEPT[0]}。`,`Orders not reported within ${e} are cancelled automatically and the stock is released; ${KEPT[1]}.`]},
 summary({hold,report}){const tail=[`${KEPT[0]}（8591、海外付款依本店聯繫時間）。`,`${KEPT[1]} (8591 and overseas payments follow the times we contact you).`];
  if(report===null)return [`付款前須知：轉帳、無卡存款、LINE Pay 請在訂單頁顯示的付款期限內付清（以實際入帳時間為準），並在回報期限前回報付款；逾時未回報會自動取消，${tail[0]}`,`Before you pay: for bank transfer, cardless deposit and LINE Pay, pay in full by the deadline shown on your order page (the time the money arrives counts) and report the payment by the report deadline. Orders not reported in time are cancelled automatically; ${tail[1]}`];
  const [hz,he]=duration(hold),[rz,re]=duration(report);
  return [`付款前須知：轉帳、無卡存款、LINE Pay 請於下單後 ${hz}內付清（以實際入帳時間為準），並於下單後 ${rz}內回報付款；${rz}仍未回報會自動取消，${tail[0]}`,`Before you pay: for bank transfer, cardless deposit and LINE Pay, pay in full within ${he} of ordering (the time the money arrives counts) and report the payment within ${re}. Orders not reported within ${re} are cancelled automatically; ${tail[1]}`]},
 limits({maxUnits,maxUnpaid}){
  const u=maxUnits===null?['每筆訂單的件數設有上限','there is a limit on items per order']:[`每筆訂單最多 ${maxUnits} 件`,`up to ${maxUnits} item${maxUnits===1?'':'s'} per order`];
  const p=maxUnpaid===null?['每位買家同時保有的未付款訂單數也有上限','and a limit on unpaid orders per buyer at a time']:[`每位買家同時最多 ${maxUnpaid} 筆未付款訂單`,`and up to ${maxUnpaid} unpaid order${maxUnpaid===1?'':'s'} per buyer at a time`];
  // 資料庫算上限時，已回報但還沒確認收款的訂單也算（self-checkout.sql 的 pending_count），所以要寫出來。
  return [`下單限制：${u[0]}，${p[0]}（不分付款方式）；已回報付款、等本店核對的訂單也算在內。`,`Order limits: ${u[1]}, ${p[1]} (any payment method); orders with a reported payment that we have not confirmed yet also count.`]},
 route({hold,report}){if(report===null)return PAY_ROUTES.taiwan.lines[1];
  const [hz,he]=duration(hold),[rz,re]=duration(report);return [`期限：下單後 ${hz}內付清（以實際入帳時間為準），${rz}內在訂單頁回報付款。`,`Deadline: pay in full within ${he} of ordering (the time the money arrives counts) and report it on the order page within ${re}.`]}};
export const ruleText=(key,config)=>LINES[key](orderRules(config));
// 付款流程說明：站內付款那條路線的期限換成目前設定的數字；8591、海外照原文。
export const routeLines=(key,config)=>PAY_ROUTES[key].lines.map((l,i)=>key==='taiwan'&&i===1?ruleText('route',config):l);
// 頁面上 data-rule="…" 的句子：HTML 先放不含數字的版本，設定讀到後才換成有數字的。
export function applyRules(root,config,zh){for(const e of root.querySelectorAll('[data-rule]')){const [z,en]=ruleText(e.dataset.rule,config);e.textContent=zh?z:en}}
