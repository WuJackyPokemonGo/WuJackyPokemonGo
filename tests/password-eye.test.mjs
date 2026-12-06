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
