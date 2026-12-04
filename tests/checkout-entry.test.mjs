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
test('cart: self-checkout is the main button only when every item can be checked out; others are flagged',()=>{
 const html=readFileSync(new URL('../shop.html',import.meta.url),'utf8'),src=readFileSync(new URL('../storefront.mjs',import.meta.url),'utf8');
 // The button sits right under the subtotal, above the LINE section, so it never jumps to the bottom.
 assert.match(html,/<p id="cartTotal" class="subtotal"><\/p><div id="checkoutBox" class="checkout-box" hidden><a id="checkoutLink" class="btn full checkout-cta" href="checkout.html">前往自助結帳<\/a>/);
 assert.ok(html.indexOf('id="checkoutBox"')<html.indexOf('id="copy"'));
 assert.match(src,/const state=itemState\(p,item\.qty\);if\(state!=='ok'\)blocked\+\+/);
 assert.match(src,/const show=checkoutOpen&&cart\.length>blocked,ready=show&&blocked===0/);assert.match(src,/link\.removeAttribute\('href'\)/);
 assert.match(src,/\$\('copy'\)\.className=ready\?'btn alt full':'btn full'/);
 // Same rule as checkout: inquiry-only (no stock count) and price-on-request products cannot be checked out.
 assert.equal(itemState({price:400,status:'inquiry_only',stock_quantity:null},1),'unavailable');
 assert.equal(itemState({price:null,status:'available',stock_quantity:3},1),'inquiry');
 assert.equal(itemState({price:200,status:'available',stock_quantity:1},2),'short');
 assert.equal(itemState({price:200,status:'low_stock',stock_quantity:2},2),'ok');
});
test('customer wording says 自助結帳 (terms text is stored in Supabase and unchanged)',()=>{
 for(const f of ['shop.html','checkout.html','checkout-review.html','checkout.mjs','storefront.mjs','storefront-locale.mjs','storefront-translations.mjs'])assert.doesNotMatch(readFileSync(new URL('../'+f,import.meta.url),'utf8'),/自助下單/,f);
});
