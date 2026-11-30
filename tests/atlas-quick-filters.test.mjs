import test from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';
const read=f=>readFile(new URL('../'+f,import.meta.url),'utf8');

test('on-sale filter sits right under the atlas search box, not inside More filters',async()=>{
 for(const page of ['backgrounds.html','map.html']){
  const html=await read(page);
  assert.match(html,/id="bgSearch"[^>]*><\/label><label class="stockcheck hero-stock" for="stockOnly">/,page);
  const advanced=html.match(/<details class="advanced-filters">[\s\S]*?<\/details>/)[0];
  assert.doesNotMatch(advanced,/stockOnly/,page);
 }
});

test('event feed controls stay at least 44px tall on phones',async()=>{
 const css=await read('site-refresh.css');
 assert.match(css,/@media\(max-width:700px\)\{\.ev-feed-toggle,\.ev-tab,\.ev-history>summary\{min-height:44px\}\}/);
});

test('result count shows background cards with a grouped-variant note, and pending cards name what is missing',async()=>{
 const js=await read('backgrounds.mjs');
 assert.match(js,/tr\('\{cards\} 張背景卡'/);
 assert.match(js,/cards\.length<list\.length\)\$\('resultCount'\)\.append\(node\('small',tr\('部分款式合併顯示'/);
 assert.match(js,/r\.method_status==='unconfirmed'\)bottom\.append\(node\('span',tr\('取得條件待核對'/);
 assert.doesNotMatch(js,/張主卡/);
});

test('map page keeps its own title and every atlas/map label has all seven extra languages',async()=>{
 const js=await read('backgrounds.mjs');
 assert.match(js,/classList\.contains\('map-page'\)\?tr\('背景世界地圖','Background world map'\)/);
 const {translatedLabel}=await import('../storefront-translations.mjs');
 for(const page of ['map.html','backgrounds.html']){
  const html=await read(page);
  for(const [,key] of html.matchAll(/data-zh="([^"]+)"/g))
   for(const loc of ['ja','ko','vi','th','id','es','pt'])assert.ok(translatedLabel(key,loc),`${page} ${key} ${loc}`);
 }
});

test('card and button counts translate with the number filled in',async()=>{
 const {translatedLabel}=await import('../storefront-translations.mjs');
 for(const key of ['{n} 款寶可夢','全球特殊背景（{n}）','{n} 樣商品在售中','{year} 日期待核對'])
  for(const loc of ['ja','ko','vi','th','id','es','pt']){const v=translatedLabel(key,loc);assert.ok(v,`${key} ${loc}`);assert.match(v,/\{(n|year)\}/,`${key} ${loc}`)}
 const js=await read('backgrounds.mjs');
 assert.doesNotMatch(js,/tr\(`全球特殊背景（\$\{n\}）`/);
});

test('no atlas, map or event feed label is built from a template literal, and every keyed label has seven languages',async()=>{
 const {translatedLabel}=await import('../storefront-translations.mjs');
 for(const f of ['backgrounds.mjs','backgrounds-map.mjs','activity-feed-ui.mjs']){
  const js=await read(f);
  assert.doesNotMatch(js,/\btr\(`/,f);
  for(const [,key] of js.matchAll(/\btrf?\('([^']*\{[a-z]+\}[^']*)'/g))
   for(const loc of ['ja','ko','vi','th','id','es','pt'])assert.ok(translatedLabel(key,loc),`${f} ${key} ${loc}`);
 }
 const {trf,setLocale}=await import('../storefront-locale.mjs');
 setLocale('ja');assert.equal(trf('查看全部活動（{n}）→','See all events ({n}) →',{n:7}),'すべてのイベントを見る（7）→');
 setLocale('en');assert.equal(trf('查看全部活動（{n}）→','See all events ({n}) →',{n:7}),'See all events (7) →');
 setLocale('zh');assert.equal(trf('查看全部活動（{n}）→','See all events ({n}) →',{n:7}),'查看全部活動（7）→');
});
