import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {reportedAwaitingCheck,REPORTED_WAIT_TEXT,REPORTED_STATUS,payInfoMode,orderAsShown,orderForPhase,payPhase,forwardPhase,orderSteps,CLOCK_METHODS} from '../checkout-service.mjs';
// Dot 第十階段 B 組 P0（12/18）＋ Jacky V3 P0-1（12/19）：已回報、待人工核對的單不能再顯示應付金額和收款資料。
const T=Date.parse('2026-12-18T04:00:00Z'),min=60000,iso=ms=>new Date(ms).toISOString();
const order=(extra={})=>({id:'o',code:'WJ-TEST',status:'awaiting_payment',payment_method:'bank',total:100,received:0,payment_reported:true,reported_at:iso(T+5*min),created_at:iso(T),hold_until:iso(T+60*min),report_until:iso(T+120*min),payment:{bank_account:'000',linepay_id:'x'},...extra});
const MINUTES=[10,59,60,61,75,119,120,125];
const src=readFileSync(new URL('../checkout.mjs',import.meta.url),'utf8');

test('V3 P0-1: every reportable method × 10/59/60/61/75/119/120/125 min shows only the reported message',()=>{
 assert.deepEqual(CLOCK_METHODS,['bank','cardless','cardless2','linepay']);
 let n=0;
 for(const m of CLOCK_METHODS)for(const at of MINUTES){
  const shown=orderAsShown(order({payment_method:m}),T+at*min);
  assert.equal(payInfoMode(shown),'reported',`${m} @${at}min`);
  // 伺服器也可能已經把期限旗標打開：仍以已回報優先。
  assert.equal(payInfoMode({...shown,pay_closed:true}),'reported',`${m} @${at}min pay_closed`);
  assert.equal(payInfoMode({...shown,expired:true}),'reported',`${m} @${at}min expired flag`);
  n++;
 }
 assert.equal(n,32);
});
test('V3 P0-1: unreported orders keep the 60+60 rule at the same minutes',()=>{
 const want={10:'pay',59:'pay',61:'report_only',75:'report_only',119:'report_only',125:'stop'};
 for(const m of CLOCK_METHODS)for(const [at,mode] of Object.entries(want)){
  const shown=orderAsShown(order({payment_method:m,payment_reported:false,reported_at:null}),T+at*min);
  assert.equal(payInfoMode(shown),mode,`${m} @${at}min`);
 }
 // 60:00、120:00 正好在邊界：沿用 pay-clock 既有判斷（沒改），只確認不會變成已回報畫面。
 for(const at of [60,120])assert.notEqual(payInfoMode(orderAsShown(order({payment_reported:false}),T+at*min)),'reported');
});
test('V3 P0-1: verified, cancelled, expired, auto-cancelled, failed report, 8591 and overseas keep their own text',()=>{
 const cases=[[order({received:100}),'stop'],[order({status:'arrived_for_check',received:100}),'stop'],[order({status:'cancelled'}),'stop'],[order({status:'completed',received:100}),'stop'],[order({auto_cancelled:true,status:'cancelled'}),'stop'],
  [order({payment_reported:false,expired:true}),'stop'],[order({payment_reported:false}),'pay'],[order({payment_method:'p8591',payment_reported:false}),'p8591'],[order({payment_method:'paypal',payment_reported:false}),'overseas']];
 for(const [o,mode] of cases)assert.equal(payInfoMode(o),mode,JSON.stringify({m:o.payment_method,s:o.status,r:o.payment_reported,rc:o.received,x:o.expired,a:o.auto_cancelled}));
 // 付款回報送出失敗：伺服器沒記到回報，仍要看得到收款資料才能再回報。
 assert.equal(payInfoMode(order({payment_reported:false})),'pay');
 assert.equal(reportedAwaitingCheck(null),false);
});
test('V3 P0-1: reload, new session, sign-in again and tab wake all derive from the server order, never an older phase',()=>{
 // 新工作階段／重新整理／重新登入：沒有前一個畫面，直接用伺服器資料。
 for(const at of MINUTES)assert.equal(payInfoMode(orderForPhase(order(),forwardPhase(payPhase(order(),T+at*min),''))),'reported');
 // 背景休眠回來：先前顯示「可付款」也不會蓋過已回報（已回報的 phase 是 server，不受只往前走限制）。
 assert.equal(payPhase(order(),T+10*min),'server');
 assert.equal(forwardPhase('server','pay'),'server');
 assert.equal(payInfoMode(orderForPhase(order(),forwardPhase(payPhase(order(),T+10*min),'pay'))),'reported');
 // Restored payable orders must be rechecked before revealing payment controls.
 assert.match(src,/addEventListener\('pageshow',e=>\{if\(e\.persisted\)resumeOrder\(\)\}\)/);
 assert.match(src,/addEventListener\('focus',resumeOrder\)/);
 assert.match(src,/if\(document\.visibilityState==='visible'\)resumeOrder\(\)/);
 assert.match(src,/function resumeOrder\(\)[\s\S]*includes\(payInfoMode\(current\)\)\)refreshOrder\(true\)/);
});
test('V3 P0-1: renderPayInfo checks the mode first; reported view has no amount, account, steps or copy buttons',()=>{
 const body=src.slice(src.indexOf('function renderPayInfo('));
 const modeAt=body.indexOf('const mode=payInfoMode(o)'),reported=body.indexOf("if(mode==='reported')"),amount=body.indexOf("copyRow(tr('應付金額'");
 assert.ok(modeAt>0&&modeAt<reported&&reported<amount,'mode before any amount row');
 const branch=body.slice(reported,body.indexOf('\n',reported));
 assert.match(branch,/REPORTED_WAIT_TEXT\),'pay-closed pay-reported'\)\);return\}/);
 assert.doesNotMatch(branch,/copyRow|bank_account|linepay_id|step\(/);
 assert.equal(REPORTED_WAIT_TEXT[0],'已收到您的付款回報，正在等待人工核對，請勿再次付款。');
 assert.match(REPORTED_WAIT_TEXT[1],/do not pay again/i);
 assert.doesNotMatch([...REPORTED_WAIT_TEXT,...REPORTED_STATUS].join(' '),/\d|hour|小時/,'no time promise');
});
test('V3 P0-1: summary keeps order code, method, order total (not "to pay") and report time; timer, report form and re-report stay hidden',()=>{
 const sum=src.slice(src.indexOf('function renderSummary('));const line=sum.slice(0,sum.indexOf('\n'));
 assert.match(line,/reportedAwaitingCheck\(o\)\)\{lines\.push\(tr\('訂單總額：','Order total: '\)\+money\(o\.total\)\);if\(o\.reported_at\)lines\.push\(tr\('付款回報時間：'/);
 assert.match(src,/function holdLeft\(o\)\{if\(!o\|\|!o\.hold_until\|\|o\.expired\|\|o\.payment_reported/,'countdown hidden once reported');
 assert.match(src,/function canReportPayment\(o\)\{return !!o&&\['pay','report_only'\]\.includes\(payInfoMode\(o\)\)&&o\.payment_method!=='p8591'&&!isOverseas\(o\.payment_method\)&&!o\.expired&&!o\.auto_cancelled&&!o\.payment_reported/,'report form hidden once reported');
 assert.match(src,/\$\('paymentForm'\)\.hidden=!canReportPayment\(o\)/,'report form follows canReportPayment');
 assert.match(src,/\$\('report'\)\.disabled=busy\|\|o\.payment_reported/,'cannot submit a second report');
 assert.match(src,/if\(reportedAwaitingCheck\(o\)\|\|/,'status line uses the shared reported text');
 assert.doesNotMatch(src,/report_hold_hours\|\|24/,'no 24-hour promise left on the status line');
 const st=orderSteps(order());assert.equal(st.steps[1].state,'done');assert.equal(st.steps[2].state,'current');assert.equal(st.stopped,false);
});
test('V3 P0-1: member order list uses the same wording',()=>{
 const acc=readFileSync(new URL('../account.mjs',import.meta.url),'utf8');
 assert.match(acc,/已回報付款・待人工核對/);assert.doesNotMatch(acc,/小時內/);
});
