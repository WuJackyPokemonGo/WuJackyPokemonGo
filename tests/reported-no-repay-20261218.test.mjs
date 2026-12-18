import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {reportedAwaitingCheck,REPORTED_WAIT_TEXT,orderAsShown} from '../checkout-service.mjs';
// Dot 第十階段 B 組 P0（12/18）：銀行／LINE Pay 已回報、待人工核對時，付款區仍顯示應付金額和複製收款資料，6/6 重現。
const T=Date.parse('2026-12-18T04:00:00Z'),min=60000,iso=ms=>new Date(ms).toISOString();
const order=(extra={})=>({id:'o',code:'WJ-TEST',status:'awaiting_payment',payment_method:'bank',total:100,received:0,payment_reported:true,created_at:iso(T),hold_until:iso(T+60*min),report_until:iso(T+120*min),payment:{bank_account:'000',linepay_id:'x'},...extra});

test('Dot P0: bank and LINE Pay reported orders at 10, 75 and 125 minutes all count as reported-awaiting-check',()=>{
 let n=0;
 for(const m of ['bank','linepay'])for(const at of [10,75,125]){
  const shown=orderAsShown(order({payment_method:m}),T+at*min);
  assert.equal(reportedAwaitingCheck(shown),true,`${m} @${at}min`);n++;
 }
 assert.equal(n,6);
 for(const m of ['cardless','cardless2'])assert.equal(reportedAwaitingCheck(order({payment_method:m})),true,m);
});
test('Dot P0: unreported, fully paid, cancelled, 8591 and overseas orders keep their own payment text',()=>{
 for(const o of [order({payment_reported:false}),order({received:100}),order({status:'cancelled'}),order({status:'completed'}),order({auto_cancelled:true}),order({payment_method:'p8591'}),order({payment_method:'paypal'}),null])
  assert.equal(reportedAwaitingCheck(o),false,JSON.stringify(o&&{m:o.payment_method,s:o.status,r:o.payment_reported,rc:o.received,a:o.auto_cancelled}));
});
test('Dot P0: the reported check runs first in renderPayInfo, before the deadline text and before any amount or copy row',()=>{
 const src=readFileSync(new URL('../checkout.mjs',import.meta.url),'utf8');
 const body=src.slice(src.indexOf('function renderPayInfo('));
 const reported=body.indexOf('reportedAwaitingCheck(o)'),closed=body.indexOf('if(o.pay_closed)'),amount=body.indexOf("copyRow(tr('應付金額'");
 assert.ok(reported>0&&reported<closed&&closed<amount,'reported branch must come before pay_closed and the amount row');
 assert.match(body.slice(reported,closed),/REPORTED_WAIT_TEXT\),'pay-closed pay-reported'\)\);return\}/);
 assert.match(REPORTED_WAIT_TEXT[0],/請勿再次付款/);assert.match(REPORTED_WAIT_TEXT[1],/do not pay again/);
 assert.doesNotMatch(REPORTED_WAIT_TEXT.join(' '),/24|hour|小時/,'no unconfirmed time promise');
});
