import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {markEntrance} from '../card-entrance.mjs';
const read=f=>readFileSync(new URL('../'+f,import.meta.url),'utf8');
const grid=()=>{const on=new Set;return{classList:{toggle:(c,v)=>v?on.add(c):on.delete(c)},on}};

test('卡片進場：第一次和換結果時播放，刷新同一批不重播',()=>{
 const g=grid();
 markEntrance(g,['a','b']);assert(g.on.has('cards-in'));
 markEntrance(g,['a','b']);assert(!g.on.has('cards-in'));
 markEntrance(g,['b','a']);assert(g.on.has('cards-in'));
});
test('卡片進場：載入更多商品時，前面的卡片不重播',()=>{
 const g=grid(),ids=[...Array(40).keys()];
 markEntrance(g,ids.slice(0,20));markEntrance(g,ids);assert(!g.on.has('cards-in'));
});
test('商品目錄和圖鑑都用同一個進場判斷',()=>{
 for(const f of ['storefront.mjs','backgrounds.mjs'])assert.match(read(f),/markEntrance\(/);
 assert.match(read('site-theme.css'),/\.cards-in>\.card\{animation:card-in/);
});
test('結帳、購買須知、圖鑑的動畫在減少動態時全部關閉',()=>{
 for(const f of ['checkout.css','guide.css'])assert.match(read(f),/prefers-reduced-motion:reduce\)\{\*,\*::before,\*::after\{animation:none!important;transition:none!important\}\}/);
 const s=read('site-theme.css');const at=s.indexOf('@media(prefers-reduced-motion:no-preference)');assert(at>0&&at<s.indexOf('.cards-in>.card{animation'));
});
test('結帳頁兩個檔案的標題區和付款區順序一致：付款資訊在官方 LINE 前面',()=>{
 for(const f of ['checkout.html','checkout-review.html']){const h=read(f);assert.match(h,/<div class="page-head">/);assert(h.indexOf('id="payInfo"')<h.indexOf('id="lineLink"'),f);assert(h.indexOf('id="reportJump"')<h.indexOf('id="payInfo"'),f)}
});
test('付款資訊：標籤和數值分開標示，文字仍是「標籤：值」',()=>{
 const m=read('checkout.mjs');assert.match(m,/n\('span',label\+'：','copy-label'\),n\('b',value,'copy-value'\)/);
});
test('我的訂單的時間軸用訂單頁同一份步驟，讀屏不重複唸',()=>{
 const m=read('account.mjs');assert.match(m,/const r=orderSteps\(o\)/);assert.match(m,/box\.setAttribute\('aria-hidden','true'\)/);assert.match(m,/n\('span',statusOf\(o\),'order-status'\)/);
});
test('頁面裡的樣式和原始檔一致（改了 css 要重新 build）',async()=>{
 const {INLINE_CSS,pageCss}=await import('../scripts/inline-page-css.mjs');
 for(const [page,file] of Object.entries(INLINE_CSS)){const html=read(page);assert(html.includes(`<style data-from="${file}">${pageCss(file)}</style>`),page);assert(!html.includes(`href="${file}`),page)}
});
test('從連結打開訂單：讀到之前先不顯示購物車，讀完就恢復',()=>{
 for(const f of ['checkout.html','checkout-review.html'])assert.match(read(f),/if\(q\.get\('order'\)\)document\.body\.className='order-open'/);
 assert.match(read('checkout.css'),/\.order-open \.layout:has\(\.booting\)\{visibility:hidden\}/);
});
