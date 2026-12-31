import {tr} from './storefront-locale.mjs';
import {orderRules,duration} from './order-rules.mjs';
// 結帳頁只有中文和英文，其他七種語言在進結帳前先看到付款期限。數字一樣只用結帳設定的；讀不到就不寫數字。
const UNITS={ja:[' 時間',' 分'],ko:['시간','분'],vi:[' giờ',' phút'],th:[' ชั่วโมง',' นาที'],id:[' jam',' menit'],es:[' horas',' minutos',' hora'],pt:[' horas',' minutos',' hora']};
const span=(min,lang)=>{const u=UNITS[lang];if(!u)return duration(min)[1];const h=min/60;return Number.isInteger(h)?h+(h===1&&u[2]||u[0]):min+u[1]};
export function foreignDeadline(config,lang){const {hold,report}=orderRules(config);
 if(report===null)return tr('付款期限（銀行轉帳、無卡存款、LINE Pay）：請依訂單頁顯示的期限付清並回報付款。8591 和海外付款不適用。','Payment deadline (bank transfer, cardless deposit, LINE Pay): pay in full and report your payment by the deadlines on your order page. Not for 8591 or overseas payments.',lang);
 return tr('付款期限（銀行轉帳、無卡存款、LINE Pay）：下單後 {pay}內付清，{report}內回報付款。8591 和海外付款不適用。','Payment deadline (bank transfer, cardless deposit, LINE Pay): pay in full within {pay} and report it within {report} of ordering. Not for 8591 or overseas payments.',lang).replace('{pay}',span(hold,lang)).replace('{report}',span(report,lang))}
