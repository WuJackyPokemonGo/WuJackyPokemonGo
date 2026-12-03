import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
import {t} from '../storefront-locale.mjs';import {inquiryText} from '../storefront-service.mjs';
import {WATCHLIST_KEY,readWatchlist,writeWatchlist,toggleWatch,removeWatch,isWatched,watchRow} from '../watchlist.mjs';
const read=f=>readFileSync(new URL('../'+f,import.meta.url),'utf8');
const LANGS=['zh','en','ja','ko','vi','th','id','es','pt'];
const memory=(seed={})=>{const m=new Map(Object.entries(seed));return {getItem:k=>m.has(k)?m.get(k):null,setItem:(k,v)=>m.set(k,String(v)),map:m}};

test('the cart keeps its old storage key, so items customers already added stay in the cart',()=>{
 for(const f of ['storefront.mjs','checkout.mjs'])assert.match(read(f),/wj_live_inquiry_cart_v1/,f);
 assert.doesNotMatch(read('storefront.mjs'),/localStorage\.(setItem|getItem)\('wj_cart/);
 const saved=JSON.parse(JSON.stringify([{id:'p1',qty:2}]));
 const text=inquiryText([{id:'p1',name:'測試商品',price:100,status:'available'}],saved,'','zh');
 assert.match(text,/測試商品 × 2/);assert.match(text,/購物清單/);assert.doesNotMatch(text,/詢價清單/);
});

test('storefront wording says 購物車 in all nine languages, with no inquiry-list leftovers',()=>{
 const old=/詢價清單|詢價文字|加入清單|清空清單|選購清單|詢價名單|問い合わせリスト|문의 목록|danh sách hỏi giá|รายการสอบถาม|daftar pertanyaan|lista de consulta|inquiry list/i;
 const leftovers=[];
 for(const f of ['shop.html','index.html','checkout.html','checkout-review.html','storefront.mjs','storefront-service.mjs','storefront-translations.mjs','checkout.mjs','landing.mjs'])
  read(f).split('\n').forEach((line,i)=>{if(old.test(line))leftovers.push(f+':'+(i+1))});
 // storefront-locale.mjs: only product descriptions (text stored on the product itself) may still mention it.
 read('storefront-locale.mjs').split('\n').forEach((line,i)=>{if(old.test(line)&&!/^"泰國・曼谷：/.test(line))leftovers.push('storefront-locale.mjs:'+(i+1))});
 assert.deepEqual(leftovers,[]);
 const keys=['購物車','查看購物車','加入購物車','加入購物車：','＋ 加入購物車','已加入購物車：','購物車目前是空的，請先回賣場加入商品。','複製購物清單','確定清空購物車？','清空購物車','確認購物車'];
 for(const lang of LANGS)for(const key of keys){const text=t(key,lang);assert.ok(text&&text.trim(),lang+' '+key);assert.doesNotMatch(text,old,lang+' '+key);if(lang!=='zh')assert.notEqual(text,key,lang+' '+key)}
 const cart={zh:'購物車',en:'Cart',ja:'カート',ko:'장바구니',vi:'Giỏ hàng',th:'ตะกร้าสินค้า',id:'Keranjang',es:'Carrito',pt:'Carrinho'};
 for(const lang of LANGS)assert.equal(t('購物車',lang),cart[lang]);
 assert.match(read('shop.html'),/放進購物車不代表訂單成立，也不保留庫存。沒有走自助下單的話，請複製購物清單到官方 LINE/);
 assert.match(read('checkout.html'),/data-zh="確認購物車" data-en="Review your cart"/);
});

test('watchlist and cart live under different keys and never overwrite each other',()=>{
 const cart=JSON.stringify([{id:'p1',qty:3}]);const s=memory({wj_live_inquiry_cart_v1:cart});
 assert.equal(WATCHLIST_KEY,'wj_watchlist_v1');
 let list=readWatchlist(s);assert.deepEqual(list,[]);
 list=toggleWatch(list,'p2',new Date('2026-12-03T00:00:00Z'));writeWatchlist(s,list);
 assert.equal(s.getItem('wj_live_inquiry_cart_v1'),cart,'cart untouched');
 assert.deepEqual(JSON.parse(s.getItem('wj_watchlist_v1')),[{id:'p2',added_at:'2026-12-03T00:00:00.000Z'}],'only id and time are stored');
 assert.ok(isWatched(readWatchlist(s),'p2'));assert.ok(!isWatched(readWatchlist(s),'p1'),'cart items are not watched automatically');
 list=toggleWatch(readWatchlist(s),'p2');assert.deepEqual(list,[],'second tap removes');
 assert.deepEqual(readWatchlist(memory({wj_watchlist_v1:'not json'})),[]);
 assert.deepEqual(readWatchlist(memory({wj_watchlist_v1:JSON.stringify([{id:'a'},{id:'a'},{id:5},{name:'x'}])})).map(i=>i.id),['a']);
 assert.deepEqual(removeWatch([{id:'a',added_at:'x'},{id:'b',added_at:'y'}],'a').map(i=>i.id),['b']);
 const throwing={getItem(){throw Error('blocked')},setItem(){throw Error('blocked')}};assert.deepEqual(readWatchlist(throwing),[]);writeWatchlist(throwing,[{id:'a',added_at:'x'}]);
});

test('watchlist rows: sold out can go to the cart, coming soon cannot, delisted stays visible',()=>{
 const products=[{id:'a',status:'available'},{id:'b',status:'sold_out'},{id:'c',status:'coming_soon'}];
 const rows=['a','b','c','gone'].map(id=>watchRow({id,added_at:'x'},products));
 assert.deepEqual(rows.map(r=>[r.state,r.canAdd]),[['available',true],['sold_out',true],['coming_soon',false],['removed',false]]);
 assert.equal(rows[3].product,null);
});

test('watchlist UI is wired with accessible hearts and an honest device-only note',()=>{
 const shop=read('shop.html'),js=read('storefront.mjs');
 assert.match(shop,/id="headerWatch"[^>]*aria-label="查看追蹤清單"/);assert.match(shop,/id="headerWatchCount"/);
 assert.match(shop,/<dialog id="watchDialog">/);assert.match(shop,/追蹤清單只存在這台裝置的瀏覽器，換裝置不會同步。/);
 assert.doesNotMatch(shop+js,/雲端備份|已同步|cloud backup/i);
 assert.match(js,/t\('從追蹤清單移除：'\):t\('加入追蹤清單：'\)/);assert.match(js,/aria-pressed/);
 assert.ok(shop.indexOf('id="headerWatch"')<shop.indexOf('id="headerCart"'),'heart entry sits beside the cart');
 assert.match(read('storefront.css'),/\.watch-toggle\{[^}]*width:44px;height:44px/);
 for(const lang of LANGS)for(const key of ['追蹤清單','加入追蹤清單：','從追蹤清單移除：','追蹤清單只存在這台裝置的瀏覽器，換裝置不會同步。','已下架'])if(lang!=='zh')assert.notEqual(t(key,lang),key,lang+' '+key);
 // cart removal must not add to the watchlist
 const removeCart=js.slice(js.indexOf("track('cart_remove'"),js.indexOf("track('cart_remove'")+120);assert.doesNotMatch(removeCart,/Watch/);
});
