import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {ruleText} from '../order-rules.mjs';
const read=f=>readFileSync(new URL('../'+f,import.meta.url),'utf8');
test('結帳摘要照 12/11 規則：1 小時付清、2 小時回報、未回報才取消、已回報保留（中英）',()=>{
 for(const f of ['checkout.html','checkout-review.html']){
  const html=read(f);
  assert.doesNotMatch(html,/需於下單後 1 小時內付款，逾時自動取消/,f);
  assert.match(html,/data-rule="summary"/,f);assert.match(ruleText('summary',{hold_minutes:60,report_grace_minutes:60})[0],/1 小時內付清（以實際入帳時間為準），並於下單後 2 小時內回報付款；2 小時仍未回報會自動取消，已回報的訂單會保留到本店確認收款或取消訂單/);
  assert.match(ruleText('summary',{hold_minutes:60,report_grace_minutes:60})[1],/report the payment within 2 hours\. Orders not reported within 2 hours are cancelled automatically; reported orders stay held until we confirm payment or cancel the order/);
  assert.match(html,/<p id="reportDeadline" class="report-deadline" hidden><\/p>\s*<button id="reportJump"/,f);
  assert.match(html,/<p id="holdTimer" class="hold-timer" hidden><\/p>/,f);
 }
});
test('訂單頁：付款倒數旁同時顯示回報截止；狀態列寫付款與回報兩個時間',()=>{
 const js=read('checkout.mjs');
 assert.match(js,/function renderReportDeadline\(o,show\)/);
 assert.match(js,/renderReportDeadline\(o,canReportPayment\(o\)\)/);
 assert.match(js,/前付款・\$\{hhmm\(o\.report_until\)\} 前回報/);
 assert.match(read('checkout-preview.mjs'),/report_until:payload\.payment_method==='p8591'\|\|isOverseas\(payload\.payment_method\)\?null:new Date\(now\.getTime\(\)\+7200000\)/);
});
