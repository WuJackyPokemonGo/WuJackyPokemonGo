// 結帳頁載入途中登入失效、登出或換帳號：載入完聯絡資料與付款方式要在，看不到前一位會員的資料。訂單收起時，上方訊息也一起收。不連網、沒有真實資料。
import test from 'node:test';import assert from 'node:assert/strict';
import {page,settle} from './checkout-page-harness.mjs';
const contact={contact:{line_name:'甲會員',line_id:'line-a',email:'buyer@example.test'}},FIELDS=['line_name','line_id','email','fb_name'];
const usable=(p,when)=>{const c=p.$('contactCard');assert.ok(!c.hidden&&!c.classList.contains('put-away')&&!c.classList.contains('booting'),when+'：聯絡卡不見了');assert.ok(!p.$('orderForm').hidden&&!p.$('submit').hidden,when+'：表單或送出鍵不見了');assert.ok(p.$('twMethods').children.length>0,when+'：沒有付款方式');assert.match(p.$('terms').textContent,/測試/,when+'：沒有條款')};
const clean=(p,when)=>{assert.ok(p.$('memberBar').hidden,when+'：會員列還在');assert.deepEqual(FIELDS.map(k=>p.$('orderForm')[k].value),['','','',''],when+'：前一位會員的資料還在');assert.ok(p.$('result').hidden)};
const release=async(p,list,key)=>{p.server[key]=null;list.forEach(f=>f());await p.ready()};
for(const guest of [true,false])for(const [how,id] of [['登入失效或登出',null],['換帳號','B']]){
 const label=`${guest?'開放':'不開放'}訪客・載入途中${how}`;
 test(label+'：載入完就能用，不必切換分頁；登入回來說明要重新整理',async()=>{const configHeld=[],p=await page({member:true,shop:true,wanted:false,guest,configHeld});assert.equal(configHeld.length,1);
  p.signAs(id);assert.ok(p.$('memberBar').hidden);await release(p,configHeld,'configHeld');usable(p,'載入完');clean(p,'載入完');assert.equal(p.$('contactCard').classList.contains('guest-view'),!guest,'不開放訪客時和一般未登入的客人看到的一樣');
  if(id)assert.match(p.$('signInText').textContent,/重新整理/);for(const l of ['en','zh'])p.speak(l);usable(p,'切換語言');clean(p,'切換語言');
  p.signAs('A');await settle();usable(p,'登入回來');assert.ok(!p.$('signInNotice').hidden);assert.match(p.$('signInText').textContent,/你已經登入會員。重新整理/);
  p.signAs(null);await settle();usable(p,'又登出');assert.doesNotMatch(p.$('signInText').textContent,/你已經登入/)});
 test(label+'又換回來：照常顯示會員資料',async()=>{const configHeld=[],p=await page({member:true,shop:true,wanted:false,guest,configHeld});p.signAs(id);p.signAs('A');await release(p,configHeld,'configHeld');usable(p,'換回來');assert.ok(!p.$('memberBar').hidden);assert.equal(p.$('orderForm').email.value,'buyer@example.test')});
 test(label+'，而且載入失敗：說明載入失敗，看不到會員資料',async()=>{const configHeld=[],p=await page({member:true,shop:true,wanted:false,guest,configHeld,failConfig:true});p.signAs(id);await release(p,configHeld,'configHeld');clean(p,'載入失敗');assert.ok(!p.$('message').hidden&&p.$('message').textContent.length>5);assert.ok(p.$('submit').disabled);p.signAs('A');await settle();assert.ok(!p.$('memberBar').hidden)});
}
test('會員資料讀到之後才換人（還在讀訂單）：收起；登入回來就恢復',async()=>{const held=[],p=await page({member:true,held,order:contact});p.signAs('B');await release(p,held,'held');assert.ok(p.$('contactCard').classList.contains('put-away')&&p.$('memberBar').hidden&&p.$('result').hidden);p.signAs('A');await settle();assert.ok(!p.$('contactCard').classList.contains('put-away')&&!p.$('memberBar').hidden&&!p.$('result').hidden)});
for(const [how,id] of [['換帳號','B'],['登出',null]])for(const method of ['bank','p8591'])test(`${method}・剛下單完按更新，途中${how}：上方訊息跟著收起，換回來再顯示`,async()=>{
 const p=await page({member:true,shop:true,wanted:false,method,order:method==='p8591'?{...contact,hold_until:null,report_until:null,p8591:{member:'1234567',payable:128}}:contact});await p.place();await settle();const said=p.$('message').textContent;assert.ok(!p.$('message').hidden&&said);if(method==='p8591')assert.match(said,/128/);
 const held=p.server.held=[];p.$('refreshOrder').onclick();await settle();p.signAs(id);assert.ok(p.$('message').hidden,'一換人就要收');p.speak('en');assert.ok(p.$('message').hidden,'切換語言');p.speak('zh');p.signAs('A');await release(p,held,'held');assert.ok(!p.$('message').hidden&&p.$('message').textContent,'沒有恢復')});
test('還沒下單時的錯誤訊息：下單途中換人也照常顯示',async()=>{const p=await page({member:true,shop:true,wanted:false}),held=p.server.held=[];p.server.create='closed';await p.place();p.signAs('B');await release(p,held,'held');assert.ok(!p.$('message').hidden);assert.ok(p.$('message').textContent.length>5)});
