// 會員按了更新、取消、回報、下單，結果還沒回來時，另一個分頁換帳號或登出：
// 切換語言、跨過付款期限、回到頁面、重新連線，都不能讓原本會員的訂單、聯絡資料、會員列回來。不連網、沒有真實資料。
import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
import {page,settle,T0} from './checkout-page-harness.mjs';
const contact={contact:{line_name:'甲會員',line_id:'line-a',email:'buyer@example.test'}},SITE=['bank','linepay','cardless','cardless2'],METHODS=[...SITE,'p8591','wise'];
const details=method=>({...contact,...(SITE.includes(method)?{hold_until:new Date(T0+2e4).toISOString()}:{hold_until:null,report_until:null,...(method==='p8591'?{p8591:{member:'1234567',payable:128}}:{overseas:{}})})});
const closed=(p,when)=>{assert.ok(p.$('result').hidden,when+'：訂單回來了');assert.ok(p.$('memberBar').hidden,when+'：會員列回來了');assert.ok(p.$('contactCard').classList.contains('put-away'),when+'：聯絡卡回來了')};
const seen=p=>!p.$('result').hidden&&p.gate.hidden&&!p.$('memberBar').hidden&&!p.$('contactCard').classList.contains('put-away');
const ACTIONS={更新:p=>p.$('refreshOrder').onclick(),取消:p=>p.$('cancelOrder').onclick(),回報:async p=>{await p.fill();p.send()},下單:p=>p.place()};
const redraw=async(p,when)=>{for(const l of ['en','zh']){p.speak(l);closed(p,when+'切換語言 '+l)}
 await p.pass(30);closed(p,when+'跨過期限');p.show('hidden');p.show('visible');closed(p,when+'回到頁面');p.win.fire('online');p.win.fire('pageshow',{persisted:true});await settle();closed(p,when+'重新連線、返回快取');p.speak('en');closed(p,when+'回到頁面後切換語言')};
const release=async(p,held)=>{p.server.held=null;held.forEach(f=>f());await settle();await settle()};
for(const method of METHODS)for(const [name,act] of Object.entries(ACTIONS)){if(name==='回報'&&!SITE.includes(method))continue;/* 8591 和海外單不用回報 */
 for(const [how,id] of [['換帳號','B'],['登出',null]])for(const result of name==='更新'?['ok']:['ok','refused'])test(`${method}・${name}途中${how}・${result==='ok'?'成功':'被拒絕'}：重畫都維持收起，換回來才顯示`,async()=>{
  const shop=name==='下單',p=await page({member:true,method,shop,wanted:!shop,order:details(method)});if(!shop)assert.ok(seen(p),'一開始要看得到');
  const held=p.server.held=[];if(result!=='ok')p.server[{取消:'cancel',回報:'report',下單:'create'}[name]]=shop?'closed':'check_order';
  act(p);await settle();await settle();assert.equal(held.length,1,'要有一個還沒回來的請求');
  p.signAs(id);closed(p,'一換人');await redraw(p,'結果回來前');await release(p,held);closed(p,'結果回來');await redraw(p,'結果回來後');
  p.signAs('A');await settle();await settle();
  if(shop&&result!=='ok'){assert.ok(!p.$('contactCard').classList.contains('put-away')&&!p.$('memberBar').hidden,'沒有恢復');return}
  assert.ok(seen(p),'換回來沒有恢復');assert.match(p.$('contactList').textContent,/line-a/);assert.ok(p.$('payInfo').textContent.length>5,'沒有付款說明')});
}
for(const method of ['bank','p8591'])test(`${method}・更新途中換帳號，期限內換回來：付款資訊照樣顯示`,async()=>{const p=await page({member:true,method,order:details(method)}),held=p.server.held=[];p.$('refreshOrder').onclick();await settle();p.signAs('B');p.speak('en');closed(p,'切換語言');await release(p,held);p.signAs('A');await settle();assert.ok(seen(p));if(method==='bank')assert.ok(p.account)});
for(const [name,act] of Object.entries(ACTIONS))test(`訪客・${name}途中另一頁有人登入：不受影響`,async()=>{const shop=name==='下單',p=await page({shop,order:contact}),held=p.server.held=[];act(p);await settle();p.signAs('B');p.speak('en');await release(p,held);assert.ok(!p.$('result').hidden&&!p.$('contactCard').classList.contains('put-away'));if(shop)assert.ok(!p.$('codeBox').hidden&&p.$('privateCode').value)});
test('開頁途中換帳號：會員資料晚到，會員列（Email）不回來',async()=>{const held=[],p=await page({member:true,held,order:contact});assert.equal(held.length,1);p.signAs('B');closed(p,'開頁途中');p.speak('en');closed(p,'切換語言');await release(p,held);closed(p,'載入完')});
test('會員資料只從同一個判斷打開',()=>{const js=readFileSync(new URL('../checkout.mjs',import.meta.url),'utf8'),body=js.replace(/function reveal\([\s\S]*?\n\}?.*memberBar'\)\.hidden=false\}\n/,'').replace(/function earlyLayout[\s\S]*?guestView\(true\)/,'');assert.notEqual(body.length,js.length);
 assert.doesNotMatch(body,/\$\('memberBar'\)\.hidden=(?!true)/);assert.doesNotMatch(body,/classList\.(remove|toggle)\('put-away'/);assert.deepEqual(body.match(/\$\('result'\)\.hidden=[^;]*/g),["$('result').hidden=blocked||withheld()"])});
