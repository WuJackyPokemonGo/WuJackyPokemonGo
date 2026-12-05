import test from 'node:test';import assert from 'node:assert/strict';
import {orderSteps} from '../checkout-service.mjs';
const st=o=>orderSteps(o).steps.map(s=>s.state[0]).join('');
const base={payment_method:'bank',status:'pending_review',received:0,total:350};
test('bank order moves placed → reported → confirmed → delivered',()=>{
 assert.equal(st(base),'dctt');
 assert.equal(st({...base,payment_reported:true}),'ddct');
 assert.equal(st({...base,payment_reported:true,received:350,status:'arrived_for_check'}),'dddc');
 assert.equal(st({...base,received:350,status:'completed'}),'dddd');
 assert.equal(orderSteps(base).steps[1].zh,'已回報付款');
});
test('8591 uses listing steps; cancelled or expired orders stop with no current step',()=>{
 const o={...base,payment_method:'p8591',p8591:{}};
 assert.equal(st(o),'dctt');assert.equal(st({...o,p8591:{store_until:'2026-12-06T00:00:00Z'}}),'ddct');assert.equal(orderSteps(o).steps[1].zh,'已開賣場');
 const c=orderSteps({...base,status:'cancelled'});assert.equal(c.stopped,true);assert.equal(c.steps.map(s=>s.state[0]).join(''),'dttt');
 assert.equal(orderSteps({...base,auto_cancelled:true}).stopped,true);assert.equal(orderSteps(null),null);
});
