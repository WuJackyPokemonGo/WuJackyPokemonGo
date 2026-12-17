import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {t} from '../storefront-locale.mjs';

const read=f=>readFileSync(new URL('../'+f,import.meta.url),'utf8');
// 頁首會員按鈕的中文是「會員登入」（data-en 已寫 Sign in，但首頁／商品頁的翻譯腳本只查翻譯表）。
// 「會員」是舊導覽用字，英文先前缺漏，一併補上。aria-label 用完整句子，九種語言都要有。
const label={
 zh:'會員登入',en:'Sign in',ja:'ログイン',ko:'로그인',vi:'Đăng nhập',th:'เข้าสู่ระบบ',id:'Masuk',es:'Iniciar sesión',pt:'Entrar'
};
const aria={
 zh:'會員登入／我的訂單',
 en:'Sign in / My orders',
 ja:'ログイン／注文履歴',
 ko:'로그인／내 주문',
 vi:'Đăng nhập / Đơn hàng của tôi',
 th:'เข้าสู่ระบบ / คำสั่งซื้อของฉัน',
 id:'Masuk / Pesanan saya',
 es:'Iniciar sesión / Mis pedidos',
 pt:'Entrar / Meus pedidos'
};
const account={
 zh:'會員',en:'Account',ja:'マイページ',ko:'회원',vi:'Tài khoản',th:'สมาชิก',id:'Akun',es:'Cuenta',pt:'Conta'
};

test('頁首會員連結的文字與 aria-label 在九種語言都有翻譯，英文不再留中文',()=>{
 for(const lang of Object.keys(label)){
  assert.equal(t('會員登入',lang),label[lang],lang+' label');
  assert.equal(t('會員登入／我的訂單',lang),aria[lang],lang+' aria');
  assert.ok(t('會員登入／我的訂單',lang).startsWith(t('會員登入',lang)),lang+' accessible name starts with visible text');
  assert.equal(t('會員',lang),account[lang],lang+' 會員');
  if(lang!=='zh'){
   assert.doesNotMatch(label[lang],/會員/);
   assert.doesNotMatch(aria[lang],/會員|Account$/);
   assert.doesNotMatch(account[lang],/會員/);
  }
 }
 assert.equal(t('會員','en'),'Account');
 assert.equal(t('會員登入／我的訂單','en'),'Sign in / My orders');
});

test('首頁與商品目錄的會員連結用同一組翻譯鍵',()=>{
 for(const page of ['index.html','shop.html']){
  const html=read(page);
  const link=html.match(/<a class="header-cart header-member"[^>]*>[\s\S]*?<\/a>/);
  assert.ok(link,page+' 有頁首會員連結');
  assert.match(link[0],/aria-label="會員登入／我的訂單"/,page);
  assert.doesNotMatch(link[0],/aria-label="[^"]*Account/,page+' 的 aria-label 不再把英文直接接在中文後面');
  assert.match(link[0],/data-zh="會員登入" data-en="Sign in">會員登入</,page);
 }
});
