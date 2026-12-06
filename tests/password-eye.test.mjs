import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
const src=f=>readFileSync(new URL('../'+f,import.meta.url),'utf8');
test('會員頁密碼欄有 👀：可切換顯示、有中英文說明、送出時藏回去',()=>{
 const eye=src('password-eye.mjs'),acc=src('account.mjs'),css=src('checkout.css');
 assert.match(eye,/input\[type="password"\]/);assert.match(eye,/b\.textContent=shown\?'🙈':'👀'/);
 assert.match(eye,/input\.type=shown\?'text':'password'/);
 assert.match(eye,/addEventListener\('submit',\(\)=>set\(false\),true\)/);
 assert.match(eye,/aria-pressed/);
 assert.match(acc,/addPasswordToggles\(document,shown=>shown\?tr\('隱藏密碼','Hide password'\):tr\('顯示密碼','Show password'\)\)/);
 assert.match(acc,/function translate\(\)\{relabelEyes\(\);/);
 assert.match(css,/\.pw-eye\{/);
});
test('會員頁登入下方有「還沒有會員？免費註冊 →」，註冊下方有「已經有會員？登入 →」，點了切換分頁',()=>{
 const html=src('account.html'),acc=src('account.mjs');
 assert.match(html,/還沒有會員？<\/span><button id="toSignUp" type="button"[^>]*data-en="Sign up free →">免費註冊 →/);
 assert.match(html,/已經有會員？<\/span><button id="toSignIn" type="button"[^>]*>登入 →/);
 assert.match(acc,/\$\('toSignUp'\)\.onclick=\(\)=>jump\(true\);\$\('toSignIn'\)\.onclick=\(\)=>jump\(false\)/);
});

test('signed-in page offers a way back to the shop when the cart is empty',()=>{
 const html=src('account.html'),acc=src('account.mjs');
 assert.match(html,/<a id="goShop" class="button" href="shop\.html" hidden data-zh="去逛商品 →" data-en="Browse products →">/);
 assert.match(acc,/\$\('goCheckout'\)\.hidden=!hasCart;\$\('goShop'\)\.hidden=hasCart;/);
});

test('members check out with their saved details and edit them on the account page',async()=>{
 const html=src('account.html'),acc=src('account.mjs'),co=src('checkout.html'),rv=src('checkout-review.html'),cm=src('checkout.mjs');
 for(const page of [co,rv]){assert.doesNotMatch(page,/update_profile|同時更新會員資料/);assert.match(page,/<p id="profileLockNote" class="small" hidden>.*<a href="account\.html"[^>]*>到會員頁修改 →<\/a>/)}
 assert.match(cm,/f\[k\]\.readOnly=true;f\[k\]\.classList\.add\('locked'\)\}\$\('profileLockNote'\)\.hidden=false;/);
 assert.doesNotMatch(cm,/updateProfile/);
 assert.match(html,/<button id="editProfile" type="button" class="secondary"[^>]*>編輯資料<\/button>/);
 assert.match(html,/<form id="profileForm" novalidate hidden>/);
 assert.doesNotMatch(html.match(/<form id="profileForm"[\s\S]*?<\/form>/)[0],/name="email"/);
 assert.match(acc,/captcha:kind==='change'\|\|kind==='profile'\|\|/);
 assert.match(acc,/members\.updateProfile\(Object\.fromEntries\(new FormData\(f\)\)\)/);
 const {checkFields}=await import('../form-errors.mjs');
 assert.deepEqual(checkFields('profile',{line_name:'',line_id:'x'.repeat(101)}),[{name:'line_name',code:'required'},{name:'line_id',code:'too_long'}]);
 assert.deepEqual(checkFields('profile',{line_name:'阿明',line_id:'',fb_name:''}),[]);
});

test('order confirmation shows contact, notes, payment, total and items before submitting',()=>{
 const co=src('checkout.html'),rv=src('checkout-review.html'),cm=src('checkout.mjs');
 for(const page of [co,rv]){assert.match(page,/<dialog id="emailConfirm" class="order-confirm"[^>]*><h3 id="confirmTitle"[^>]*>請確認訂單<\/h3><div id="confirmBody"/);assert.match(page,/id="emailOk" type="button"[^>]*>確認無誤，送出</);assert.doesNotMatch(page,/emailConfirmValue/)}
 assert.match(cm,/const CONFIRM_OPEN_MAX=5;/);
 assert.match(cm,/det\.open=lines\.length<=CONFIRM_OPEN_MAX/);
 for(const label of ["'聯絡資訊'","'💳 '+tr('付款方式'","'💰 '+tr('總金額'","tr('備註'","'email-row'"])assert.ok(cm.includes(label),label);
 assert.match(cm,/function confirmEmail\(payload\)\{confirmSummary\(payload\);/);
});
