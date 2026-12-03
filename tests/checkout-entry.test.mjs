import test from 'node:test';import assert from 'node:assert/strict';
import {initCheckoutEntry} from '../checkout-entry.mjs';
import {SELF_CHECKOUT_ENTRY} from '../site-config.mjs';
function fakeDom(lang='en'){const entry=[],dialog=[];globalThis.document={documentElement:{lang},createElement:()=>({}),getElementById:id=>id==='checkoutEntry'?{append:x=>entry.push(x)}:{append:x=>dialog.push(x)}};globalThis.window={addEventListener(){}};return {entry,dialog}}
test('the storefront switch defaults to off and hides the cart button even if the server says checkout is open',async()=>{
 assert.equal(SELF_CHECKOUT_ENTRY,false);
 let called=false;const dom=fakeDom();
 assert.equal(await initCheckoutEntry({service:{call:async()=>{called=true;return {enabled:true}}},delay:0}),false);
 assert.equal(called,false);assert.equal(dom.entry.length,0);assert.equal(dom.dialog.length,0);
});
test('checkout button stays hidden while checkout is closed or its config cannot load',async()=>{
 for(const svc of [{call:async()=>({enabled:false})},{call:async()=>null},{call:async()=>{throw Error('down')}},{call:async()=>({enabled:'yes'})}]){const dom=fakeDom();assert.equal(await initCheckoutEntry({entry:true,service:svc,delay:0}),false);assert.equal(dom.entry.length,0);assert.equal(dom.dialog.length,0)}
});
test('checkout button joins the cart stack only when the storefront switch and the server are both on',async()=>{
 const dom=fakeDom();assert.equal(await initCheckoutEntry({entry:true,service:{call:async n=>{assert.equal(n,'config');return {enabled:true}}},delay:0}),true);
 assert.equal(dom.dialog.length,0,'button is not appended loose on the dialog');
 assert.equal(dom.entry.length,1);assert.equal(dom.entry[0].href,'checkout.html');assert.equal(dom.entry[0].className,'btn full');assert.equal(dom.entry[0].textContent,'Proceed to checkout');
 const zh=fakeDom('zh-Hant');assert.equal(await initCheckoutEntry({entry:true,service:{call:async()=>({enabled:true})},delay:0}),true);assert.equal(zh.entry[0].textContent,'前往自助下單');
});
