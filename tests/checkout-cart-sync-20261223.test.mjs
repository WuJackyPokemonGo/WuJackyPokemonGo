import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
import {createStoredList,parseCart,setCartQty,removeFromCart,removeOrdered,sameItems} from '../cart-store.mjs';
const l=(...p)=>p.map(([id,qty])=>({id,qty})),src=readFileSync(new URL('../checkout.mjs',import.meta.url),'utf8');
test('after an order only the submitted lines and quantities leave the cart',()=>{
 assert.deepEqual(removeOrdered(l(['a',1],['b',5],['c',1]),[{id:'a',qty:1,expected_price:9},{id:'b',qty:2}]),l(['b',3],['c',1]));
 assert.deepEqual(removeOrdered(l(['a',1]),[{id:'a',qty:2}]),[],'never negative');assert.deepEqual(removeOrdered([],[{id:'a',qty:1}]),[],'a line removed elsewhere does not come back');
});
test('same items ignores order but not quantity or extra lines',()=>{
 assert.ok(sameItems(l(['a',1],['b',2]),l(['b',2],['a',1])));assert.ok(!sameItems(l(['a',1]),l(['a',2])));assert.ok(!sameItems(l(['a',1]),l(['a',1],['b',1])));assert.ok(!sameItems(l(['a',1]),[]));
});
test('two tabs: a change re-reads the latest cart and touches one line',()=>{
 const m=new Map(),storage=()=>({getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v)}),tab=()=>createStoredList({storage,key:'k',parse:parseCart});
 const a=tab(),b=tab();a.update(()=>l(['x',1],['y',1]));a.read();b.update(()=>l(['x',1],['z',1]));
 assert.deepEqual(a.update(list=>setCartQty(list,'x',q=>q+1)),l(['x',2],['z',1]));assert.deepEqual(a.update(list=>removeFromCart(list,'y')),l(['x',2],['z',1]));
});
test('checkout writes the saved cart only through the shared store',()=>{
 assert.doesNotMatch(src,/localStorage\.setItem\(CART_KEY/);assert.equal((src.match(/cartStore\.update\(/g)??[]).length,2);
 assert.match(src,/if\(!stillConfirmed\(payload\)\)return;confirming=null;submitOrder\(payload\)/);assert.match(src,/watchStorage\(\[CART_KEY\],syncCart/);
});
