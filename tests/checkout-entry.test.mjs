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
 assert.match(src,/const visible=checkoutOpen&&ok>0,over=visible&&units>maxUnits,show=visible&&!over/);assert.match(src,/link\.removeAttribute\('href'\)/);
 assert.match(src,/✅ 可結帳（\{n\} 種商品）/);assert.match(src,/✅ 可在登入後結帳（\{n\} 種商品）/);assert.match(src,/⚠️ 需要先處理（\{n\} 種商品）/);assert.match(src,/結帳前需先登入會員。/);assert.match(src,/購物車 \{n\} 件・可結帳 \{m\} 件/);
 assert.match(src,/改成 \{n\}/);assert.match(src,/LINE 詢問補貨/);
 // Checkout orders only the ready items and keeps the rest in the cart afterwards.
 assert.match(co,/okCart\(\),products,config,crypto\.randomUUID\(\)/);
 assert.match(co,/cartStore\.update\(list=>removeOrdered\(list,payload\.items\)\)/);
 assert.match(co,/購物車還有 \{n\} 項需要先處理，這次不會一起結帳/);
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
test('立即購買 shows in the first render for returning visitors and follows the live answer (Jacky 12/11)',async()=>{
 const {rememberedCheckoutOpen,CHECKOUT_OPEN_KEY}=await import('../checkout-entry.mjs');
 const mem=()=>{const m=new Map();return {getItem:k=>m.has(k)?m.get(k):null,setItem:(k,v)=>m.set(k,String(v)),removeItem:k=>m.delete(k),m}};
 const T=1_800_000_000_000,open={call:async()=>({enabled:true})},closed={call:async()=>({enabled:false})},down={call:async()=>{throw Error('down')}};
 // First visit: nothing remembered, so nothing shows until the live answer; then it is remembered.
 let store=mem(),log=[];
 assert.equal(await initCheckoutEntry({service:open,store,now:()=>T,onEnabled:()=>log.push('on'),onDisabled:()=>log.push('off')}),true);
 assert.deepEqual(log,['on']);assert.equal(rememberedCheckoutOpen(store,T+1000),true);
 // Next visit: buttons go on before the check (synchronously), the check confirms without a second redraw.
 log=[];const p=initCheckoutEntry({service:open,store,delay:0,now:()=>T+60_000,onEnabled:()=>log.push('on'),onDisabled:()=>log.push('off')});
 assert.deepEqual(log,['on']);assert.equal(await p,true);assert.deepEqual(log,['on']);
 // Checkout closed since: buttons come off again and the memory is cleared.
 log=[];assert.equal(await initCheckoutEntry({service:closed,store,delay:0,now:()=>T+120_000,onEnabled:()=>log.push('on'),onDisabled:()=>log.push('off')}),false);
 assert.deepEqual(log,['on','off']);assert.equal(store.m.has(CHECKOUT_OPEN_KEY),false);
 // Config unreachable: treated as closed, same as before.
 store=mem();store.setItem(CHECKOUT_OPEN_KEY,JSON.stringify({open:true,at:T}));log=[];
 assert.equal(await initCheckoutEntry({service:down,store,delay:0,now:()=>T+1000,onEnabled:()=>log.push('on'),onDisabled:()=>log.push('off')}),false);assert.deepEqual(log,['on','off']);
 // A remembered answer older than a day, from the future, or malformed is ignored.
 for(const v of [JSON.stringify({open:true,at:T-86_400_001}),JSON.stringify({open:true,at:T+5}),'{bad',JSON.stringify({open:'yes',at:T})]){store=mem();store.setItem(CHECKOUT_OPEN_KEY,v);assert.equal(rememberedCheckoutOpen(store,T),false,v)}
 assert.equal(rememberedCheckoutOpen(null,T),false);
});
test('onState tells owner pause apart from a config that failed to load (Jacky 12/14)',async()=>{
 const cases=[[{call:async()=>({enabled:true})},'open'],[{call:async()=>({enabled:false})},'paused'],[{call:async()=>null},'error'],[{call:async()=>{throw Error('down')}},'error'],[{call:async()=>({enabled:'yes'})},'error']];
 for(const [service,want] of cases){let got=null;await initCheckoutEntry({service,delay:0,store:null,onState:s=>{got=s}});assert.equal(got,want)}
});
