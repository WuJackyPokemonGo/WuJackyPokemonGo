import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {buyNowCheck,buyNowStopText,saveBuyNow,readBuyNow,updateBuyNow,clearBuyNow,isBuyNowURL,BUY_NOW_KEY,BUY_NOW_URL,BUY_NOW_MAX_AGE} from '../buy-now.mjs';
const store=()=>{const m=new Map();return {getItem:k=>m.has(k)?m.get(k):null,setItem:(k,v)=>m.set(k,String(v)),removeItem:k=>m.delete(k),m}};
const A={id:'a',price:100,status:'available',stock_quantity:3},B={id:'b',price:500,status:'available',stock_quantity:5};
const src=f=>readFileSync(new URL('../'+f,import.meta.url),'utf8');

test('B-CART: only the chosen quantity is checked against stock; short stock stops checkout',()=>{
 assert.deepEqual(buyNowCheck(A,3,true),{ok:true});
 assert.deepEqual(buyNowCheck(A,4,true),{ok:false,reason:'short',stock:3});
 assert.deepEqual(buyNowCheck({...A,stock_quantity:0},1,true),{ok:false,reason:'short',stock:0});
 assert.equal(buyNowCheck(A,1,false).reason,'closed');
 assert.equal(buyNowCheck({...A,price:null},1,true).reason,'inquiry');
 assert.equal(buyNowCheck({...A,status:'sold_out'},1,true).reason,'unavailable');
 assert.equal(buyNowCheck(A,0,true).reason,'qty');
 assert.deepEqual(buyNowStopText(buyNowCheck(A,4,true))[2],{n:3});assert.match(buyNowStopText(buyNowCheck(A,4,true))[0],/庫存只剩 {n} 件，已停止結帳/);
 assert.match(buyNowStopText({reason:'short',stock:0})[0],/沒有庫存/);
});
test('B-CART: the selection lives in sessionStorage, expires after 2 hours, and never touches the cart key',()=>{
 const s=store();s.setItem('wj_live_inquiry_cart_v1','[{"id":"a","qty":1},{"id":"b","qty":1}]');
 assert.ok(saveBuyNow(s,A,3,1000));
 assert.deepEqual(readBuyNow(s,1000+60000),{id:'a',qty:3});
 assert.equal(readBuyNow(s,1000+BUY_NOW_MAX_AGE+1),null);
 assert.equal(readBuyNow(s,500),null,'clock going backwards is not trusted');
 updateBuyNow(s,{id:'a',qty:2},2000);assert.deepEqual(readBuyNow(s,2000),{id:'a',qty:2});
 updateBuyNow(s,null);assert.equal(s.getItem(BUY_NOW_KEY),null);
 saveBuyNow(s,A,1,3000);clearBuyNow(s);assert.equal(readBuyNow(s,3000),null);
 assert.equal(s.getItem('wj_live_inquiry_cart_v1'),'[{"id":"a","qty":1},{"id":"b","qty":1}]');
 s.setItem(BUY_NOW_KEY,'{"id":"a","qty":"3","at":1}');assert.equal(readBuyNow(s,2),null);
 s.setItem(BUY_NOW_KEY,'not json');assert.equal(readBuyNow(s,2),null);
 const broken={setItem(){throw Error('quota')},getItem(){throw Error('blocked')},removeItem(){throw Error('blocked')}};
 assert.equal(saveBuyNow(broken,A,1),false);assert.equal(readBuyNow(broken),null);
 assert.equal(BUY_NOW_URL,'checkout.html?buy=now');assert.ok(isBuyNowURL('?buy=now'));assert.ok(!isBuyNowURL('?order=x'));
});
test('B-CART: storefront buy now no longer merges into the cart or jumps to a whole-cart checkout',()=>{
 const js=src('storefront.mjs'),fn=js.slice(js.indexOf('function buyNow('),js.indexOf('function buyNowStopBox'));
 assert.match(fn,/buyNowCheck\(p,amount,checkoutOpen,maxUnits,limitKnown\)/);
 assert.match(fn,/if\(!check\.ok\)return showBuyNowStop\(p,check\)/);
 assert.match(fn,/if\(!storageBlocked\('sessionStorage'\)&&saveBuyNow\(sessionStorage,p,amount\)\)\{location\.href=BUY_NOW_URL;return\}/);
 assert.doesNotMatch(fn.slice(0,fn.indexOf('location.href=BUY_NOW_URL')),/addToInquiry|renderCart|checkout\.html/);
 assert.match(js,/\$\('buyNow'\)\.onclick=\(\)=>\{if\(active\)buyNow\(active,quantity\)\}/,'detail buy now sends the quantity on screen');
});
test('B-CART: checkout in buy-now mode orders only that line and leaves the saved cart alone',()=>{
 const js=src('checkout.mjs');
 assert.match(js,/if\(isBuyNowURL\(location\.search\)\)\{buyNow=true;buyItem=readBuyNow\(sessionStorage\);buyNowLost=!buyItem\}/);
 assert.match(js,/else if\(buyNow\)\{cart=change\(cart\);buyItem=cart\[0\]\|\|null;updateBuyNow\(sessionStorage,buyItem\)\}else cart=cartStore\.update\(change\)/);
 assert.match(js,/if\(orderFromBuyNow\(\)\)\{clearBuyNow\(sessionStorage\);buyItem=null\}else cartStore\.update\(list=>removeOrdered/);
 assert.match(js,/改為結帳整個購物車/);
 assert.match(js,/庫存不足，這次立即購買已停止結帳/);
});
test('B-CART: the stop messages exist in all nine languages',async()=>{
 const {setLocale,trf}=await import('../storefront-locale.mjs');const {BUY_NOW_STOP}=await import('../buy-now.mjs');
 for(const [zh,en] of Object.values(BUY_NOW_STOP))for(const lang of ['ja','ko','vi','th','id','es','pt']){setLocale(lang);const out=trf(zh,en,{n:2});assert.notEqual(out,en,lang+' '+zh);assert.doesNotMatch(out,/\{n\}/)}
 setLocale('zh');
});
