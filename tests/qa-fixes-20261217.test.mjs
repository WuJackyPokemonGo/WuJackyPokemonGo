import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=f=>readFileSync(new URL('../'+f,import.meta.url),'utf8');

// ChatGPT 品管報告（12/15）驗收出的小錯：頁尾連結、搜尋網址 q。8591 香港區由草稿 #191 處理。
test('背景圖鑑、世界地圖頁尾「返回商品目錄」連到 shop.html（語言由 syncCrossLinks 補上）',()=>{
 for(const f of ['backgrounds.html','map.html']){
  const footer=read(f).match(/<footer[\s\S]*?<\/footer>/)[0];
  assert.match(footer,/<a href="shop\.html" data-zh="返回商品目錄 ↗"/,f);
  assert.doesNotMatch(footer,/<a href="index\.html" data-zh="返回商品目錄/,f);
 }
 assert.match(read('backgrounds.mjs'),/a\[href\^="shop\.html"\][\s\S]*searchParams\.set\('lang'/);
});

test('搜尋字會寫回網址的 q（保留語言等其他參數，清空時移除 q）',async()=>{
 const {searchUrl}=await import('../home-refresh.mjs');
 assert.equal(searchUrl('https://wujacky.com/shop.html?lang=en','pikachu'),'/shop.html?lang=en&q=pikachu');
 assert.equal(searchUrl('https://wujacky.com/shop.html?lang=en&q=pikachu','  皮卡丘 '),'/shop.html?lang=en&q=%E7%9A%AE%E5%8D%A1%E4%B8%98');
 assert.equal(searchUrl('https://wujacky.com/shop.html?lang=zh&q=old#products',''),'/shop.html?lang=zh#products');
 assert.equal(searchUrl('https://wujacky.com/shop.html?lang=zh&q=same','same'),null);
 assert.equal(searchUrl('https://wujacky.com/shop.html?lang=zh',' '),null);
 assert.match(read('home-refresh.mjs'),/history\.replaceState\(/);
 assert.doesNotMatch(read('home-refresh.mjs'),/history\.pushState\(/,'打字不能新增上一頁紀錄');
});
