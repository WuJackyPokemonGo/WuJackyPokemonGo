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
