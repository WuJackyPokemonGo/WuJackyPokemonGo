import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';import {tmpdir} from 'node:os';import {fileURLToPath} from 'node:url';
import {MARKER,allProductsHtml,injectAllProducts,checkAllProducts,listedProducts,priceText} from '../scripts/all-products-list.mjs';
import {stage} from '../scripts/stage-pages.mjs';
import {LINE_CONTACT_URL} from '../contact.mjs';
const read=f=>readFileSync(new URL('../'+f,import.meta.url),'utf8');
const snapshot=JSON.parse(read('data/catalog-snapshot.json'));
const P=(o={})=>({id:'a',sku:'A',name:'甲',name_en:'Alpha',tags:['色違'],price:1200,status:'available',stock_quantity:2,...o});
const snap=products=>({generated_at:'2026-12-24T18:30:00.000Z',products});

test('只列可買與詢價；售完、庫存 0、即將推出不列；沒有價格寫請洽詢',()=>{
 const products=[P(),P({id:'b',status:'inquiry_only',price:null,stock_quantity:null}),P({id:'c',status:'sold_out'}),P({id:'d',stock_quantity:0}),P({id:'e',status:'coming_soon'}),P({id:'f',status:'low_stock',price:null})];
 assert.deepEqual(listedProducts(products).map(p=>p.id),['a','b','f']);
 assert.deepEqual(listedProducts(products).map(priceText),['NT$1,200','請洽詢 / Ask','請洽詢 / Ask']);
 const html=allProductsHtml(snap(products));
 assert.match(html,/2026-12-25 02:30/,'台灣時間');assert.match(html,/實際價格與庫存以商品頁為準/);
 assert.doesNotMatch(html,/product=[cde]"/);
});
test('商品名稱有特殊字元時會跳脫，$ 符號不會被當成取代語法',()=>{
 const html=injectAllProducts('x'+MARKER+'y',snap([P({name:"<b>$&\"'",name_en:'two\nlines'})]));
 assert.ok(html.includes('&lt;b&gt;$&amp;&quot;&#39;'));assert.ok(html.startsWith('x<style>')&&html.endsWith('</details>y'));
});
test('清單和快照不一致會被抓到：改價、改名、少列、多列、時間不同、整份缺少',()=>{
 const s=snap([P(),P({id:'b',name:'乙'})]),html=injectAllProducts(MARKER,s);
 assert.deepEqual(checkAllProducts(html,s),[]);
 for(const other of [snap([P({price:1}),P({id:'b',name:'乙'})]),snap([P({name:'丙'}),P({id:'b',name:'乙'})]),snap([P(),P({id:'b',name:'乙'}),P({id:'c'})]),snap([P(),P({id:'b',status:'sold_out'})]),{...s,generated_at:'2026-12-25T00:00:00.000Z'}])assert.ok(checkAllProducts(html,other).length);
 assert.ok(checkAllProducts('<html>',s).length);
 assert.throws(()=>injectAllProducts('no marker',s));assert.throws(()=>allProductsHtml(snap([])));
});
test('時間用最後核對時間；沒有或壞掉才退回商品異動時間；一致性檢查也看核對時間',()=>{
 const s={...snap([P()]),checked_at:'2026-12-25T01:05:00.000Z'},html=allProductsHtml(s);
 assert.match(html,/最後核對: 2026-12-25 09:05 \(台灣時間\)/);assert.match(html,/Last checked: 2026-12-25 09:05/);assert.doesNotMatch(html,/02:30/);
 assert.equal((html.match(/2026-12-25 09:05/g)??[]).length,9,'九種語言同一個時間');
 for(const checked_at of [undefined,null,'壞掉'])assert.match(allProductsHtml({...s,checked_at}),/2026-12-25 02:30/);
 assert.deepEqual(checkAllProducts(html,s),[]);assert.ok(checkAllProducts(html,{...s,checked_at:'2026-12-25T04:05:00.000Z'}).length);
});
test('repo 的 shop.html 只放標記；打包後的 shop.html 才有清單，且和快照逐件一致',()=>{
 assert.equal(read('shop.html').split(MARKER).length,2);assert.doesNotMatch(read('shop.html'),/id="allProducts"/);
 const dest=mkdtempSync(join(tmpdir(),'all-products-'));
 try{
  stage(fileURLToPath(new URL('..',import.meta.url)),dest);
  const html=readFileSync(join(dest,'shop.html'),'utf8');
  assert.deepEqual(checkAllProducts(html,snapshot),[]);
  assert.equal(html.replace(/<style>(?:(?!<\/style>)[\s\S])*<\/style><details id="allProducts"[\s\S]*?<\/details>/,MARKER),read('shop.html'),'其他內容不變');
  assert.ok(html.indexOf('id="allProducts"')>html.indexOf('<footer'),'放在頁尾，不推動商品');
  for(const p of snapshot.products.filter(p=>p.status==='sold_out'))assert.ok(!html.includes('product='+p.id),p.sku);
 }finally{rmSync(dest,{recursive:true,force:true})}
});
test('分享頁維持 noindex；商品目錄不放 Google 不支援的商品 ItemList',()=>{
 assert.match(read('p/'+snapshot.products[0].id+'.html'),/noindex,follow/);
 assert.doesNotMatch(read('shop.html'),/ItemList|ld\+json/);
});
test('首頁商店結構化資料只用頁面上已公開的店名、信箱與官方 LINE',()=>{
 const home=read('index.html'),blocks=[...home.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)];
 assert.equal(blocks.length,1);const d=JSON.parse(blocks[0][1]),body=home.slice(home.indexOf('<body'));
 assert.equal(d['@type'],'OnlineStore');assert.equal(d.name,'Wu Jacky Pokémon GO');assert.equal(d.url,'https://wujacky.com/');
 assert.deepEqual(d.sameAs,[LINE_CONTACT_URL]);assert.equal(d.contactPoint.url,LINE_CONTACT_URL);
 assert.ok(body.includes('mailto:'+d.email)&&body.includes('data-contact-line'));
 for(const k of ['aggregateRating','review','offers'])assert.ok(!(k in d),k);
});
