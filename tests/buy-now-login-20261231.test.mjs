// 立即購買時先去登入：回來仍是那一件，不會變成結帳整個購物車。實際流程見 scripts/buy-now-login-check.cjs。
import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
import {signInURL,checkoutURL,wantsCheckout} from '../signin-return.mjs';const src=f=>readFileSync(new URL('../'+f,import.meta.url),'utf8');
test('去登入、登入後回結帳：立即購買和語言都帶著；一般購物車照舊',()=>{
 assert.equal(signInURL(''),'account.html?next=checkout');assert.equal(checkoutURL('?next=checkout'),'checkout.html');
 assert.equal(signInURL('?buy=now'),'account.html?next=checkout&buy=now');assert.equal(checkoutURL('?next=checkout&buy=now'),'checkout.html?buy=now');
 for(const l of ['zh','en','ja','pt']){assert.equal(signInURL('?buy=now&lang='+l),'account.html?next=checkout&buy=now&lang='+l);assert.equal(checkoutURL(`?next=checkout&buy=now&lang=${l}`),'checkout.html?buy=now&lang='+l)}
 assert.equal(checkoutURL('?next=checkout&lang=en'),'checkout.html?lang=en')});
test('只認固定的值：奇怪的 next、buy、lang 都忽略，永遠只會到本站的結帳頁',()=>{
 for(const v of ['1','NOW','now2','//evil.test','https://evil.test','javascript:alert(1)',''])for(const f of [signInURL,checkoutURL])assert.doesNotMatch(f('?next=checkout&buy='+encodeURIComponent(v)),/buy|evil|script:/,v);
 for(const v of ['xx','//evil.test','en&next=x','"><b>'])assert.equal(checkoutURL('?next=checkout&buy=now&lang='+encodeURIComponent(v)),'checkout.html?buy=now');
 assert.equal(wantsCheckout('?next=checkout'),true);for(const v of ['https://evil.test','//evil.test','checkout.html','CHECKOUT','','account'])assert.equal(wantsCheckout('?next='+encodeURIComponent(v)),false,v);
 assert.equal(signInURL('?order=x&src=y&next=z'),'account.html?next=checkout')});
test('結帳頁和會員頁沒有另外寫死的登入往返網址',()=>{const c=src('checkout.mjs'),a=src('account.mjs');assert.doesNotMatch(c,/location\.href='account\.html/);assert.doesNotMatch(a,/location\.href='checkout\.html/);assert.equal(a.match(/checkoutURL\(location\.search\)/g)?.length,1)});
