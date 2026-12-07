import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
import {refundable,REFUND_LABEL} from '../checkout-admin-ui.mjs';
// Jacky 12/07：自助單確認收款後找不到退款。退款要先改成「退款處理中」，付款後要保留這顆按鈕。
test('付款後的自助單保留退款按鈕，付款前不顯示',()=>{
 for(const s of ['arrived_for_check','completed','refund_pending','paid_awaiting_purchase'])assert.equal(refundable({status:s}),true,s);
 for(const s of ['pending_review','awaiting_payment','cancelled','refunded'])assert.equal(refundable({status:s}),false,s);
 assert.equal(refundable(null),false);assert.match(REFUND_LABEL,/退款/);
 const src=readFileSync(new URL('../checkout-admin-ui.mjs',import.meta.url),'utf8');
 assert.match(src,/b\.textContent==='變更處理狀態'&&!refundable\(order\)\)b\.remove\(\);else if\(b\.textContent==='變更處理狀態'\)b\.textContent=REFUND_LABEL/);
});
