// 會員訂單頁：換帳號或登出後，切換語言、跨過付款期限、晚到的回應，都不能讓原本會員的資料回來。不連網、沒有真實資料。
import test from 'node:test';import assert from 'node:assert/strict';
import {page,settle,CODE} from './checkout-page-harness.mjs';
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

// 所有會讓核對提早返回的情況：商品目錄讀不到、開頁途中、操作進行中。
for(const method of ['bank','p8591'])for(const [how,id] of [['換帳號','B'],['登出',null]]){
 const start=o=>page({member:true,method,...o,order:contact}),seen=p=>!p.$('result').hidden&&p.gate.hidden&&!p.$('contactCard').classList.contains('put-away');
 const away=(p,when)=>assert.ok(p.$('result').hidden&&!p.gate.hidden&&p.$('contactCard').classList.contains('put-away')&&p.$('memberBar').hidden,when);
 test(`${method}・商品目錄讀不到、訂單看得到時${how}：收起，登入回來就恢復`,async()=>{const p=await start({catalog:false});assert.ok(seen(p));p.signAs(id);await settle();away(p,'沒有收起');p.win.fire('focus');await settle();away(p,'重新取得焦點又打開');p.signAs('A');await settle();assert.ok(seen(p)&&!p.$('memberBar').hidden,'沒有恢復')});
 test(`${method}・開頁途中${how}：載入完不顯示前一位的訂單`,async()=>{const p=await start({held:[]});assert.equal(p.server.held.length,1);p.signAs(id);assert.ok(p.$('memberBar').hidden,'開頁途中會員列還在');p.server.held.forEach(f=>f());p.server.held=null;await settle();away(p,'載入完打開了')});
 test(`${method}・按「更新」還沒回來時${how}：立刻收起，晚到也不打開；換回來就恢復`,async()=>{const p=await start();p.server.held=[];const done=p.$('refreshOrder').onclick();await settle();p.signAs(id);assert.ok(p.$('result').hidden&&p.$('contactCard').classList.contains('put-away')&&p.$('memberBar').hidden,'沒有立刻收起');p.server.held.forEach(f=>f());p.server.held=null;await done;await settle();away(p,'晚到的回應打開了');p.signAs('A');await settle();assert.ok(seen(p),'沒有恢復')});
}
test('更新途中登出又登入回來：結束後照常顯示',async()=>{const p=await open();p.server.held=[];const done=p.$('refreshOrder').onclick();await settle();p.signAs(null);p.signAs('A');p.server.held.forEach(f=>f());p.server.held=null;await done;await settle();assert.ok(p.account&&p.gate.hidden&&!p.$('memberBar').hidden)});
test('目錄和訂單都讀不到時登出：會員列（Email）收起',async()=>{const p=await page({member:true,wanted:false,catalog:false,order:contact});assert.ok(!p.$('memberBar').hidden);p.signAs(null);await settle();assert.ok(p.$('memberBar').hidden)});
test('會員用查詢碼看訂單，重查還在路上時另一頁登出：查到就恢復，不會停在確認中',async()=>{
 const p=await page({member:true,wanted:false,order:contact});p.$('lookupCode').value=CODE;p.$('lookupForm').onsubmit({preventDefault(){}});await settle();assert.ok(p.account);
 p.server.held=[];p.win.fire('focus');await settle();assert.equal(p.server.held.length,1);p.signAs(null);await settle();p.server.held.forEach(f=>f());p.server.held=null;await settle();assert.ok(p.gate.hidden&&p.account,p.gate.children[0].textContent)});
test('瀏覽器封鎖網站資料：說明原因並給官方 LINE，不停在載入中',async()=>{const p=await page({member:true,storage:false,order:contact});
 assert.ok(!p.$('contactCard').classList.contains('booting'));assert.match(p.$('signInText').textContent,/封鎖了網站資料.*官方 LINE/);assert.ok(!p.$('signInNotice').hidden);assert.match(p.$('signInLink').href,/^https:\/\/lin\.ee\//);assert.doesNotMatch(p.$('items').textContent,/正在載入/)});
test('只封鎖 sessionStorage：同樣說明原因並給官方 LINE',async()=>{for(const member of [true,false]){const p=await page({member,shop:true,storage:'session'});
 assert.ok(!p.$('contactCard').classList.contains('booting')&&p.$('contactCard').classList.contains('put-away'));assert.match(p.$('signInText').textContent,/封鎖了網站資料.*官方 LINE/);assert.ok(!p.$('signInNotice').hidden);assert.match(p.$('signInLink').href,/^https:\/\/lin\.ee\//);assert.ok(p.$('submit').disabled);assert.doesNotMatch(p.$('items').textContent,/正在載入/)}});
