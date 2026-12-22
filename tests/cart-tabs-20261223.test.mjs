// 兩個分頁共用購物車與追蹤清單：後改的不能蓋掉先改的。瀏覽器實際操作另見 scripts/cart-tabs-check.cjs。
import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
import {createStoredList,parseCart,addToCart,setCartQty,removeFromCart,watchStorage} from '../cart-store.mjs';
const read=f=>readFileSync(new URL('../'+f,import.meta.url),'utf8');
const KEY='wj_live_inquiry_cart_v1';
const memory=(seed={})=>{const m=new Map(Object.entries(seed));let writes=0;return {getItem:k=>m.has(k)?m.get(k):null,setItem:(k,v)=>{writes++;m.set(k,String(v))},get writes(){return writes}}};
const tab=storage=>createStoredList({storage:()=>storage,key:KEY,parse:parseCart});
test('兩個分頁輪流加入，三項都在；讀取不寫入',()=>{
 const s=memory(),a=tab(s),b=tab(s);assert.deepEqual([a.read(),b.read()],[[],[]]);assert.equal(s.writes,0);
 b.update(l=>addToCart(l,'p1'));a.update(l=>addToCart(l,'p2'));b.update(l=>addToCart(l,'p3',2));
 for(const t of [a,b])assert.deepEqual(t.read(),[{id:'p1',qty:1},{id:'p2',qty:1},{id:'p3',qty:2}]);
 assert.equal(s.writes,3,'只有改動才寫入');
});
test('同一件商品：數量接著最新的加；別頁移除後按加減不會跑回來',()=>{
 const s=memory(),a=tab(s),b=tab(s);a.update(l=>addToCart(l,'p1',2));b.update(l=>addToCart(l,'p1',3));assert.deepEqual(a.read(),[{id:'p1',qty:5}]);
 b.update(l=>removeFromCart(l,'p1'));a.update(l=>setCartQty(l,'p1',q=>q+1));assert.deepEqual(a.read(),[]);
 a.update(l=>addToCart(l,'p2',98));a.update(l=>addToCart(l,'p2',5));assert.equal(a.read()[0].qty,99);
 a.update(l=>setCartQty(l,'p2',()=>0));assert.equal(a.read()[0].qty,1);
});
test('結帳頁送單後清掉的商品，舊分頁再加別的也不會加回來',()=>{
 const s=memory(),a=tab(s);a.update(l=>addToCart(l,'paid'));a.update(l=>addToCart(l,'later'));
 s.setItem(KEY,JSON.stringify([{id:'later',qty:1}]));
 a.update(l=>addToCart(l,'new'));assert.deepEqual(a.read().map(i=>i.id),['later','new']);
});
test('內容壞掉當成空的、只留有效項目；儲存空間被擋或寫不進去照樣能用',()=>{
 for(const bad of ['not json','{}','null','5',null])assert.deepEqual(parseCart(bad),[],String(bad));
 assert.deepEqual(parseCart(JSON.stringify([{id:'a',qty:1,x:1},{id:'a',qty:2},{id:'b',qty:0},{id:'c',qty:100},{id:'d',qty:1.5},{id:5,qty:1},null])),[{id:'a',qty:1}]);
 const blocked=createStoredList({storage:()=>{throw Error('blocked')},key:KEY,parse:parseCart});
 const full=createStoredList({storage:()=>({getItem:()=>null,setItem(){throw Error('quota')}}),key:KEY,parse:parseCart});
 for(const t of [blocked,full]){t.update(l=>addToCart(l,'p1'));t.update(l=>addToCart(l,'p2'));assert.deepEqual(t.read().map(i=>i.id),['p1','p2'])}
});
test('同步時機：別頁改動、全部清除、上一頁快取、切回分頁；無關的鍵不動',()=>{
 const on={},target=k=>({addEventListener:(t,f)=>{on[k+t]=f}});let n=0;const doc={...target('d:'),visibilityState:'hidden'};
 watchStorage([KEY],()=>n++,{win:target('w:'),doc});
 on['w:storage']({key:'other'});on['w:pageshow']({persisted:false});on['d:visibilitychange']();assert.equal(n,0);
 on['w:storage']({key:KEY});on['w:storage']({key:null});on['w:pageshow']({persisted:true});doc.visibilityState='visible';on['d:visibilitychange']();assert.equal(n,4);
});
test('商品目錄只透過共用存取改購物車；重畫不寫回；備份目錄不清掉商品',()=>{
 const js=read('storefront.mjs');
 assert.doesNotMatch(js,/localStorage\.setItem|writeWatchlist/);
 const render=js.slice(js.indexOf('function renderCart()'),js.indexOf("$('search').oninput"));
 assert.match(render,/^function renderCart\(\)\{if\(!catalogReady\)return;invalidateCopy\(\);cart=cartStore\.read\(\)/);assert.doesNotMatch(render,/cartStore\.update|item\.qty=[^=]/);
 assert.match(js,/if\(!snapshotAt&&cartStore\.read\(\)\.some/);assert.match(js,/watchStorage\(\[CART_KEY,WATCHLIST_KEY\]/);
});
test('配色版：購物車底列是深藍，不是咖啡色',()=>assert.match(read('site-theme.css'),/body\.home-page\.shop-page \.cartbar\{background:var\(--night\)\}/));
