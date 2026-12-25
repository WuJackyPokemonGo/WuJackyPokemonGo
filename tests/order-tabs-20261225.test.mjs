// 取消結果不明、兩個分頁同時送出、回應缺少訂單內容。不連網、沒有真實資料。實際操作見 scripts/order-flow-check.cjs。
import test from 'node:test';import assert from 'node:assert/strict';
import {createCheckoutService,OTHER_METHODS} from '../checkout-service.mjs';
import {createMemberService} from '../member-service.mjs';
import {page,settle,ID} from './checkout-page-harness.mjs';
const mem=(o={})=>{const m=new Map(Object.entries(o));return {getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k),m}};
const PENDING='wj_checkout_pending_v1',payload={request_id:ID,email:'a@example.test',items:[{id:'x',qty:1,expected_price:80}]};
const whole={id:ID,code:'T',status:'pending_review',payment_method:'bank',payment_reported:false,total:80,received:0,hold_until:'2026-12-22T05:00:00Z',report_until:null,payment:{bank_account:'0'}};
const press=async p=>{p.$('cancelOrder').onclick();await settle()};

for(const member of [true,false])for(const method of ['bank','cardless','cardless2','linepay','p8591',...OTHER_METHODS.map(m=>m[0])])test(`取消和重查都斷線：付款資訊、回報表單、取消鍵都收起，查到才恢復・${method}・${member?'會員':'訪客'}`,async()=>{
 const site=['bank','cardless','cardless2','linepay'].includes(method),p=await page({member,method,order:site?null:{hold_until:null,report_until:null,...(method==='p8591'?{p8591:{member:'1234567',payable:128}}:{overseas:{}})}});
 p.server.cancel='hang';p.$('cancelOrder').onclick();assert.ok(p.$('result').hidden&&!p.gate.hidden,'一按就收起');assert.match(p.gate.textContent,/正在確認取消/);
 const q=await page({member,method,order:site?null:{hold_until:null,report_until:null,...(method==='p8591'?{p8591:{member:'1234567',payable:128}}:{overseas:{}})}});
 q.server.cancel='lost';q.server.lookup='down';await press(q);assert.ok(q.$('result').hidden&&!q.gate.hidden&&!q.retry.hidden);assert.match(q.gate.textContent,/不能確認訂單是否已取消.*請先不要付款/);assert.ok(q.gate.children.some(e=>/check-help/.test(e.className)));
 q.win.fire('focus');await settle();assert.ok(q.$('result').hidden,'還查不到就維持收起');
 q.server.lookup='ok';q.retry.onclick();await settle();assert.ok(q.gate.hidden&&!q.$('result').hidden);assert.match(q.$('message').textContent,/還沒有取消/);
});
for(const [name,data] of [['空物件',{}],['null',null],['編號不完整',{id:ID.slice(0,8)}],['別張訂單',{...whole,id:ID.replace('1','2')}],['只有編號',{id:ID}],['沒有回報狀態',{...whole,payment_reported:undefined}],['沒有收款資料',{...whole,payment:null}]])test('伺服器說成功但內容不完整（'+name+'）：先查原訂單，查不到就保留原單',async()=>{
 const run=lookup=>{const session=mem(),sent=[];const s=createCheckoutService({session,token:async()=>null,fetcher:async(_,{body})=>{const d=JSON.parse(typeof body==='string'?body:body.get('request'));sent.push(d);return Response.json({data:d.action==='create'||!lookup?data:whole})}});return {s,sent,session}};
 const a=run(true);assert.deepEqual(await a.s.create(payload,'c'),whole);assert.equal(a.s.pending,null);assert.deepEqual(a.sent.map(d=>d.action),['create','lookup']);assert.equal(a.sent[1].secret,a.sent[0].secret);
 const b=run(false);await assert.rejects(b.s.create(payload,'c'),{code:'unknown'});assert.equal(b.s.pending.payload.request_id,ID);assert.ok(b.session.getItem(PENDING)&&b.s.lastCode.startsWith(ID));
 const code=ID+'.'+'a'.repeat(64);for(const send of [()=>b.s.lookup(code),()=>b.s.cancel(code),()=>b.s.report(code,{},[])])await assert.rejects(send(),{code:'unknown'});
});
test('沒有身分的舊紀錄：先查；沒有成立又不知道是誰的，就不送',async()=>{
 const old=()=>mem({[PENDING]:JSON.stringify({payload,secret:'a'.repeat(64)})}),run=(who,replies)=>{const sent=[],session=old();return {session,sent,s:createCheckoutService({session,account:()=>who,token:async()=>who?'t':null,fetcher:async(_,{body})=>{sent.push(JSON.parse(body).action);const [status,b]=replies.shift();return Response.json(b,{status})}})}},none=[404,{error:'not_found'}],ok=[200,{data:whole}];
 const a=run(null,[ok]);assert.equal((await a.s.create(payload,'c')).id,ID);assert.deepEqual(a.sent,['lookup']);
 const b=run(null,[none]);await assert.rejects(b.s.create(payload,'c'),{code:'not_placed'});assert.deepEqual(b.sent,['lookup']);assert.equal(b.s.pending,null);
 const c=run({id:'A',email:'a@example.test'},[none,ok]);await c.s.create(payload,'c');assert.deepEqual(c.sent,['lookup','create']);
 const d=run(null,[[503,{error:'unavailable'}]]);await assert.rejects(d.s.create(payload,'c'),{code:'unknown'});assert.ok(d.s.pending);
});
test('登入還沒過期時別的分頁換了人：舊憑證不再使用，換回來就接著用',async()=>{
 const KEY='wj_member_session_v1',login=id=>JSON.stringify({access_token:'t'+id,refresh_token:'r'+id,expires_at:9e15,user:{id}}),storage=mem({[KEY]:login('A')}),m=createMemberService({storage,fetcher:async()=>assert.fail('不該連線')});
 assert.equal(await m.token(),'tA');storage.setItem(KEY,login('B'));await assert.rejects(m.token(),{code:'session_expired'});assert.equal(m.check(),null);assert.equal(m.storedUser,'B');storage.setItem(KEY,login('A'));assert.equal(m.check(),'A');assert.equal(await m.token(),'tA');
});

// 兩個分頁的鎖
const {createOrderLock,LOCK_KEY,LEFT_MS,ALIVE_MS}=await import('../order-lock.mjs').catch(()=>({}));
const webLocks=()=>{const held=new Map(),queue=new Map();const next=n=>{const q=queue.get(n)||[];if(held.has(n)||!q.length)return;const f=q.shift();held.set(n,1);Promise.resolve().then(f).finally(()=>{held.delete(n);next(n)})};
 return {held,request:(n,o,f)=>new Promise((ok,no)=>{f??=o;queue.set(n,[...(queue.get(n)||[]),()=>Promise.resolve().then(f).then(ok,no)]);next(n)}),query:async()=>({held:[...held.keys()].map(name=>({name}))})}};
for(const native of [true,false])test('同一份購物車一次只有一頁能送出・'+(native?'有 Web Locks':'沒有 Web Locks'),async()=>{
 const time={now:1e12},local=mem(),locks=native?webLocks():undefined,tab=()=>createOrderLock({locks,local:()=>local,session:(s=>()=>s)(mem()),now:()=>time.now,wait:()=>new Promise(r=>setTimeout(r,5)),every:()=>1,stop(){}});
 const cart={key:'cart',who:'user-a'},a=tab(),b=tab();
 assert.deepEqual((await Promise.all([a.acquire(cart),b.acquire(cart)])).sort(),['busy','ok']);
 const [won,lost]=a.held?[a,b]:[b,a];assert.equal(await lost.acquire(cart),'busy');assert.equal(await lost.acquire({key:'cart',who:null}),'busy','訪客分不出是不是同一個人');
 const other=tab();assert.equal(await other.acquire({key:'cart',who:'user-b'}),'ok','別的會員不受影響');other.release();const buy=tab();assert.equal(await buy.acquire({key:'buy:x',who:'user-a',stamp:1}),'ok','立即購買是另一次購買');buy.release(true);await settle();
 assert.doesNotMatch(local.getItem(LOCK_KEY),/user-a/);assert.equal(await tab().acquire({key:'buy:x',who:'user-a',stamp:1}),'done','複製的分頁');const again=tab();assert.equal(await again.acquire({key:'buy:x',who:'user-a',stamp:2}),'ok','重新選一次可以再買');again.release();await settle();
 won.release(true);await settle();assert.equal(await lost.acquire(cart),'ok','前一張確認完就能再下單');
 // 分頁當掉：鎖放開（或停止報到）後先提醒一次，客人確定或過一段時間就能下單
 if(native)locks.held.clear();time.now+=ALIVE_MS+1;const c=tab();assert.equal(await c.acquire(cart),'left');assert.equal(await c.acquire({...cart,force:true}),'ok');c.release();await settle();
 const d=tab();await d.acquire(cart);if(native)locks.held.clear();time.now+=LEFT_MS+1;assert.equal(await tab().acquire(cart),'ok');
});
test('localStorage 不能用、也沒有 Web Locks：照常下單，不會卡住',async()=>{const no=()=>{throw Error('blocked')},l=createOrderLock({local:no,session:no,every:()=>1,stop(){}});assert.equal(await l.acquire({key:'cart'}),'ok');l.keep({});l.release()});

test('重試時被說太頻繁：先查原訂單，成立就用那張；確定沒有才放開；查不到結果就保留',async()=>{
 const run=async replies=>{const sent=[],session=mem(),s=createCheckoutService({session,token:async()=>null,fetcher:async(_,{body})=>{sent.push(JSON.parse(body).action);const [status,b]=replies.shift();return Response.json(b,{status})}});await assert.rejects(s.create(payload,'c'));assert.ok(s.pending);const out=await s.create(payload,'c').catch(e=>e);return {s,sent,out}};
 const lost=[503,{error:'unavailable'}],limited=[429,{error:'rate_limited'}];
 const a=await run([lost,limited,[200,{data:whole}]]);assert.equal(a.out.id,ID);assert.equal(a.s.pending,null);assert.deepEqual(a.sent,['create','create','lookup']);
 const b=await run([lost,limited,[404,{error:'not_found'}]]);assert.equal(b.out.code,'rate_limited');assert.equal(b.s.pending,null,'沒有成立就放開');
 const c=await run([lost,limited,lost]);assert.equal(c.out.code,'rate_limited');assert.ok(c.s.pending,'不確定就保留');
});
test('同一張訂單只扣一次購物車；別張訂單照常扣；不能存就照舊',async()=>{
 const {firstClear,CLEARED_KEY}=await import('../cart-store.mjs'),s=mem();assert.equal(firstClear(()=>s,'a'),true);assert.equal(firstClear(()=>s,'a'),false);assert.equal(firstClear(()=>s,'b'),true);
 for(let i=0;i<30;i++)firstClear(()=>s,'n'+i);assert.equal(JSON.parse(s.getItem(CLEARED_KEY)).length,20);assert.equal(firstClear(()=>{throw Error('blocked')},'a'),true);
});
test('關掉的分頁留下的提醒保留 2 小時',()=>assert.equal(LEFT_MS,2*60*60*1000));
