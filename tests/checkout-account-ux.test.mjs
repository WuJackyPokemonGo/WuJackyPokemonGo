import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=f=>readFileSync(new URL('../'+f,import.meta.url),'utf8');
test('結帳頁：先翻譯、購物車顯示載入中；未登入看得到付款方式與條款但不能填資料下單（V4：聯絡卡保留位置、載入列同高）',()=>{
 const js=read('checkout.mjs');
 assert.match(js,/async function boot\(\)\{\$\('contactCard'\)\.classList\.add\('booting'\);\$\('contactCard'\)\.setAttribute\('aria-busy','true'\);earlyLayout\(\);translate\(\);try\{/);
 assert.match(js,/if\(booting\|\|loadFailed\)\{const rows=Math\.max\(1,Math\.min\(cart\.length,6\)\);/);
 assert.match(js,/tr\('正在載入購物車…','Loading your cart…'\)/);
 assert.match(js,/const PRIVATE_FIELDS=\['line_name','line_id','email','fb_name','note','accepted_terms','p8591_member'\];/);
 assert.match(js,/\$\('signInNotice'\)\.hidden=false;guestView\(true\);\$\('lookupCard'\)\.hidden=true/);
 assert.doesNotMatch(js,/allow_guest_checkout\|\|true/,'不開放訪客結帳');
 const css=read('checkout.css');
 for(const sel of ['.guest-view #buyerFields>.two','.guest-view .terms-accept','.guest-view #captcha','.guest-view #submit'])assert.ok(css.includes(sel),sel);
 for(const f of ['checkout.html','checkout-review.html'])assert.match(read(f),/<p id="guestPrompt" class="guest-prompt" hidden>/,f);
});
test('讀不到資料時說「載入失敗」，只有店家關閉才說「暫停」',async()=>{
 const {CHECKOUT_ERRORS}=await import('../checkout-service.mjs');
 assert.match(CHECKOUT_ERRORS.load_failed[0],/載入失敗.*重新整理/);
 // V4.2：載入失敗不再收起版面，錯誤寫在原本的狀態卡（訪客）或訊息列（會員）；只有店家關閉才走 closeCheckout('closed')
 assert.match(read('checkout.mjs'),/if\(config&&config\.enabled===false\)\{[^}]*\}translate\(\);closeCheckout\('closed'\)\}/);
 assert.match(read('checkout.mjs'),/else\{loadFailed=true;\$\('contactCard'\)\.hidden=true;if\(earlyGuest\)\{noticeMode\('failed'\);[^}]*\}translate\(\);if\(!earlyGuest\)tell\(\.\.\.\(new URLSearchParams\(location\.search\)\.get\('order'\)\?ORDER_UNREAD:CHECKOUT_ERRORS\.load_failed\)\)\}/);
});
test('LINE Pay 防詐提醒：只依本頁 LINE ID 付款',async()=>{
 const {LINEPAY_TEXT}=await import('../checkout-service.mjs');
 assert.match(LINEPAY_TEXT.fraud[0],/防詐騙.*只加本頁顯示的 LINE ID/);assert.match(LINEPAY_TEXT.fraud[1],/Avoid scams/);
});
test('會員頁：?tab=signup 不等網路就切換；有登入時先顯示載入中；有回商品目錄入口',()=>{
 const js=read('account.mjs');
 const i=js.indexOf("if(new URLSearchParams(location.search).get('tab')==='signup')tab(true);\nasync function boot()");
 assert.ok(i>0,'在 boot 之前就切換');
 assert.match(js,/if\(s&&!loaded\)\{dl\.append\(n\('p',tr\('正在載入會員資料…'/);
 assert.match(read('account.html'),/<p class="back-link"><a href="shop\.html" data-zh="← 回商品目錄"/);
});
