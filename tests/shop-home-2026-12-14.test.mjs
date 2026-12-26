import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync,statSync} from 'node:fs';
import {detailImageURL,imageURL,newestInStock} from '../storefront-service.mjs';
import {setLocale,productName} from '../storefront-locale.mjs';
import {LINE_CONTACT_URL} from '../contact.mjs';
import {sortStorefrontManual} from '../product-sort-groups.mjs';

const read=f=>readFileSync(new URL('../'+f,import.meta.url),'utf8');

function jpegSize(buf){
 let i=2;
 while(i+3<buf.length){
  if(buf[i]!==0xff){i++;continue}
  const marker=buf[i+1];
  if(marker===0xd8||marker===0xd9||(marker>=0xd0&&marker<=0xd7)){i+=2;continue}
  const len=buf.readUInt16BE(i+2);
  if([0xc0,0xc1,0xc2,0xc3,0xc5,0xc6,0xc7,0xc9,0xca,0xcb,0xcd,0xce,0xcf].includes(marker))return {height:buf.readUInt16BE(i+5),width:buf.readUInt16BE(i+7)};
  i+=2+len;
 }
 throw Error('jpeg size not found');
}

test('home picks the newest in-stock listings, at most eight, skipping sold-out and unpriced-only out of stock',()=>{
 const row=(id,at,extra)=>({id,status:'available',stock_quantity:1,price:10,first_published_at:at,...extra});
 const products=[
  row('old','2026-01-01T00:00:00Z'),
  row('new','2026-12-01T00:00:00Z'),
  row('mid','2026-06-01T00:00:00Z'),
  row('gone','2026-12-02T00:00:00Z',{status:'sold_out',stock_quantity:0}),
  row('soon','2026-12-03T00:00:00Z',{status:'coming_soon'}),
  row('ask','2026-12-04T00:00:00Z',{status:'inquiry_only',stock_quantity:null,price:null}),
  row('hiddenqty','2026-11-01T00:00:00Z',{stock_quantity:null})
 ];
 assert.deepEqual(newestInStock(products,8).map(p=>p.id),['new','hiddenqty','mid','old']);
 const many=Array.from({length:12},(_,i)=>row('p'+String(i).padStart(2,'0'),'2026-12-01T00:00:00Z'));
 assert.equal(newestInStock(many).length,8);
});

test('product cards use the webp thumb; the detail view keeps the full catalog photo',()=>{
 const jpeg='assets/products/mega-mewtwo-special-background.jpeg';
 assert.match(imageURL(jpeg),/-thumb\.webp$/);
 assert.equal(detailImageURL(jpeg),jpeg);
 const file=readFileSync(new URL('../'+jpeg,import.meta.url));
 const size=jpegSize(file);
 assert.ok(size.width<=1600,size.width);
 assert.ok(file.length<250*1024);
 const thumb=imageURL(jpeg);
 assert.ok(existsSync(new URL('../'+thumb,import.meta.url)));
 assert.ok(statSync(new URL('../'+thumb,import.meta.url)).size<100*1024);
 const src=read('storefront.mjs');
 assert.match(src,/cover\(p,p\.images\[0\],true\)/);
 assert.match(src,/cover\(p,image,false\)/);
 assert.match(src,/media\.append\(cover\(p\),status\(p\)\)/);
});

test('home keeps the shorter desktop hero, favicon and a crawlable robots file',()=>{
 assert.equal(LINE_CONTACT_URL,'https://lin.ee/ZN3AanG');
 const shop=read('shop.html'),home=read('index.html'),css=read('site-refresh.css');
 // 整合 #167：detailDelivery 是 #167 的交付說明；只禁止 #169 舊版文案（帳號密碼、固定交貨時間）。
 assert.doesNotMatch(shop,/id="askLine"|載入更多|帳號＋密碼|預計交貨/);
 assert.doesNotMatch(read('storefront.mjs'),/CATALOG_PAGE_SIZE|LINE 詢價/);
 assert.match(home,/id="newestProducts"/);
 assert.match(css,/max-height:min\(40svh,420px\)/);
 assert.match(css,/\.site-nav\{gap:4px;margin-top:10px;flex-wrap:wrap/);
 assert.match(read('robots.txt'),/Allow: \//);assert.match(read('robots.txt'),/Sitemap: https:\/\/wujacky\.com\/sitemap\.xml/);
 assert.ok(existsSync(new URL('../favicon.ico',import.meta.url)));
});

test('home newest cards show the shop product name, clamped to two lines',()=>{
 const js=read('landing.mjs'),css=read('site-refresh.css');
 assert.match(js,/name\.className='newest-name';setProductName\(name,displayName\(p\)\)/);
 assert.match(css,/\.newest-name\{[^}]*-webkit-line-clamp:2/);
 assert.match(css,/\.newest-name\{[^}]*overflow:hidden/);
 const item={name:'皮卡丘（野外紋樣襯衫）-印尼之旅2026',name_en:"Batik Shirt Pikachu - Pikachu's Indonesia Journey 2026"};
 setLocale('zh');assert.equal(productName(item),item.name);
 for(const lang of ['en','ja','ko','vi','th','id','es','pt']){setLocale(lang);assert.equal(productName(item),item.name_en,lang)}
 setLocale('zh');
});

test('default shop order still puts ordinary sold-out products last',()=>{
 assert.match(read('shop.html'),/<option value="manual">推薦排序<\/option>/);
 assert.match(read('storefront.mjs'),/if\(sort==='manual'\)sortStorefrontManual\(list\)/);
 const list=[{id:'sold',status:'sold_out',name_zh:'卡比獸'},{id:'live',status:'available',name_zh:'皮卡丘'},{id:'keep',status:'sold_out',name_zh:'皮卡丘-冠軍色背'}];
 assert.deepEqual(sortStorefrontManual(list).map(p=>p.id),['live','keep','sold']);
});
