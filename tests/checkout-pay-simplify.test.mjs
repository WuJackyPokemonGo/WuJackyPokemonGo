import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
import {TAIWAN_METHODS,REPORT_NEEDS,LINEPAY_PROOF_HINT} from '../checkout-service.mjs';
const src=f=>readFileSync(new URL('../'+f,import.meta.url),'utf8');
// Jacky 12/07 上市前：結帳頁精簡。
test('LINE Pay 不再顯示「朋友代收」',()=>{const lp=TAIWAN_METHODS.find(m=>m[0]==='linepay');assert.deepEqual(lp.slice(1),['LINE Pay','LINE Pay']);assert.doesNotMatch(src('checkout-service.mjs'),/由朋友代收/)});
test('只有轉帳／匯款要帳號末五碼；每種方式有自己的截圖說明',()=>{
 assert.equal(REPORT_NEEDS.bank.lastFive,true);for(const m of ['cardless','cardless2','linepay'])assert.equal(REPORT_NEEDS[m].lastFive,false,m);
 assert.match(REPORT_NEEDS.linepay.proof[0],/轉帳聊天室截圖.*個人檔案主頁截圖/);assert.match(REPORT_NEEDS.cardless.proof[0],/收據|ATM/);
 assert.match(LINEPAY_PROOF_HINT[0],/^添加完直接轉帳，並請於付款截圖內上傳「轉帳聊天室截圖、您的 LINE 個人檔案主頁截圖（核對用）」/);
 const js=src('checkout.mjs');assert.match(js,/\$\('lastFiveField'\)\.hidden=!need\.lastFive/);
 for(const h of ['checkout.html','checkout-review.html'])assert.match(src(h),/id="proofHint"/,h)});
test('LINE Pay 順序：LINE ID → 應付金額 → 名稱 → 截圖提醒；LINE ID 只複製 ID 本身',()=>{
 assert.match(src('checkout.mjs'),/box\.append\(copyRow\('LINE ID',p\.linepay_id\|\|''\),amountRow\(\),n\('p',tr\(\.\.\.linepayNotice\(p\)\)\),n\('p',tr\(\.\.\.LINEPAY_PROOF_HINT\),'instructions'\)\)/)});
test('付款回報前不顯示「我的訂單／繼續逛商品」；8591 與海外單不用回報所以照常顯示',()=>{
 assert.match(src('checkout.mjs'),/mustReport=justDone==='placed'&&!\(current\?\.payment_method==='p8591'\|\|isOverseas\(current\?\.payment_method\)\);if\(links\)links\.hidden=mustReport/)});
test('付款期限改成每秒倒數，摘要不再列成立時間',()=>{const js=src('checkout.mjs');
 assert.match(js,/setInterval\(renderTimer,1000\)/);assert.doesNotMatch(js,/'成立時間：'/);
 for(const h of ['checkout.html','checkout-review.html'])assert.match(src(h),/id="holdTimer"/,h)});
