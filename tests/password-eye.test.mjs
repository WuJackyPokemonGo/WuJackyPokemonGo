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
