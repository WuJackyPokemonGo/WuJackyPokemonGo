import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
import {TAIWAN_METHODS,REPORT_NEEDS,LINEPAY_TEXT,BANK_TEXT} from '../checkout-service.mjs';
const src=f=>readFileSync(new URL('../'+f,import.meta.url),'utf8');
// Jacky 12/07 上市前：結帳頁精簡。
test('LINE Pay 不再顯示「朋友代收」',()=>{const lp=TAIWAN_METHODS.find(m=>m[0]==='linepay');assert.deepEqual(lp.slice(1),['LINE Pay','LINE Pay']);assert.doesNotMatch(src('checkout-service.mjs'),/由朋友代收/)});
test('只有轉帳／匯款要帳號末五碼；每種方式有自己的截圖說明',()=>{
 assert.equal(REPORT_NEEDS.bank.lastFive,true);for(const m of ['cardless','cardless2','linepay'])assert.equal(REPORT_NEEDS[m].lastFive,false,m);
 assert.match(REPORT_NEEDS.linepay.proof[0],/轉帳聊天室截圖.*個人檔案主頁截圖/);assert.match(REPORT_NEEDS.cardless.proof[0],/收據|ATM/);
 const js=src('checkout.mjs');assert.match(js,/\$\('lastFiveField'\)\.hidden=!need\.lastFive/);
 for(const h of ['checkout.html','checkout-review.html'])assert.match(src(h),/id="proofHint"/,h)});
test('LINE Pay：① 加好友（LINE ID 只複製 ID）② 轉帳 ③ 上傳 2 張截圖，最後提醒不做客服',()=>{
 assert.deepEqual(LINEPAY_TEXT.shots.map(s=>s[0]),['轉帳聊天室截圖','您的 LINE 個人檔案主頁截圖（核對用）']);assert.match(LINEPAY_TEXT.warn[0],/只負責收款.*不回覆訊息.*官方 LINE/);
 assert.match(src('checkout.mjs'),/step\('1',T\.add,copyRow\('LINE ID',p\.linepay_id\|\|''\),n\('p',tr\(\.\.\.linepayNotice\(p\)\),'lp-sub'\)\),step\('2',T\.pay,amountRow\(\)\),step\('3',T\.proof,list\(T\.shots\)\),n\('p',tr\(\.\.\.T\.fraud\),'lp-fraud'\),n\('p',tr\(\.\.\.T\.warn\),'lp-warn'\)/)});
test('付款回報前不顯示「我的訂單／繼續逛商品」；8591 與海外單不用回報所以照常顯示（V3：依畫面狀態，只有可付款／可回報時隱藏）',()=>{
 assert.match(src('checkout.mjs'),/mustReport=justDone==='placed'&&\(mode==='pay'\|\|mode==='report_only'\);if\(links\)links\.hidden=mustReport/)});
test('付款期限改成每秒倒數，摘要不再列成立時間',()=>{const js=src('checkout.mjs');
 assert.match(js,/setInterval\(renderTimer,1000\)/);assert.doesNotMatch(js,/'成立時間：'/);
 for(const h of ['checkout.html','checkout-review.html'])assert.match(src(h),/id="holdTimer"/,h)});
test('轉帳／無卡存款也用 ①②③：第一步就寫銀行名稱與代碼',()=>{
 assert.deepEqual(BANK_TEXT.bank.where('國泰世華'),['轉帳到國泰世華帳戶','Transfer to this Cathay United (國泰世華) account']);
 assert.equal(BANK_TEXT.cardless.where('中國信託')[0],'帶現金到中國信託的 ATM 存款');
 assert.match(src('checkout.mjs'),/copyRow\(tr\('銀行','Bank'\),\(locale==='zh'\?bank:bankEnglish\(bank\)\)\+\(code\?tr\(`（代碼 \$\{code\}）`/);
 assert.doesNotMatch(src('checkout.css'),/\.linepay /)});
