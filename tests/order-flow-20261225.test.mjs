// 訂單流程的異常情境：取消、登入失效、回應遺失、其他分頁的變動。不連網、沒有真實資料。
import test from 'node:test';import assert from 'node:assert/strict';
import {createCheckoutService} from '../checkout-service.mjs';
import {createMemberService} from '../member-service.mjs';
import {page,settle,ID} from './checkout-page-harness.mjs';
const mem=()=>{const m=new Map();return {getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)}};
const reply=(status,body)=>new Response(JSON.stringify(body),{status});
const made={id:ID,code:'TEST',status:'pending_review',payment_method:'bank',payment_reported:false,total:80,received:0};
const payload={request_id:ID,email:'a@example.test',items:[{id:'x',qty:1,expected_price:80}]};
const service=(answers,o={})=>{const sent=[];const s=createCheckoutService({session:o.session||mem(),token:async()=>'t1',account:()=>({id:'A',email:'a@example.test'}),...o,fetcher:async(_,{body,headers})=>{const d=JSON.parse(body);sent.push({...d,auth:headers.Authorization});const a=answers.shift();if(a==='lost')throw TypeError('network');return reply(...a)}});return {s,sent}};
const cancel=async p=>{p.$('cancelOrder').onclick();await settle()};

test('會員取消訂單：用會員身分和訂單編號，不需要查詢碼',async()=>{
 const p=await page({member:true});p.server.cancel='ok';p.server.cancelled=true;await cancel(p);
 const c=p.server.calls.find(c=>c.action==='cancel');assert.deepEqual([c?.payload.id,c?.secret],[ID,null]);assert.match(p.$('message').textContent,/訂單已取消/);assert.ok(!p.account&&!p.form);
});
for(const member of [true,false])test('取消的回應遺失：重查後照伺服器的狀態顯示・'+(member?'會員':'訪客'),async()=>{
 const p=await page({member});p.server.cancel='lost';p.server.cancelled=true;await cancel(p);assert.match(p.$('message').textContent,/訂單已取消/);assert.ok(!p.account);
 const q=await page({member});q.server.cancel='lost';await cancel(q);assert.match(q.$('message').textContent,/還沒有取消/);assert.ok(q.account);
 const r=await page({member});r.server.cancel='lost';r.server.lookup='down';await cancel(r);assert.match(r.gate.textContent,/先不要付款/);assert.ok(!r.account&&!r.form,'收款資料和回報表單都收起');
});
test('另一頁已回報付款後按取消：不能取消，畫面換成最新狀態',async()=>{const p=await page();p.server.cancel='check_order';p.server.reported=true;await cancel(p);assert.ok(p.reported&&!p.account);assert.match(p.$('message').textContent,/不能在這裡取消/)});
test('會員登入失效：請客人重新登入並給入口，回來後表單和截圖還在',async()=>{
 const p=await page({member:true});await p.fill();const before=p.values();p.server.report='session_expired';p.send();await settle();
 const link=p.made.find(e=>e.href==='account.html'&&e.target==='_blank');assert.ok(!p.gate.hidden&&!p.account&&link&&!link.hidden);assert.match(p.gate.textContent,/重新登入/);
 p.server.report='ok';p.win.fire('focus');await settle();assert.ok(p.gate.hidden&&p.form);assert.equal(p.values(),before);p.send();await settle();assert.ok(p.reported);
});
test('查詢碼開的訂單不受會員登入影響：不會叫訪客登入',async()=>{const p=await page();p.server.lookup='session_expired';p.win.fire('focus');await settle();assert.doesNotMatch(p.gate.textContent,/重新登入同一個帳號/)});
for(const [method,extra,word] of [['p8591',{p8591:{member:'1234567',payable:128}},/8591/],['payme',{overseas:{}},/LINE/]])test('切回頁面時更新狀態：'+method,async()=>{
 const p=await page({method,order:{hold_until:null,report_until:null,...extra}});assert.match(p.$('payInfo').textContent,word);const n=p.lookups();
 p.server.lookup='down';p.win.fire('focus');await settle();p.win.fire('focus');await settle();p.win.fire('focus');await settle();assert.ok(p.gate.hidden&&!p.$('result').hidden,'查不到就維持原畫面');
 p.server.lookup='ok';p.server.cancelled=true;p.win.fire('focus');await settle();assert.ok(p.lookups()>n);assert.match(p.$('orderSummary').textContent+p.$('orderStopped').textContent,/取消/);
});
test('回報被拒絕：告訴已付款的客人找官方 LINE',async()=>{const p=await page();await p.fill();p.server.report='check_order';p.send();await settle();assert.match(p.$('reportStatus').textContent,/請勿重複付款.*官方 LINE/)});
test('第一次送出就被拒絕：放開購物車；之前有結果不明的，保留原訂單',async()=>{
 for(const code of ['rate_limited','captcha_failed']){const {s}=service([[429,{error:code}]]);await assert.rejects(s.create(payload,'c'));assert.equal(s.pending,null);assert.equal(s.lastCode,'')
  const {s:t}=service(['lost',[429,{error:code}]]);await assert.rejects(t.create(payload,'c'));await assert.rejects(t.create(payload,'c'));assert.equal(t.pending.payload.request_id,ID)}
});
test('重試時內容對不上，但訂單已成立：直接打開那張；查不到才保留',async()=>{
 const {s,sent}=service(['lost',[409,{error:'conflict'}],[200,{data:made}]]);await assert.rejects(s.create(payload,'c'));assert.equal((await s.create(payload,'c')).id,ID);assert.equal(s.pending,null);assert.equal(sent[2].secret,sent[0].secret);
 const {s:t}=service(['lost',[409,{error:'conflict'}],[404,{error:'not_found'}]]);await assert.rejects(t.create(payload,'c'));await assert.rejects(t.create(payload,'c'),e=>e.code==='conflict');assert.ok(t.pending);
});
test('會員查詢與取消：沒有登入就不送出；憑證被拒絕時換一次新的再送',async()=>{
 const {s,sent}=service([],{token:async()=>null});for(const f of ['lookupMember','cancelMember','reportMember'])await assert.rejects(s[f](ID),e=>e.code==='session_expired');assert.equal(sent.length,0);
 const {s:t,sent:u}=service([[401,{error:'session_expired'}],[200,{data:made}]],{token:async stale=>stale?'t2':'t1'});assert.equal((await t.lookupMember(ID)).id,ID);assert.deepEqual(u.map(x=>x.auth),['Bearer t1','Bearer t2']);
 const {s:v,sent:w}=service([[401,{error:'session_expired'}]],{token:async()=>'t1'});await assert.rejects(v.lookupMember(ID));assert.equal(w.length,1);
});
test('同一個帳號在其他分頁重新登入：這一頁接著用；別的帳號不接，自己登出後也不接',async()=>{
 const KEY='wj_member_session_v1',login=(id,n)=>JSON.stringify({access_token:n,refresh_token:'r'+n,expires_at:9e15,user:{id}}),storage=mem();storage.setItem(KEY,login('A','a1'));
 const m=createMemberService({storage,fetcher:async()=>reply(400,{error:'invalid_grant'})});assert.equal(await m.token(),'a1');
 storage.setItem(KEY,login('A','a2'));assert.equal(await m.token('a1'),'a2');
 await assert.rejects(m.token('a2'),e=>e.code==='session_expired');assert.equal(await m.token(),null);
 storage.setItem(KEY,login('B','b1'));assert.equal(await m.token(),null);assert.ok(storage.getItem(KEY),'不動別人的登入');
 storage.setItem(KEY,login('A','a3'));assert.equal(await m.token(),'a3');await m.signOut();storage.setItem(KEY,login('A','a4'));assert.equal(await m.token(),null);
});
test('8591 保留期限到了，頁面一直開著也會更新成最新狀態',async()=>{const until=Date.parse('2026-12-22T04:02:00Z');const p=await page({method:'p8591',order:{hold_until:new Date(until).toISOString(),report_until:null,p8591:{member:'1234567',payable:128,store_until:new Date(until).toISOString()}}});
 await p.pass(60);assert.equal(p.lookups(),0,'期限前不重複查');p.server.cancelled=true;await p.pass(100);assert.ok(p.lookups()>=1);assert.match(p.$('orderSummary').textContent,/取消/)});
