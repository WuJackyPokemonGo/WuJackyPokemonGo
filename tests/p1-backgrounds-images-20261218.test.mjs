// 第十階段 P1-1：背景圖鑑資料核對與首頁新品破圖備援。
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=f=>readFileSync(new URL('../'+f,import.meta.url),'utf8');
const data=JSON.parse(read('data/backgrounds.json')),by=id=>data.records.find(r=>r.background_id===id);
const cat=JSON.parse(read('tests/fixtures/catalog-snapshot.json')),products=Array.isArray(cat)?cat:cat.products,sku=s=>products.find(p=>p.sku===s);
test('BG-0240：Kingambit 中文名是「仆斬將軍」（官方繁中），不是「仆刀將軍」',()=>{
 const k=[...by('BG-0240').pokemon,...(by('BG-0240').evolved_pokemon||[])].filter(p=>p.dex===983);
 assert.ok(k.length>0);for(const p of k)assert.equal(p.name_zh,'仆斬將軍');
 assert.doesNotMatch(read('data/backgrounds.json'),/仆刀將軍/);
});
test('BG-0279 曼谷只連泰國曼谷商品，不連 WJ-0009 四色套組；WJ-0009 只連 BG-0191～0194',()=>{
 const wj9=sku('WJ-0009');assert.ok(wj9);
 assert.ok(!by('BG-0279').related_product_ids.includes(wj9.id));
 assert.deepEqual(by('BG-0279').related_product_ids,['8d58e354-cc8c-4e2c-a5dd-3ce744b312df']);
 const linked=data.records.filter(r=>(r.related_product_ids||[]).includes(wj9.id)).map(r=>r.background_id).sort();
 assert.deepEqual(linked,['BG-0191','BG-0192','BG-0193','BG-0194']);
});
test('BG-0288 冠軍色背仍連 32 件',()=>{assert.equal(by('BG-0288').related_product_ids.length,32)});
test('首頁新品：圖片失敗最多換一次備用網址，再失敗換成「商品圖片整理中」，不破圖、不無限重試',()=>{
 const js=read('landing.mjs');
 assert.match(js,/import \{loadCatalogWithFallback,imageURL,imageFallbackURL,newestInStock\}/);
 assert.match(js,/img\.onerror=\(\)=>\{const next=imageFallbackURL\(path\);if\(next&&next!==img\.src&&!img\.dataset\.fallback\)\{img\.dataset\.fallback='1';img\.src=next;return\}img\.onerror=null;img\.replaceWith\(noImage\(\)\)\}/);
 assert.match(js,/card\.append\(url\?img:noImage\(\),name,price\)/);
 assert.match(read('site-refresh.css'),/\.newest-noimage\{/);
});
