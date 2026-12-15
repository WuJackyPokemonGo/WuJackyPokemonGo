import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync}from'node:fs';
const read=f=>readFileSync(new URL('../'+f,import.meta.url),'utf8');
test('atlas pages share the home header contacts: language, official LINE and service email; no member link (Jacky 12/07)',()=>{
 for(const f of ['backgrounds.html','map.html']){const h=read(f).match(/<header>[\s\S]*?<\/header>/)[0];
  assert.match(h,/<div class="nav header-actions"><label class="language-control">/,f);
  assert.match(h,/<a class="line-link" data-contact-line data-contact-label="官方 LINE ↗"/,f);
  assert.match(h,/<a class="header-email email-link" href="mailto:service@wujacky\.com">service@WuJacky\.com<\/a>/,f);
  assert.doesNotMatch(h,/account\.html|header-member/,f);
  assert.doesNotMatch(h,/href="index\.html" data-zh="商品目錄"/,f,'舊的錯誤連結（商品目錄指向首頁）已移除');
 }
 assert.match(read('backgrounds.mjs'),/initContactLinks/);
});
test('phone headers keep the language picker wide enough for all nine languages',()=>{
 const css=read('site-refresh.css');
 assert.match(css,/body\.shop-page \.header-actions \.language-control\{flex:1 1 100%\}/);
 assert.match(css,/@media\(max-width:360px\)\{\n body\.atlas-page \.nav \.language-control\{flex-basis:100%\}/);
});
test('mobile catalog shows price once before media and guides readers to trade terms',()=>{
 const shop=read('shop.html');
 assert.equal(shop.match(/id="detailPrice"/g)?.length,1);
 assert.match(shop,/id="detailName"[\s\S]*id="detailPrice"[\s\S]*id="detailMedia"/);
 assert.match(shop,/placeholder="搜尋" aria-label="搜尋商品"/);
 assert.match(read('guide.html'),/id="mini-ptc"[\s\S]*href="#delivery"[\s\S]*id="delivery"/);
 for(const file of ['storefront.mjs','backgrounds.mjs'])assert.doesNotMatch(read(file),/initLanguageHint/);
});
test('atlas and map search hints stay short enough for 320px phones in nine languages',()=>{
 for(const file of ['backgrounds.html','map.html']){
  const page=read(file);
  assert.match(page,/placeholder="搜尋寶可夢、活動或地點…" data-zh-placeholder="搜尋寶可夢、活動或地點…" data-en-placeholder="Search Pokémon or events…"/);
  assert.doesNotMatch(page,/圖鑑編號…/);
 }
 assert.match(read('backgrounds-translations.mjs'),/'搜尋寶可夢、活動或地點…':\['ポケモン・イベント検索…'/);
});
test('shop phone header gives the service email the rest of row two so it is not split mid-word',()=>{
 assert.match(read('site-refresh.css'),/body\.shop-page \.header-actions\{grid-template-columns:fit-content\(108px\) minmax\(0,1fr\) 44px 44px\}/);
});
