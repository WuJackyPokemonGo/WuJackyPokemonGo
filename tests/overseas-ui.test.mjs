import test from 'node:test';import assert from 'node:assert/strict';
import {parseReceived,settlementPill,overseasStatus,overseasPlaced,ownerStatus,orderSteps,isOverseas,checkoutPayload} from '../checkout-service.mjs';
test('實收金額：數字或加減算式',()=>{
 assert.deepEqual(parseReceived('345'),{value:345,expr:null});assert.deepEqual(parseReceived(' 350 - 5 '),{value:345,expr:'350-5'});
 assert.deepEqual(parseReceived('350-3-2'),{value:345,expr:'350-3-2'});assert.deepEqual(parseReceived('350－5'),{value:345,expr:'350-5'});
 for(const bad of ['','-5','350-','5*3','3.5','abc'])assert.equal(parseReceived(bad),null,bad);
});
test('標籤：差額 5 元以上才顯示',()=>{
 assert.equal(settlementPill({received:345,gap:5,kind:'fee'}),'實收 345｜手續費 5');assert.equal(settlementPill({received:340,gap:10,kind:'discount'}),'實收 340｜折讓 10');
 assert.equal(settlementPill({received:348,gap:2,kind:'discount'}),'');assert.equal(settlementPill({received:350,gap:0}),'');assert.equal(settlementPill(null),'');
});
test('海外單狀態、步驟、文字',()=>{
 assert.ok(isOverseas('payme')&&isOverseas('binance')&&!isOverseas('bank')&&!isOverseas('p8591'));
 const o={payment_method:'fps',status:'pending_review',received:0,total:100,overseas:{contacted_at:null,due_at:'2026-12-07T12:00:00Z'},hold_until:null};
 assert.match(overseasStatus(o)[0],/待 Wu Jacky 聯繫報價/);assert.equal(ownerStatus(o).label,'待聯繫報價（港幣）');
 const c={...o,overseas:{contacted_at:'2026-12-07T01:00:00Z'},hold_until:'2026-12-08T01:00:00Z'};
 assert.match(overseasStatus(c)[0],/已聯繫・請依報價付款（保留至 12\/08 09:00）/);assert.equal(ownerStatus({...c,payment_method:'wise'}).label,'已聯繫・待付款（美元）');
 assert.deepEqual(orderSteps(o).steps.map(s=>s.zh),['訂單成立','待聯繫報價','待確認收款','待交貨']);assert.equal(orderSteps(c).steps[1].state,'done');assert.equal(orderSteps(c).steps[1].zh,'已聯繫報價');
 assert.match(overseasPlaced('tng')[0],/12 小時內透過 LINE 聯繫你，告知令吉的應付金額/);assert.match(overseasPlaced('alipay_cn')[1],/CNY/);
 assert.equal(overseasStatus({...o,status:'arrived_for_check'}),null);
});
test('海外方式：後台有開才能送出',()=>{
 const values={line_name:'a',email:'a@b.co',payment_method:'payme',accepted_terms:true},cart=[{id:'p',qty:1}],products=[{id:'p',price:80,status:'available',stock_quantity:3}];
 assert.throws(()=>checkoutPayload(values,cart,products,{payment_methods:['bank']},'r'),e=>e.code==='method');
 assert.equal(checkoutPayload(values,cart,products,{payment_methods:['bank','payme']},'r').payment_method,'payme');
});
test('海外方式名稱帶幣種、LINE 報價訊息',async()=>{
 const {orderMethodName,overseasLineMessage}=await import('../checkout-service.mjs');
 assert.deepEqual(orderMethodName('payme'),['港幣 PayMe','PayMe (HKD)']);assert.deepEqual(orderMethodName('tng'),['令吉 TNG','Touch ’n Go (MYR)']);
 assert.equal(orderMethodName('bank')[0],'轉帳／匯款');
 const [zh,en]=overseasLineMessage('WJ-9','wechat','2026-12-08T13:00:00Z','120');
 assert.match(zh,/訂單 WJ-9/);assert.match(zh,/應付金額：CNY 120/);assert.match(zh,/付款方式：微信支付/);assert.match(zh,/12\/08 21:00（台灣時間）前付款/);
 assert.match(en,/Amount to pay: CNY 120/);assert.match(overseasLineMessage('WJ-9','paypal','2026-12-08T13:00:00Z','')[0],/USD ＿＿/);
});
test('客人端頁面載入有版本號的打包檔',async()=>{
 const {readFile}=await import('node:fs/promises');const r=f=>readFile(new URL('../'+f,import.meta.url),'utf8');
 for(const f of ['checkout.html','checkout-review.html'])assert.match(await r(f),/src="assets\/checkout\.bundle\.js\?v=h[0-9a-f]{10}"/,f);
 assert.match(await r('account.html'),/src="assets\/account\.bundle\.js\?v=h[0-9a-f]{10}"/);
 for(const f of ['index.html','shop.html'])assert.match(await r(f),/href="account\.html"/,f);
 for(const f of ['backgrounds.html','map.html'])assert.doesNotMatch(await r(f),/href="account\.html"/,f+'：查資料頁不放會員（Jacky 12/07）');
});
