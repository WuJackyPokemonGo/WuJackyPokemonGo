import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=f=>readFileSync(new URL('../'+f,import.meta.url),'utf8');
test('首頁主按鈕是線上下單，LINE 改成實心白底的「有問題？LINE 詢問」，並列出三步驟（Jacky 12/08）',()=>{
 const html=read('index.html');
 assert.match(html,/<a class="hero-btn primary" href="shop\.html">🛒 立即線上下單 →<\/a>/);
 assert.match(html,/data-contact-label="有問題？LINE 詢問 ↗"/);
 assert.match(html,/<li>① 選購商品<\/li><li>② 登入結帳<\/li><li>③ 付款回報<\/li>/);
 assert.match(read('site-refresh.css'),/\.hero-ctas-order \.hero-btn\.line\{background:#fff;/);
});
test('商品目錄：自助結帳開放才顯示綠色提示；說明不再叫客人用 LINE 確認',()=>{
 const html=read('shop.html');
 assert.match(html,/<div id="selfOrderNotice" class="self-order-notice" hidden>/);
 assert.doesNotMatch(html,/加入購物車後透過 LINE 確認/);
 const src=read('storefront.mjs');
 assert.ok(src.includes('checkoutOpen=catalogOrderMode(checkoutEnabled,catalogReady,snapshotAt)'));
 assert.ok(src.includes("$('selfOrderNotice').hidden=!checkoutOpen"));
 assert.match(src,/const setCheckoutOpen=open=>\{\s*checkoutEnabled=open;\s*syncOrderMode\(\);[^}]*if\(!catalogReady\)return;\s*refreshCart\(\)/);
 assert.ok(src.includes('catalogReady=true;syncOrderMode();'));
 assert.match(read('storefront.mjs'),/initCheckoutEntry\(\{onConfig:c=>\{entryOkAt=Date\.now\(\);if\(JSON\.stringify\(c\)===JSON\.stringify\(checkoutConfig\)\)return;maxUnits=maxUnitsFrom\(c\);checkoutConfig=c;paintSiteDiscount\(\);paintDetailInfo\(\);limitKnown=orderRules\(c\)\.maxUnits!==null;if\(catalogReady\)refreshCart\(\)\},onEnabled:\(\)=>setCheckoutOpen\(true\),onDisabled:\(\)=>setCheckoutOpen\(false\),onState:s=>\{checkoutState=s;paintOrderState\(\);retry\.next\(\)\},onBehind:v=>\{entryBehind=v;entryRetry\.next\(\);paintOrderState\(\)\}\}\)/);
});
test('立即購買：只給能自助結帳的商品；卡片圖片仍可開商品頁；底部條有「查看購物車」和「前往結帳」',()=>{
 const js=read('storefront.mjs'),html=read('shop.html');
 assert.match(js,/const canBuyNow=p=>checkoutOpen&&itemState\(p,1\)==='ok';/);
 assert.match(js,/if\(canBuyNow\(p\)\)\{add\.textContent=t\('加入購物車'\);actions\.classList\.add\('card-actions-duo'\);detail\.className='card-detail-link';detail\.textContent=t\('查看商品詳情 ›'\);actions\.append\(buyNowButton\(p\),add,detail\)\}else actions\.append\(detail,add\);/);
 // B-CART 12/17：立即購買改成只結這一件（checkout.html?buy=now），細節在 tests/buy-now.test.mjs。
 assert.match(js,/if\(!storageBlocked\('sessionStorage'\)&&saveBuyNow\(sessionStorage,p,amount\)\)\{location\.href=BUY_NOW_URL;return\}/);
 assert.match(html,/<button id="openCart" class="btn alt">查看購物車<\/button><button id="barCheckout" class="btn cartbar-checkout" hidden>前往結帳 →<\/button>/);
 assert.match(html,/<div class="detail-buy-row"><button id="addCart" class="btn">加入購物車<\/button><button id="buyNow" class="btn buy-now" type="button" hidden>立即購買<\/button><\/div>/);
});
test('新文字都有英文與其他 7 種語言',async()=>{
 const {setLocale,t}=await import('../storefront-locale.mjs');
 for(const zh of ['🛒 立即線上下單 →','有問題？LINE 詢問 ↗','立即購買','前往結帳 →','✅ 支援 24 小時自助結帳','① 選購商品','② 登入結帳','③ 付款回報','24 小時自助結帳，付款後由專人核對交付','登入會員後即可結帳，付款後請回報付款資訊。','挑選商品，加入購物車或立即購買。']){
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
test('首頁與商品目錄的下單說明照實寫：要登入、付款後回報（12/14）',()=>{
 const home=read('index.html'),shop=read('shop.html');
 assert.match(home,/<li>① 選購商品<\/li><li>② 登入結帳<\/li><li>③ 付款回報<\/li>/);
 assert.match(home,/24 小時自助結帳，付款後由專人核對交付/);
 assert.doesNotMatch(home+shop,/線上付款|不用等回覆/);
 assert.match(shop,/<strong>✅ 支援 24 小時自助結帳<\/strong><span>登入會員後即可結帳，付款後請回報付款資訊。<\/span>/);
 assert.match(shop,/<p class="browse-note">挑選商品，加入購物車或立即購買。<a class="browse-guide" href="guide\.html">購買須知 ›<\/a><\/p>/);
});
test('商品詳情：價格庫存下方一行交付說明＋購買須知連到 guide.html，不寫交付時間（12/14）',async()=>{
 const shop=read('shop.html'),js=read('storefront.mjs');
 assert.match(shop,/<span id="detailStock" class="stock-badge"><\/span><p id="detailDelivery" class="detail-delivery"><span id="detailDeliveryText">📦 Mini PTC｜透過 LINE 交付｜<\/span><a id="openBuyGuide" class="guide-link" href="guide\.html#mini-ptc">購買須知 ↗<\/a><\/p>/);
 assert.ok(shop.indexOf('id="detailDelivery"')<shop.indexOf('id="minus"'),'在數量選擇器上方');
 assert.doesNotMatch(shop.slice(shop.indexOf('id="detailDelivery"'),shop.indexOf('id="detailDescription"')),/小時/);
 // Jacky 12/14 第三輪定案：所有商品同一行，不從商品說明自由文字判斷交換資格；交換依條款第 15、16 條。
 assert.match(js,/\$\('detailDeliveryText'\)\.textContent=t\('📦 Mini PTC｜透過 LINE 交付｜'\)/);
 assert.doesNotMatch(js,/單隻交換|DELIVERY_TRADE|deliveryText/);
 assert.doesNotMatch(read('storefront-locale.mjs')+read('storefront-translations.mjs'),/單隻交換/);
 assert.doesNotMatch(read('purchase-info.mjs'),/小時|hours/,'購買按鈕下方的說明也不寫交付時間');
 assert.match(js,/\$\('openBuyGuide'\)\.href=guideHref\('#mini-ptc'\)/);
 const {setLocale,t}=await import('../storefront-locale.mjs');
 for(const zh of ['📦 Mini PTC｜透過 LINE 交付｜','購買須知 ↗','📖 購買須知 ›','購買須知 ›']){
  for(const lang of ['en','ja','ko','vi','th','id','es','pt']){setLocale(lang);const out=t(zh);assert.ok(out&&out!==zh,lang+' '+zh)}
 }
 setLocale('zh');
});
test('detail guide link keeps「購買須知 ↗」on one line at 320px',()=>{assert.match(read('storefront.css'),/\.guide-link\{[^}]*white-space:nowrap/)});
