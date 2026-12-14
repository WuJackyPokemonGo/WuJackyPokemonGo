import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=f=>readFileSync(new URL('../'+f,import.meta.url),'utf8');
test('首頁主按鈕是線上下單，LINE 改成實心白底的「有問題？LINE 詢問」，並列出三步驟（Jacky 12/08）',()=>{
 const html=read('index.html');
 assert.match(html,/<a class="hero-btn primary" href="shop\.html">🛒 立即線上下單 →<\/a>/);
 assert.match(html,/data-contact-label="有問題？LINE 詢問 ↗"/);
 assert.match(html,/<li>① 選商品<\/li><li>② 加入購物車<\/li><li>③ 線上付款<\/li>/);
 assert.match(read('site-refresh.css'),/\.hero-ctas-order \.hero-btn\.line\{background:#fff;/);
});
test('商品目錄：自助結帳開放才顯示綠色提示；說明不再叫客人用 LINE 確認',()=>{
 const html=read('shop.html');
 assert.match(html,/<div id="selfOrderNotice" class="self-order-notice" hidden>/);
 assert.doesNotMatch(html,/加入購物車後透過 LINE 確認/);
 const src=read('storefront.mjs');
 assert.ok(src.includes('checkoutOpen=catalogOrderMode(checkoutEnabled,catalogReady,snapshotAt)'));
 assert.ok(src.includes("$('selfOrderNotice').hidden=!checkoutOpen"));
 assert.match(src,/const setCheckoutOpen=open=>\{\s*checkoutEnabled=open;\s*syncOrderMode\(\);[^}]*if\(!catalogReady\)return;\s*renderCart\(\)/);
 assert.ok(src.includes('catalogReady=true;syncOrderMode();'));
 assert.match(read('storefront.mjs'),/initCheckoutEntry\(\{onEnabled:\(\)=>setCheckoutOpen\(true\),onDisabled:\(\)=>setCheckoutOpen\(false\)\}\)/);
});
test('立即購買：只給能自助結帳的商品；卡片圖片仍可開商品頁；底部條有「查看購物車」和「前往結帳」',()=>{
 const js=read('storefront.mjs'),html=read('shop.html');
 assert.match(js,/const canBuyNow=p=>checkoutOpen&&itemState\(p,1\)==='ok';/);
 assert.match(js,/if\(canBuyNow\(p\)\)\{add\.textContent=tr\('🛒 加入','🛒 Add'\);actions\.classList\.add\('card-actions-duo'\);detail\.className='card-detail-link';detail\.textContent=t\('查看商品詳情 ›'\);actions\.append\(buyNowButton\(p\),add,detail\)\}else actions\.append\(detail,add\);/);
 assert.match(js,/if\(cartReady\)\{location\.href='checkout\.html';return\}/);
 assert.match(html,/<button id="openCart" class="btn alt">查看購物車<\/button><button id="barCheckout" class="btn cartbar-checkout" hidden>前往結帳 →<\/button>/);
 assert.match(html,/<button id="buyNow" class="btn full buy-now" type="button" hidden>立即購買<\/button>/);
});
test('新文字都有英文與其他 7 種語言',async()=>{
 const {setLocale,t}=await import('../storefront-locale.mjs');
 for(const zh of ['🛒 立即線上下單 →','有問題？LINE 詢問 ↗','立即購買','前往結帳 →','✅ 可直接線上下單','① 選商品','③ 線上付款']){
  for(const lang of ['en','ja','ko','vi','th','id','es','pt']){setLocale(lang);const out=t(zh);assert.ok(out&&out!==zh,lang+' '+zh);assert.doesNotMatch(out,/[一-鿿]/.test(zh)&&!['ja'].includes(lang)?/[一-鿿]{2}/:/$^/)}
 }
 setLocale('zh');
});

test('checkout requires a ready and verified catalog, even with a remembered or late enabled config',async()=>{
 const {catalogOrderMode}=await import('../catalog-order-mode.mjs');
 for(const enabled of [true,false])for(const ready of [true,false]){
  assert.equal(catalogOrderMode(enabled,ready,'2026-12-14T00:00:00Z'),false);
  assert.equal(catalogOrderMode(enabled,ready,undefined),false);
  assert.equal(catalogOrderMode(enabled,ready,null),enabled&&ready);
 }
});
