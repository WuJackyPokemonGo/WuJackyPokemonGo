import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {searchUrl,createSearchParamSync,normalizeSearchParam,SEARCH_PARAM_MAX} from '../search-url.mjs';
import {supportedLocales,tr} from '../storefront-locale.mjs';

const base='https://wujacky.com/shop.html?lang=ja&product=abc&q=Champions#products';

test('改搜尋字時更新 q，保留 lang、product 與錨點',()=>{
 const u=searchUrl(base,'仙台集章');
 assert.equal(u.searchParams.get('q'),'仙台集章');
 assert.equal(u.searchParams.get('lang'),'ja');
 assert.equal(u.searchParams.get('product'),'abc');
 assert.equal(u.hash,'#products');
});
test('清除搜尋（空白或只有空格）會移除舊 q',()=>{
 for(const v of ['','   ',null,undefined]){
  const u=searchUrl(base,v);
  assert.equal(u.searchParams.has('q'),false);
  assert.equal(u.searchParams.get('lang'),'ja');
 }
});
test('q 去頭尾空白並限制長度',()=>{
 assert.equal(normalizeSearchParam('  皮卡丘  '),'皮卡丘');
 assert.equal(normalizeSearchParam('x'.repeat(500)).length,SEARCH_PARAM_MAX);
});
test('打字期間合併成一次 replaceState，清除時立即寫入',()=>{
 let href=base;const writes=[];const timers=[];
 const sync=createSearchParamSync({getHref:()=>href,replace:u=>{href=u.href;writes.push(u.href)},setTimer:fn=>{timers.push(fn);return timers.length},clearTimer:()=>{}});
 sync.schedule('仙');sync.schedule('仙台');
 assert.equal(writes.length,0);
 sync.flush();
 assert.equal(writes.length,1);
 assert.equal(new URL(href).searchParams.get('q'),'仙台');
 sync.now('');
 assert.equal(new URL(href).searchParams.has('q'),false);
 // 已同步時不重複寫入
 sync.now('');
 assert.equal(writes.length,2);
});
test('首頁／商品目錄掛上同步：搜尋框 input、清除鈕、離開頁面前寫入',()=>{
 const src=readFileSync(new URL('../home-refresh.mjs',import.meta.url),'utf8');
 assert.match(src,/main\.addEventListener\('input',\(\)=>searchParam\.schedule\(main\.value\)\)/);
 assert.match(src,/\$\('reset'\)\?\.addEventListener\('click',\(\)=>searchParam\.now\(''\)\)/);
 assert.match(src,/pagehide',\(\)=>searchParam\.flush\(\)/);
 assert.match(src,/normalizeSearchParam\(params\.get\('q'\)\)/);
});
test('0 件區塊有「清除搜尋，查看全部商品」，沿用清除鈕並排在 LINE 之前',()=>{
 const src=readFileSync(new URL('../storefront.mjs',import.meta.url),'utf8');
 assert.match(src,/appendShowAll\(empty\);const link=applyContactLink/);
 assert.match(src,/\$\('reset'\)\.click\(\)/);
});
test('「清除搜尋，查看全部商品」九種語言各有文字',()=>{
 const seen=new Set(supportedLocales.map(l=>tr('清除搜尋，查看全部商品','Clear search and show all products',l)));
 assert.equal(seen.size,9);
});
test('用倒退鍵清空搜尋框也立即移除 q（不等延遲）',()=>{
 let href=base;
 const sync=createSearchParamSync({getHref:()=>href,replace:u=>{href=u.href},setTimer:()=>1,clearTimer:()=>{}});
 sync.schedule('皮卡丘');
 sync.schedule('');
 assert.equal(new URL(href).searchParams.has('q'),false);
});
