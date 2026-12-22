import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {payPhase,orderAsShown,orderForPhase,forwardPhase,serverOffset,offsetFromFlags,orderSteps,CLOCK_METHODS} from '../checkout-service.mjs';
const T=Date.parse('2026-12-17T04:00:00Z'),min=60000,iso=ms=>new Date(ms).toISOString();
const order=(extra={})=>({id:'o',status:'awaiting_payment',payment_method:'bank',total:180,received:0,payment_reported:false,created_at:iso(T),hold_until:iso(T+60*min),report_until:iso(T+120*min),...extra});

test('B-PAY-CLOCK: 59:59 pay, 60:01 report only, 120:01 closed',()=>{
 const o=order();
 assert.equal(payPhase(o,T+59*min+59000),'pay');
 assert.equal(payPhase(o,T+60*min+1000),'report');
 assert.equal(payPhase(o,T+119*min+59000),'report');
 assert.equal(payPhase(o,T+120*min+1000),'closed');
 assert.equal(orderAsShown(o,T+59*min).pay_closed,undefined,'nothing changes while payment is open');
 const r=orderAsShown(o,T+61*min);assert.equal(r.pay_closed,true);assert.equal(r.expired,undefined);
 const c=orderAsShown(o,T+121*min);assert.equal(c.expired,true);assert.equal(c.pay_closed,false);
 assert.equal(o.pay_closed,undefined,'the raw order is never mutated');
 assert.equal(orderSteps(c).stopped,true);
});
test('B-PAY-CLOCK: no report window (same deadline) goes straight from pay to closed',()=>{
 const o=order({report_until:iso(T+60*min)});
 assert.equal(payPhase(o,T+60*min+1000),'closed');
 assert.equal(payPhase(order({report_until:null}),T+61*min),'closed');
});
test('B-PAY-CLOCK: reported, paid, cancelled, 8591, overseas and infinite holds follow the server',()=>{
 for(const o of [order({payment_reported:true}),order({received:180}),order({status:'cancelled'}),order({payment_method:'p8591'}),order({payment_method:'paypal'}),order({hold_until:'infinity'})])assert.equal(payPhase(o,T+200*min),'server',JSON.stringify(o).slice(0,80));
 assert.equal(payPhase(order({auto_cancelled:true}),T),'closed');
 assert.equal(payPhase(order({pay_closed:true}),T+10*min),'report','server says payment closed even if the device clock is behind');
 assert.deepEqual(CLOCK_METHODS,['bank','cardless','cardless2','linepay']);
 for(const m of CLOCK_METHODS)assert.equal(payPhase(order({payment_method:m}),T+61*min),'report');
});
test('B-PAY-CLOCK: checkout redraws on phase change, re-reads the order, polls without server time, and checks again when the tab returns',()=>{
 const js=readFileSync(new URL('../checkout.mjs',import.meta.url),'utf8');
 assert.match(js,/function watchPhase\(\)\{if\(!current\)return;const phase=phaseNow\(current\);\n if\(phase!==shownPhase\)\{renderOrder\(current\);if\(Date\.now\(\)-phaseRefresh>=30000\)refreshOrder\(\);return\}/);
 assert.match(js,/const waited=Date\.now\(\)-phaseRefresh;\n if\(\['pay','report'\]\.includes\(phase\)&&document\.visibilityState==='visible'&&\(missedChecks\?waited>=RETRY_MS:!freshClock\(\)&&waited>=RECHECK_MS\)\)refreshOrder\(\)/);
 assert.match(js,/RECHECK_MS=60000,RETRY_MS=15000,MISSED_LIMIT=2;/);
 assert.match(js,/if\(o!==current\)\{revision\+\+;missedChecks=0;if\(blocked\)setCheck\(null\);syncClock\(o\);phaseRefresh=Date\.now\(\)\}current=o;shownPhase=phaseNow\(o\);shownId=o\.id;o=orderForPhase\(o,shownPhase\);/);
 assert.match(js,/function renderTimer\(\)\{const t=\$\('holdTimer'\);if\(!t\)return;watchPhase\(\);/);
 assert.match(js,/left=holdLeft\(o\)\?new Date\(o\.hold_until\)-clock\(\):0/);
 assert.match(js,/const m=Math\.ceil\(\(new Date\(o\.hold_until\)-clock\(\)\)\/60000\)/);
 assert.match(js,/visibilitychange/);
 assert.match(js,/期限內未收到付款回報，已自動取消・已付款請聯絡官方 LINE/);
});
test('B-PAY-CLOCK: device clock correction from server time or, without it, from the server flags',()=>{
 assert.equal(serverOffset(T,T-600000-200,T-600000+200),600000,'device 10 min behind');
 assert.equal(serverOffset(T,T+600000-100,T+600000+100),-600000,'device 10 min ahead');
 const o=order(),dev=T+70*min;// 裝置快 10 分鐘：伺服器時間 T+60 分前一刻，伺服器說還能付款
 const ahead=offsetFromFlags(o,dev,0);assert.equal(dev+ahead,T+60*min-1000);assert.equal(payPhase(o,dev+ahead),'pay');
 const behind=offsetFromFlags(order({pay_closed:true}),T+50*min,0);assert.equal(payPhase(order({pay_closed:true}),T+50*min+behind),'report');
 const late=offsetFromFlags(order({expired:true}),T+100*min,0);assert.equal(T+100*min+late,T+120*min);
 assert.equal(offsetFromFlags(order({pay_closed:true}),T+130*min,0),T+120*min-1000-(T+130*min),'server still in the report window');
 assert.equal(offsetFromFlags(o,T+10*min,123),123,'no contradiction keeps the current offset');
 for(const x of [order({payment_method:'p8591'}),order({payment_reported:true}),order({hold_until:'infinity'})])assert.equal(offsetFromFlags(x,T+70*min,5),5);
});
test('B-PAY-CLOCK: without server time the shown phase only moves forward',()=>{
 assert.equal(forwardPhase('pay','report'),'report');assert.equal(forwardPhase('report','closed'),'closed');
 assert.equal(forwardPhase('closed','pay'),'closed');assert.equal(forwardPhase('pay',''),'pay');
 assert.equal(forwardPhase('server','report'),'server','server-side states (reported, paid) always win');
 assert.equal(orderForPhase(order(),'report').pay_closed,true);
});
test('B-PAY-CLOCK: the checkout gateway sends its own time and the client records it',async()=>{
 const w=readFileSync(new URL('../supabase/functions/self-checkout/worker.mjs',import.meta.url),'utf8');
 assert.match(w,/return json\(\{data:result\.data,server_time:new Date\(\)\.toISOString\(\)\},200,origin\);/);
 const {createCheckoutService}=await import('../checkout-service.mjs');
 const mem=()=>{const m=new Map();return {getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)}};
 const now=Date.now();
 const svc=createCheckoutService({session:mem(),local:mem(),fetcher:async()=>({ok:true,json:async()=>({data:{enabled:true},server_time:new Date(now+600000).toISOString()})})});
 assert.equal(svc.serverClock,null);await svc.call('config');assert.ok(Math.abs(svc.serverClock.offset-600000)<2000,String(svc.serverClock.offset));
 const old=createCheckoutService({session:mem(),local:mem(),fetcher:async()=>({ok:true,json:async()=>({data:{enabled:true}})})});await old.call('config');assert.equal(old.serverClock,null,'old gateway: no server time');
});
