// 會員訂單頁：換帳號或登出後，切換語言、跨過付款期限、晚到的回應，都不能讓原本會員的資料回來。不連網、沒有真實資料。
import test from 'node:test';import assert from 'node:assert/strict';
import {page,settle} from './checkout-page-harness.mjs';
const contact={contact:{line_name:'甲會員',line_id:'line-a',email:'buyer@example.test'}};
const hidden=(p,when)=>{assert.ok(p.$('contactCard').classList.contains('put-away'),when+'：聯絡卡回來了');assert.ok(p.$('memberBar').hidden,when+'：會員列回來了');assert.ok(p.$('result').hidden&&!p.gate.hidden&&!p.account&&!p.form,when+'：訂單回來了')};
const open=async(o={})=>{const p=await page({member:true,...o,order:{...contact,...o.order}});assert.ok(p.account&&!p.$('contactCard').classList.contains('put-away')&&!p.$('memberBar').hidden);assert.match(p.$('contactList').textContent,/line-a/);return p};
const soon={hold_until:new Date(Date.parse('2026-12-22T04:00:00Z')+2e4).toISOString()};
for(const [how,id] of [['換帳號','B'],['登出',null]]){
 test(how+'：切換語言後仍收起，登入回來就恢復',async()=>{const p=await open();p.signAs(id);await settle();hidden(p,'一開始');for(const l of ['en','zh'])p.speak(l),hidden(p,'切換語言');p.signAs('A');await settle();assert.ok(p.account&&!p.$('contactCard').classList.contains('put-away')&&!p.$('memberBar').hidden,'沒有恢復')});
 test(how+'：跨過付款期限，再切換語言，仍收起',async()=>{const p=await open({order:soon});p.signAs(id);await settle();await p.pass(30);hidden(p,'跨過期限');p.speak('en');hidden(p,'跨過期限再切換語言')});
 test(how+'：還在路上的查詢晚到，仍收起',async()=>{const p=await open();p.server.held=[];p.win.fire('focus');await settle();assert.equal(p.server.held.length,1);p.signAs(id);await settle();p.server.held.forEach(f=>f());p.server.held=null;await settle();hidden(p,'晚到的回應');p.speak('en');hidden(p,'再切換語言')});
}
test('登入過期（人沒變）：收起後切換語言，會員列和聯絡卡都不回來',async()=>{const p=await open();p.server.lookup='session_expired';p.win.fire('focus');await settle();hidden(p,'過期');p.speak('en');hidden(p,'切換語言')});
test('訪客用查詢碼開的訂單不受登入狀態影響',async()=>{const p=await page({order:contact});assert.ok(p.account);p.speak('en');assert.ok(p.account&&!p.$('contactCard').classList.contains('put-away'))});
