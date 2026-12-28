// 第十階段 P0-3（1）：一筆訂單件數上限，前台和資料庫用同一規則（max_units，所有商品數量加總）。
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DEFAULT_MAX_UNITS,maxUnitsFrom,orderUnits,overUnitLimit} from '../order-limits.mjs';
import {buyNowCheck,buyNowStopText} from '../buy-now.mjs';
const src=f=>readFileSync(new URL('../'+f,import.meta.url),'utf8');
const P={id:'a',price:500,status:'available',stock_quantity:99};
test('上限來源：讀設定 max_units；讀不到或不合法用 20',()=>{
 assert.equal(DEFAULT_MAX_UNITS,20);
 assert.equal(maxUnitsFrom({max_units:20}),20);assert.equal(maxUnitsFrom({max_units:5}),5);assert.equal(maxUnitsFrom({max_units:99}),99);
 for(const bad of [undefined,null,{},{max_units:0},{max_units:-3},{max_units:100},{max_units:2.5},{max_units:'abc'},{max_units:NaN}])assert.equal(maxUnitsFrom(bad),20,JSON.stringify(bad));
 assert.equal(maxUnitsFrom({max_units:'12'}),12,'資料庫回字串數字也接受');
});
test('算法：所有商品數量加總，不是種類數',()=>{
 for(const n of [1,10,19,20,21])assert.equal(orderUnits([{id:'a',qty:n}]),n);
 assert.equal(orderUnits([{id:'a',qty:15},{id:'b',qty:6}]),21,'不同商品合計');
 assert.equal(orderUnits([{id:'a',qty:'5'},{id:'b',qty:-2},{id:'c',qty:1.5},null,{id:'d',qty:3}]),3,'異常數字不算');
 assert.equal(orderUnits(null),0);
 assert.equal(overUnitLimit([{id:'a',qty:20}],20),false);assert.equal(overUnitLimit([{id:'a',qty:21}],20),true);
 assert.equal(overUnitLimit([{id:'a',qty:10},{id:'b',qty:10}],20),false);assert.equal(overUnitLimit([{id:'a',qty:10},{id:'b',qty:11}],20),true);
});
test('立即購買：1、10、19、20 可以；21 停止並說明上限；設定改小時跟著改',()=>{
 for(const n of [1,10,19,20])assert.deepEqual(buyNowCheck(P,n,true,20),{ok:true},String(n));
 assert.deepEqual(buyNowCheck(P,21,true,20),{ok:false,reason:'limit',max:20});
 assert.deepEqual(buyNowCheck(P,21,true),{ok:false,reason:'limit',max:20},'沒傳設定也用 20');
 assert.deepEqual(buyNowCheck(P,6,true,5),{ok:false,reason:'limit',max:5});
 assert.equal(buyNowCheck(P,0,true,20).reason,'qty');assert.equal(buyNowCheck(P,2.5,true,20).reason,'qty');assert.equal(buyNowCheck(P,NaN,true,20).reason,'qty');
 assert.equal(buyNowCheck(P,21,false,20).reason,'closed','結帳未開放先說未開放');
 const [zh,en,vars]=buyNowStopText({ok:false,reason:'limit',max:20});
 assert.match(zh,/一筆訂單最多 \{n\} 件/);assert.match(en,/at most \{n\} items/);assert.deepEqual(vars,{n:20});
});
test('商品目錄購物車：可結帳件數超過上限就不能前往結帳，並顯示上限文字',()=>{
 const js=src('storefront.mjs');
 assert.match(js,/onConfig:c=>\{entryOkAt=Date\.now\(\);if\(JSON\.stringify\(c\)===JSON\.stringify\(checkoutConfig\)\)return;maxUnits=maxUnitsFrom\(c\);checkoutConfig=c;paintSiteDiscount\(\);paintDetailInfo\(\);limitKnown=orderRules\(c\)\.maxUnits!==null;if\(catalogReady\)refreshCart\(\)\}/,'讀同一個結帳設定');
 assert.match(js,/over=visible&&units>maxUnits,show=visible&&!over/);
 assert.match(js,/一筆訂單最多 \{n\} 件，可結帳的商品目前共 \{m\} 件，請先減少數量再結帳。/);
 assert.match(js,/buyNowCheck\(p,amount,checkoutOpen,maxUnits,limitKnown\)/);
 const tr=src('storefront-translations.mjs');
 assert.ok(tr.includes('一筆訂單最多 {n} 件，可結帳的商品目前共 {m} 件，請先減少數量再結帳。'));
 assert.ok(tr.includes('一筆訂單最多 {n} 件，已停止結帳。請把數量調到 {n} 件以內再按立即購買。'));
});
test('結帳頁：上限讀設定、超過就不能送出；8591 下單前列出商品金額、手續費、應付總額（V3 P1-3）',()=>{
 const js=src('checkout.mjs');
 assert.match(js,/function maxUnits\(\)\{return maxUnitsFrom\(config\)\}/);
 assert.match(js,/function cartReady\(\)\{return okCart\(\)\.length>0&&orderUnits\(okCart\(\)\)<=maxUnits\(\)\}/);
 assert.match(js,/is8591Choice\(method\)&&!current&&cartReady\(\)\?p8591Amounts\(cartSubtotal\(\)/);
 assert.doesNotMatch(js,/config\?\.max_units\|\|20/,'不再有寫死的 20');
 assert.match(js,/plus\.disabled=item\.qty>=max\|\|\(state==='ok'&&orderUnits\(okCart\(\)\)>=maxUnits\(\)\)/);
});
test('資料庫：下單時用同一規則（數量加總 > max_units 就拒絕）',()=>{
 const sql=src('supabase/review/self-checkout.sql');
 assert.match(sql,/units>\(cfg->>'max_units'\)::int/);
});
test('P0-3（5）組合包帳號說明：商品目錄購物車也顯示 📦 那一行，和詳情、結帳頁一致',()=>{
 const js=src('storefront.mjs');
 assert.match(js,/import \{itemState,accountNote\} from '\.\/checkout-service\.mjs'/);
 assert.match(js,/const note=accountNote\(p\);if\(note\)detail\.append\(el\('small',trNumber\(note\),'cart-account-note'\)\)/);
 assert.match(src('checkout.mjs'),/const note=accountNote\(p\);if\(note\)row\.append/);
 assert.match(src('storefront.css'),/\.cart-account-note\{/);
});
