// 2027-01-01：客人 WJ-0101-RRV9（LINE Pay）回報截圖送不出去，訂單仍待付款。
// 店主在 iPhone LINE 內建瀏覽器可以成功，所以鎖住裝置相關失敗：錯誤要看得見，並給 LINE 備援。
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {CHECKOUT_ERRORS,REPORT_NEEDS} from '../checkout-service.mjs';
import {checkReport} from '../form-errors.mjs';

const read=f=>readFileSync(new URL('../'+f,import.meta.url),'utf8');

test('LINE Pay 回報不用末五碼，但仍要截圖；沒截圖不能當成已回報',()=>{
 assert.equal(REPORT_NEEDS.linepay.lastFive,false);
 const paid={amount:'300',paid_date:'2027-01-01',paid_hour:'18',paid_minute:'00'};
 const opt={method:'linepay',total:300,createdAt:'2027-01-01T09:00:00Z',proofs:1,now:Date.parse('2027-01-01T10:10:00Z')};
 assert.deepEqual(checkReport(paid,{...opt,proofs:0}).errors.map(e=>e.code),['proof_required']);
 assert.deepEqual(checkReport(paid,opt).errors,[]);
 assert.match(CHECKOUT_ERRORS.proof_required[0],/官方 LINE @WuJacky/);
});

test('截圖失敗訊息寫在選檔欄旁邊，並告訴客人下一步',()=>{
 for(const f of ['checkout.html','checkout-review.html']){
  const html=read(f);
  assert.match(html,/id="proofInput"[^>]*accept="image\/\*"/,f);
  assert.match(html,/id="proofStatus"/,f);
  assert.match(html,/id="lineBrowserHint"/,f);
  assert.match(html,/id="proofFallback"/,f);
  assert.match(html,/也可以直接把截圖傳到官方 LINE @WuJacky/,f);
  assert.ok(html.indexOf('id="proofInput"')<html.indexOf('id="proofStatus"'),f);
 }
 const js=read('checkout.mjs');
 assert.match(js,/proofStatus\(CHECKOUT_ERRORS\[err\?\.code\]/);
 assert.match(js,/Line\\\//);
 assert.match(js,/proof_picker/);
 assert.match(js,/file\.size===0/);
 assert.match(js,/MAX_ORIGINAL=40\*1024\*1024/);
 assert.match(js,/ftyp/);
 assert.match(js,/file\.slice\(0,16\)/);
 for(const code of ['proof_invalid','proof_heic','proof_too_large','proof_empty','proof_picker','proof_required']){
  assert.equal(CHECKOUT_ERRORS[code].length,2,code);
  assert.match(CHECKOUT_ERRORS[code][0],/官方 LINE @WuJacky/,code);
 }
});

test('回報期限與前往回報付款出現在訂單首屏附近',()=>{
 const html=read('checkout.html');
 assert.ok(html.indexOf('id="reportDeadline"')<html.indexOf('id="reportJump"'));
 assert.ok(html.indexOf('id="reportJump"')<html.indexOf('id="lineLink"'));
 assert.match(read('checkout.mjs'),/回報期限：\$\{taipeiShort\(o\.report_until\)\}/);
});
