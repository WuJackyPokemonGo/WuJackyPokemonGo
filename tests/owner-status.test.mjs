import test from 'node:test';import assert from 'node:assert/strict';import {ownerStatus} from '../checkout-service.mjs';
test('owner status labels and next step for self-checkout orders',()=>{
 const o=(x)=>ownerStatus({status:'pending_review',received:0,total:150,payment_method:'bank',...x});
 assert.deepEqual(o({}),{label:'待付款',tone:'yellow',next:'pay'});
 assert.deepEqual(o({payment_reported:true}),{label:'付款待確認',tone:'orange',next:'pay'});
 assert.equal(o({payment_method:'p8591',p8591:{}}).label,'待開 8591 台灣區賣場');
 assert.equal(o({payment_method:'p8591',p8591:{region:'hk'}}).label,'待開 8591 香港區賣場');
 assert.equal(o({payment_method:'p8591',p8591:{store_until:'x'}}).label,'已開 8591 台灣區賣場・待付款');
 assert.deepEqual(o({status:'arrived_for_check',received:150}),{label:'已付款・待交付',tone:'blue',next:'deliver'});
 assert.deepEqual(o({status:'completed',received:150}),{label:'已完成',tone:'green',next:null});
 assert.equal(o({status:'cancelled'}).next,null);assert.equal(o({auto_cancelled:true}).label,'逾時取消');
 assert.equal(o({status:'refund_pending',received:150}).tone,'red');
 assert.equal(o({status:'paid_awaiting_purchase',received:150}).next,'pay','legacy paid orders can still be moved to delivery');
 assert.equal(o({status:'awaiting_payment',received:80}).next,null,'partial payments go through the advanced tools');
});
