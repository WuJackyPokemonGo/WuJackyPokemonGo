// 打開既有訂單（查詢碼、我的訂單 ?order=）要停在「訂單與付款資訊」；剛下單、自動重查、換語言都不可以再捲動。
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {page,settle,CODE} from './checkout-page-harness.mjs';
const src=readFileSync(new URL('../checkout.mjs',import.meta.url),'utf8');
const count=p=>{const c={n:0};p.$('result').scrollIntoView=o=>{c.n++;c.block=o.block};return c};
test('查詢碼打開訂單：捲到訂單資訊一次；之後自動重查和換語言不再捲動',async()=>{
 for(const order of [null,{payment_reported:true},{status:'cancelled'},{payment_method:'p8591',p8591:{},hold_until:null},{payment_method:'wise',overseas:{},hold_until:null}]){
  const p=await page({order}),c=count(p);p.$('lookupCode').value=CODE;p.$('lookupForm').onsubmit({preventDefault(){}});await settle();
  assert.equal(c.n,1);assert.equal(c.block,'start');
  p.show('hidden');p.show('visible');await settle();await p.pass(60);p.$('language').onchange();await settle();
  assert.equal(c.n,1,'只有打開訂單時捲動');
 }
});
test('查不到訂單：不捲動',async()=>{
 const p=await page(),c=count(p);p.server.lookup='not_found';p.$('lookupForm').onsubmit({preventDefault(){}});await settle();assert.equal(c.n,0);
});
test('只有三個入口會捲動：查詢碼、訪客回到剛才的訂單、頁面載入時已有訂單；下單流程不變',()=>{
 assert.equal(src.split('showOrder()').length-1,4,'一個定義、三個呼叫');
 assert.match(src,/removeAttribute\('aria-busy'\);if\(current\)showOrder\(\);/);
 const place=src.slice(src.indexOf('function submitOrder('));assert.doesNotMatch(place.slice(0,place.indexOf('\n')),/showOrder/);
});
