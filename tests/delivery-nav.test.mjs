import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {t} from '../storefront-locale.mjs';
const read=f=>readFileSync(new URL('../'+f,import.meta.url),'utf8');
const LANGS=['zh','en','ja','ko','vi','th','id','es','pt'];
const delivery='預計交貨時間：1–2 天（急單請先私訊詢問）';
const cartNote='放進購物車不代表訂單成立，也不保留庫存。請複製購物清單到官方 LINE 確認供貨後再付款。';

test('every product detail uses one shared delivery line, translated in all nine languages',()=>{
 const shop=read('shop.html');
 assert.equal((shop.match(/預計交貨時間/g)||[]).length,1);
 assert.match(shop,/id="detailDelivery" class="delivery-note">預計交貨時間：1–2 天（急單請先私訊詢問）/);
 assert.doesNotMatch(shop,/實際依供應狀況/);
 assert.match(read('checkout.html'),/<title>Wu Jacky｜自助下單<\/title>/);
 const seen=new Set();
 for(const lang of LANGS){
  const text=t(delivery,lang);
  assert.match(text,/1[–~～-]2/);
  assert.doesNotMatch(text,/實際依供應|depends on supply|供應狀況/);
  if(lang!=='zh')assert.notEqual(text,delivery,lang);
  seen.add(text);
 }
 assert.equal(seen.size,LANGS.length);
});

test('the cart note no longer offers self-checkout while that button is hidden',()=>{
 const shop=read('shop.html');
 assert.match(shop,/id="copy" class="btn full">複製購物清單/);
 assert.match(shop,/data-contact-label="前往官方 LINE ↗"/);
 assert.match(shop,/id="checkoutEntry"/);
 assert.match(shop,new RegExp(cartNote.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')));
 assert.doesNotMatch(shop,/沒有走自助下單/);
 for(const lang of LANGS){
  const text=t(cartNote,lang);
  assert.doesNotMatch(text,/自助下單|self-checkout|セルフ注文|셀프 주문|tự đặt hàng|สั่งซื้อด้วยตนเอง|pemesanan mandiri|pedido en línea|pedido on-line/i,lang);
  if(lang!=='zh')assert.notEqual(text,cartNote,lang);
 }
});

test('tabs below 390px wrap instead of clipping, and 390px keeps the single row',()=>{
 const css=read('site-refresh.css');
 const narrow=css.match(/@media\(max-width:389px\)\{([\s\S]*?)\n\}/);
 assert.ok(narrow,'missing 389px nav rule');
 assert.match(narrow[1],/\.site-nav\{[^}]*flex-wrap:wrap/);
 assert.match(narrow[1],/\.site-nav a\{[^}]*white-space:normal/);
 assert.match(css,/@media\(max-width:600px\)\{[\s\S]*?\.site-nav\{[^}]*flex-wrap:nowrap/);
 const cart=read('storefront.css');
 assert.match(cart,/#cartDialog #checkoutEntry a\.btn\{[^}]*display:flex[^}]*width:100%/);
});
