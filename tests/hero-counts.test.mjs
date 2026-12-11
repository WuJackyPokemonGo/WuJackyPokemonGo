import test from 'node:test';import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {heroCountText,productCountLabel} from '../hero-counts.mjs';
import {stampHeroCounts} from '../scripts/stamp-hero-counts.mjs';
const read=f=>readFileSync(new URL('../'+f,import.meta.url),'utf8');
test('首頁數字一開頁就是最新的（Jacky 12/11）：index.html 寫的跟備份與背景資料一致',()=>{
 const products=JSON.parse(read('data/catalog-snapshot.json')).products.length,backgrounds=JSON.parse(read('data/activity-feed.json')).background_count;
 const html=read('index.html');
 assert.ok(html.includes(`<p id="heroCounts" class="hero-badge" data-products="${products}" data-backgrounds="${backgrounds}">${heroCountText({products,backgrounds})}</p>`),'run node scripts/stamp-hero-counts.mjs');
 assert.equal(stampHeroCounts(html,{products,backgrounds}),html);
});
test('數字格式與原本相同：商品往下取到 50，背景照實',()=>{
 assert.equal(productCountLabel(355),'350+');assert.equal(productCountLabel(50),'50+');assert.equal(productCountLabel(49),'49');
 assert.equal(heroCountText({products:355,backgrounds:283}),'⭐ 350+ 件商品 · 283 筆背景紀錄');
 assert.equal(heroCountText({products:null,backgrounds:283}),'⭐ 283 筆背景紀錄');assert.equal(heroCountText({}),'');
 const before='<p id="heroCounts" class="hero-badge">⭐ 200+ 件商品 · 285 筆背景紀錄</p>';
 assert.equal(stampHeroCounts(before,{products:355,backgrounds:283}),'<p id="heroCounts" class="hero-badge" data-products="355" data-backgrounds="283">⭐ 350+ 件商品 · 283 筆背景紀錄</p>');
 assert.throws(()=>stampHeroCounts('<p>no badge</p>',{products:1,backgrounds:1}));
});
test('首頁程式先用寫在頁面上的數字，之後只在有變時才改；排程與建置都會更新首頁數字',()=>{
 const js=read('landing.mjs');
 assert.match(js,/const counts=\{products:stamped\('products'\),live:null,backgrounds:stamped\('backgrounds'\)\};/);
 assert.match(js,/if\(countersReady&&text&&host\.textContent!==text\)host\.textContent=text;/);
 assert.match(JSON.parse(read('package.json')).scripts.build,/node scripts\/stamp-hero-counts\.mjs/);
 const wf=read('.github/workflows/catalog-snapshot.yml');
 assert.match(wf,/- run: node scripts\/snapshot-catalog\.mjs\n(?:.*\n)?\s+- run: node scripts\/stamp-hero-counts\.mjs/);
 assert.match(wf,/git add data\/catalog-snapshot\.json data\/background-overrides-snapshot\.json index\.html/);
});
