import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

// Dot 品管 12/15：背景圖鑑、世界地圖頁尾「返回商品目錄」原本連到首頁 index.html。
for(const page of ['backgrounds.html','map.html']){
 test(page+' 頁尾「返回商品目錄」連到 shop.html',()=>{
  const html=readFileSync(new URL('../'+page,import.meta.url),'utf8');
  const footer=html.match(/<footer[\s\S]*?<\/footer>/)?.[0]??'';
  assert.match(footer,/<a href="shop\.html" data-zh="返回商品目錄 ↗"/);
  assert.doesNotMatch(footer,/href="index\.html"[^>]*>返回商品目錄/);
 });
}
test('語言參數同步涵蓋 shop.html 連結（頁尾連結會帶 lang）',()=>{
 const src=readFileSync(new URL('../backgrounds.mjs',import.meta.url),'utf8');
 assert.match(src,/a\[href\^="shop\.html"\]/);
});
