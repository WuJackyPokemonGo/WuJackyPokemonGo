import test from 'node:test';import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {initCheckoutEntry} from '../checkout-entry.mjs';
import {itemState} from '../checkout-service.mjs';
test('checkout stays off while checkout is closed or its config cannot load',async()=>{
 for(const svc of [{call:async()=>({enabled:false})},{call:async()=>null},{call:async()=>{throw Error('down')}},{call:async()=>({enabled:'yes'})}]){let on=0;assert.equal(await initCheckoutEntry({service:svc,delay:0,onEnabled:()=>on++}),false);assert.equal(on,0)}
});
test('checkout turns on only when checkout is explicitly enabled',async()=>{
 let on=0;assert.equal(await initCheckoutEntry({service:{call:async n=>{assert.equal(n,'config');return {enabled:true}}},delay:0,onEnabled:()=>on++}),true);assert.equal(on,1);
});
test('cart: two sections (Jacky 12/08) — ready items check out now, the rest wait in 需要先處理',()=>{
 const html=readFileSync(new URL('../shop.html',import.meta.url),'utf8'),src=readFileSync(new URL('../storefront.mjs',import.meta.url),'utf8'),co=readFileSync(new URL('../checkout.mjs',import.meta.url),'utf8');
 assert.match(html,/<p id="cartTotal" class="subtotal"><\/p><div id="checkoutBox" class="checkout-box" hidden><a id="checkoutLink" class="btn full checkout-cta" href="checkout.html">前往結帳 →<\/a>/);
 assert.ok(html.indexOf('id="checkoutBox"')<html.indexOf('id="copy"'));
 // The old LINE copy block is folded into one line.
 assert.match(html,/<details id="lineBox" class="line-box"><summary>想先問問題？用 LINE 詢問<\/summary>/);
 assert.ok(html.indexOf('<details id="lineBox"')<html.indexOf('id="copy"')&&html.indexOf('id="copy"')<html.indexOf('</details>'));
 // Checkout shows whenever at least one item is ready; blocked items go to their own section with a fix.
 assert.match(src,/const show=checkoutOpen&&ok>0/);assert.match(src,/link\.removeAttribute\('href'\)/);
 assert.match(src,/✅ 可以直接結帳（\{n\} 件）/);assert.match(src,/⚠️ 需要先處理（\{n\} 件）/);assert.match(src,/購物車 \{n\} 件・可結帳 \{m\} 件/);
 assert.match(src,/改成 \{n\}/);assert.match(src,/LINE 詢問補貨/);
 // Checkout orders only the ready items and keeps the rest in the cart afterwards.
 assert.match(co,/okCart\(\),products,config,crypto\.randomUUID\(\)/);
 assert.match(co,/cart=cart\.filter\(i=>!payload\.items\.some\(x=>x\.id===i\.id\)\)/);
 assert.match(co,/購物車還有 \{n\} 件需要先處理，這次不會一起結帳/);
 assert.doesNotMatch(co,/localStorage\.setItem\(CART_KEY,'\[\]'\)/);
 // Same rule as checkout: inquiry-only (no stock count) and price-on-request products cannot be checked out.
 assert.equal(itemState({price:400,status:'inquiry_only',stock_quantity:null},1),'unavailable');
 assert.equal(itemState({price:null,status:'available',stock_quantity:3},1),'inquiry');
 assert.equal(itemState({price:200,status:'available',stock_quantity:1},2),'short');
 assert.equal(itemState({price:200,status:'low_stock',stock_quantity:2},2),'ok');
});
test('customer wording says 自助結帳 (terms text is stored in Supabase and unchanged)',()=>{
 for(const f of ['shop.html','checkout.html','checkout-review.html','checkout.mjs','storefront.mjs','storefront-locale.mjs','storefront-translations.mjs'])assert.doesNotMatch(readFileSync(new URL('../'+f,import.meta.url),'utf8'),/自助下單/,f);
});
