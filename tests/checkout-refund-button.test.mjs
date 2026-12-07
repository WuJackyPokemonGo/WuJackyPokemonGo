import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
import {refundable,REFUND_LABEL,refundLabel} from '../checkout-admin-ui.mjs';
// Jacky 12/07：自助單確認收款後找不到退款。退款要先改成「退款處理中」，付款後要保留這顆按鈕。
test('付款後的自助單保留退款按鈕，付款前不顯示',()=>{
 for(const s of ['arrived_for_check','completed','refund_pending','paid_awaiting_purchase'])assert.equal(refundable({status:s}),true,s);
 for(const s of ['pending_review','awaiting_payment','cancelled','refunded'])assert.equal(refundable({status:s}),false,s);
 assert.equal(refundable(null),false);assert.match(REFUND_LABEL,/退款/);
 const src=readFileSync(new URL('../checkout-admin-ui.mjs',import.meta.url),'utf8');
 assert.match(src,/b\.textContent==='變更處理狀態'&&!refundable\(order\)\)b\.remove\(\);else if\(b\.textContent==='變更處理狀態'\)b\.textContent=refundLabel\(order\)/);
 assert.equal(refundLabel({status:'refund_pending'}),'標記為已退款');assert.equal(refundLabel({status:'arrived_for_check'}),REFUND_LABEL);
});
// 退款中／已退款不再顯示「目前尚待收款」（會把退掉的錢誤算成要再收）。
test('退款狀態不顯示尚待收款',()=>{const src=readFileSync(new URL('../finance-ui.mjs',import.meta.url),'utf8');assert.match(src,/\['refund_pending','refunded','cancelled'\]\.includes\(o\.status\)\?'':`目前尚待收款/)});
