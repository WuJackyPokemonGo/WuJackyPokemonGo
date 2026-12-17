import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {payPhase,orderAsShown,orderSteps,CLOCK_METHODS} from '../checkout-service.mjs';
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
test('B-PAY-CLOCK: checkout redraws on phase change, re-reads the order once, and checks again when the tab returns',()=>{
 const js=readFileSync(new URL('../checkout.mjs',import.meta.url),'utf8');
 assert.match(js,/function watchPhase\(\)\{if\(!current\)return;const phase=payPhase\(current\);if\(phase===shownPhase\)return;renderOrder\(current\);/);
 assert.match(js,/if\(preview\|\|Date\.now\(\)-phaseRefresh<30000\)return;/);
 assert.match(js,/current=o;shownPhase=payPhase\(o\);o=orderAsShown\(o\);/);
 assert.match(js,/function renderTimer\(\)\{const t=\$\('holdTimer'\);if\(!t\)return;watchPhase\(\);/);
 assert.match(js,/visibilitychange/);
 assert.match(js,/期限內未收到付款回報，已自動取消・已付款請聯絡官方 LINE/);
});
