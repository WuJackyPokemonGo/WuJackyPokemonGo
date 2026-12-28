// 會員中心「我的折扣」的顯示規則。實際畫面見 scripts/member-discounts-check.cjs。
import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
import {ownDiscounts,usable,nextExpiry,discountAmount,discountNote} from '../member-discounts.mjs';
const T=Date.parse('2026-12-29T00:00:00Z'),d=(o={})=>({id:'a',kind:'fixed',value:100,expires_at:null,...o}),cfg=personal=>({discounts:{site:null,personal}});
test('資料庫沒有折扣功能、沒有折扣是空清單；內容看不懂就丟錯誤，不當成沒有折扣',()=>{assert.deepEqual(ownDiscounts({}),[]);assert.deepEqual(ownDiscounts(cfg([])),[]);for(const bad of [null,undefined,'x',{discounts:{}},{discounts:{personal:null}},cfg([d({kind:'x'})]),cfg([d({value:0})]),cfg([d({value:'9'})]),cfg([d({expires_at:'明天'})]),cfg([null])])assert.throws(()=>ownDiscounts(bad),JSON.stringify(bad))});
test('只留顯示要用的欄位：就算伺服器多給原因也不會帶進畫面',()=>{assert.deepEqual(ownDiscounts(cfg([d({reason:'內部原因',order_id:'x'})])),[d()])});
test('過期的不列；下一張到期的時間',()=>{const list=ownDiscounts(cfg([d(),d({id:'b',expires_at:'2026-12-29T00:00:00Z'}),d({id:'c',expires_at:'2026-12-29T00:00:01Z'})]));assert.deepEqual(usable(list,T).map(x=>x.id),['a','c']);assert.equal(nextExpiry(list,T),T+1000);assert.equal(nextExpiry(list,T+1000),null)});
test('折多少：打折用台灣說法；中英文',()=>{assert.deepEqual(discountAmount(d({kind:'percent',value:5})),['95 折','5% off']);assert.deepEqual(discountAmount(d({kind:'percent',value:10})),['9 折','10% off']);assert.deepEqual(discountAmount(d({value:1200})),['折 NT$ 1,200','NT$ 1,200 off']);
 for(const n of [1,2]){assert.match(discountNote(n)[0],/^結帳自動套用，.*限用一次/);assert.match(discountNote(n)[0],/海外付款以報價為準/)}assert.match(discountNote(2)[0],/折最多的一張/)});
test('不新增 SQL、不新增後台函式呼叫：只用現有的結帳設定',()=>{const js=readFileSync(new URL('../account.mjs',import.meta.url),'utf8');assert.doesNotMatch(js,/admin_discounts|member_discounts|reason/)});
