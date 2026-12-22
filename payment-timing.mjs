// 後台：付款時間判斷（只提醒，不擋回報、不取消、不退款）。資料來自 admin_checkout_timing（order-rules-and-timing.sql）。
// 只有管理員核實的入帳時間能判斷準時或晚付款；客人自己填的時間一律標「未核實」。
const fmt=iso=>{const t=Date.parse(iso);return Number.isFinite(t)?new Intl.DateTimeFormat('zh-TW',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(t)):''};
const REPORT={in_time:'在付款期限內回報',in_grace:'付款期限過後才回報，仍在回報期限內',missed:'回報期限內沒有回報',waiting:'還沒回報，回報期限未到',unknown:'沒有原本期限的紀錄，無法判斷是否準時回報'};
// 回傳 null＝不適用（8591、海外單）；否則 {tone,title,lines}。
export function timingView(t){
 if(t?.applies===false)return null;
 if(!t||t.applies!==true)return {tone:'unknown',title:'付款時間：無法判斷',lines:['目前讀不到付款時間資料。']};
 const known=t.payment==='on_time'||t.payment==='late',late=t.payment==='late',lateReport=['in_grace','missed'].includes(t.report);
 const title=late?'⚠ 晚付款：入帳時間晚於付款期限':t.payment==='on_time'?t.report==='missed'?'準時付款，但沒有在期限內回報':t.report==='in_grace'?'準時付款，較晚回報（仍在回報期限內）':'準時付款':'付款時間：無法判斷';
 const lines=[t.pay_until?`付款期限：${fmt(t.pay_until)}`:'付款期限：沒有紀錄（舊訂單回報後，原本的期限不會保留）'];
 if(t.verified_paid_at)lines.push(`入帳時間：${fmt(t.verified_paid_at)}（你核實後登錄）`);
 else lines.push('入帳時間：還沒登錄。請查銀行或 LINE Pay 明細後登錄。');
 if(t.claimed_paid_at)lines.push(`客人填的付款時間：${fmt(t.claimed_paid_at)}（未核實，不用來判斷）`);
 lines.push(`回報：${t.reported_at?fmt(t.reported_at)+'，':''}${REPORT[t.report]??REPORT.unknown}`);
 if(late)lines.push('要出貨、退款或取消，由你決定；系統不會自動處理。');
 return {tone:late?'late':known?(lateReport?'note':'ok'):'unknown',title,lines};
}
// 下單當時的設定；舊訂單沒有就直說，不用現在的設定代替。
export function rulesText(rules){
 if(!rules||typeof rules!=='object')return '沒有紀錄（這筆訂單成立時還沒有保存設定）';
 const v=(k,unit)=>Number.isInteger(rules[k])?`${rules[k]} ${unit}`:'沒有紀錄';
 return `付款期限 ${v('hold_minutes','分鐘')}、回報寬限 ${v('report_grace_minutes','分鐘')}、每單上限 ${v('max_units','件')}、未付款上限 ${v('max_unpaid_per_buyer','筆')}`;
}
// datetime-local 的值一律當台灣時間；格式不對回傳 null。
export function taipeiInputToIso(v){if(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(v||''))return null;const d=new Date(v+':00+08:00');return Number.isNaN(d.getTime())?null:d.toISOString()}
export function isoToTaipeiInput(iso){const t=Date.parse(iso);return Number.isFinite(t)?new Date(t+8*3600e3).toISOString().slice(0,16):''}
