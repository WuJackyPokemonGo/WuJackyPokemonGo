// 「前往回報付款」按鈕和目前步驟的捷徑，要和回報表單同進退：表單看得到才出現，付款回報遮罩出現時一起收起。
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {page,settle,T0} from './checkout-page-harness.mjs';

const iso=ms=>new Date(T0+ms).toISOString();
const steps=p=>p.$('orderSteps').children.filter(li=>li.classList.contains('step-jump'));
const entry=p=>({button:!p.$('result').hidden&&!p.$('reportJump').hidden,step:!p.$('result').hidden&&steps(p).length===1});
const shows=(p,on,why)=>{assert.deepEqual(entry(p),{button:on,step:on},why);assert.equal(p.form,on,why+'：表單')};
const jumps=p=>{let n=0;p.$('paymentForm').scrollIntoView=()=>{n++};p.$('reportJump').onclick();steps(p)[0].children[0].onclick();return n};

for(const method of ['bank','linepay','cardless','cardless2'])test(`待付款（${method}）：按鈕和目前步驟都出現，都會捲到表單`,async()=>{
 const p=await page({method});shows(p,true,method);assert.equal(jumps(p),2);
});
test('付款期限已過、還能回報（report_only）：伺服器標記或時間自然走到，都仍然出現',async()=>{
 const p=await page({order:{pay_closed:true,hold_until:iso(-6e5),report_until:iso(3e6)}});shows(p,true,'pay_closed');assert.equal(jumps(p),2);
 const q=await page();q.server.lookup='ok';q.time.now=T0+3.1e6;await q.pass(2);
 assert.match(q.$('payInfo').textContent,/付款期限已過/);shows(q,true,'期限自然走過');assert.equal(jumps(q),2);
});
const HIDDEN={
 '已回報':{payment_reported:true},
 '8591':{payment_method:'p8591',p8591:{},hold_until:null,report_until:null},
 '海外':{payment_method:'wise',overseas:{},hold_until:null,report_until:null},
 '已取消':{status:'cancelled'},
 '逾時自動取消':{status:'cancelled',auto_cancelled:true},
 '已逾時':{expired:true},
 '已付清':{received:100},
 '已收部分款':{received:40},
 '備貨中':{status:'preparing',received:100},
 '已完成':{status:'completed',received:100},
 '退款中':{status:'refund_pending',received:100},
 '已退款':{status:'refunded'},
 '期限資料不明':{hold_until:null},
};
for(const [name,order] of Object.entries(HIDDEN))test(`${name}：按鈕和目前步驟捷徑都不出現`,async()=>shows(await page({order}),false,name));

test('送出中：跟著遮罩收起；成功後不再出現',async()=>{
 const p=await page();await p.fill();p.server.held=[];p.send();await settle();
 assert.equal(p.gate.hidden,false);shows(p,false,'送出中');
 p.show('hidden');p.show('visible');await settle();shows(p,false,'送出中切換分頁');
 const go=p.server.held;p.server.held=null;go.forEach(f=>f());await settle();assert.equal(p.reported,true);shows(p,false,'成功');
});
test('伺服器明確拒絕：表單恢復，按鈕一起恢復且能用',async()=>{
 const p=await page();await p.fill();p.server.report='report_time_future';p.send();await settle();
 assert.equal(p.gate.hidden,true);shows(p,true,'拒絕');assert.equal(jumps(p),2);
});
test('結果不明：查詢中、查不到都收起；查到未回報才恢復，查到已回報不出現',async()=>{
 for(const saved of [false,true]){
  const p=await page();await p.fill();p.server.report=saved?'lost':'dropped';p.server.lookup='down';p.send();await settle();
  assert.equal(p.gate.hidden,false);assert.equal(p.retry.hidden,false,'查不到，出現重試');shows(p,false,'查不到');
  p.server.lookup='ok';p.server.held=[];p.retry.onclick();await settle();shows(p,false,'查詢中');
  const go=p.server.held;p.server.held=null;go.forEach(f=>f());await settle();shows(p,!saved,saved?'已回報':'未回報');
 }
});
test('回到畫面重新查詢：查詢中收起，查到後恢復',async()=>{
 const p=await page();p.server.held=[];p.show('hidden');p.show('visible');await settle();
 assert.equal(p.gate.hidden,false);shows(p,false,'查詢中');
 const go=p.server.held;p.server.held=null;go.forEach(f=>f());await settle();shows(p,true,'查到');
});
test('在畫面上取消訂單或回報期限走完：按鈕跟著消失',async()=>{
 const p=await page();p.server.cancelled=true;p.show('hidden');p.show('visible');await settle();shows(p,false,'取消');
 const q=await page();q.time.now=T0+7e6;await q.pass(2);shows(q,false,'回報期限已過');
});
test('打開既有訂單（查詢碼、我的訂單）：畫面停在訂單與付款資訊',()=>{
 const src=readFileSync(new URL('../checkout.mjs',import.meta.url),'utf8');
 assert.match(src,/function showOrder\(\)\{if\(!\$\('result'\)\.hidden\)\$\('result'\)\.scrollIntoView/);
 assert.match(src,/renderOrder\(result\);tell\(null\);showOrder\(\)/);
 assert.match(src,/removeAttribute\('aria-busy'\);if\(current\)showOrder\(\);/);
});
