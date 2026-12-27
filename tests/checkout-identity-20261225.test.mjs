// 下單身分：會員送出的單只能用同一個帳號重試；上一張訂單的查詢碼要等新訂單成立才換掉。
// 實際操作見 scripts/checkout-identity-check.cjs。
import test from 'node:test';
import assert from 'node:assert/strict';
import {createCheckoutService} from '../checkout-service.mjs';
import {createMemberService,MemberError} from '../member-service.mjs';
const memory=(o={})=>{const m=new Map(Object.entries(o));return {getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k),m}};
const uuid=n=>`${String(n).repeat(8)}-1111-4111-8111-111111111111`,CODE='wj_checkout_code_v1',PENDING='wj_checkout_pending_v1';
const payload=n=>({request_id:uuid(n),email:'a@example.test',items:[{id:'p',qty:2,expected_price:100}]});
const A={id:'A',email:'a@example.test'},B={id:'B',email:'b@example.test'};
// who：目前登入的人；reply：伺服器怎麼回
function setup({who=A,session=memory(),reply=()=>Response.json({data:made(1)})}={}){const st={who,reply,token:()=>st.who?'token-'+st.who.id:null},calls=[];
 const make=()=>createCheckoutService({session,local:memory(),account:()=>st.who,token:async()=>st.token(),
  fetcher:async(_,o)=>{const body=JSON.parse(o.body);calls.push({...body,auth:o.headers.Authorization??null});return st.reply(body)}});
 return {st,calls,session,make,service:make()}}
// 伺服器回的完整訂單（缺欄位的回應另見 order-tabs-20261225）。
const made=n=>({id:uuid(n),code:'TEST',status:'pending_review',payment_method:'bank',payment_reported:false,total:200,received:0,hold_until:null,payment:null});
const offline=()=>{throw TypeError('network')};
const lost=async(o={})=>{const t=setup({...o,reply:offline});await assert.rejects(t.service.create(payload(1),'c'),{code:'connection'});t.calls.length=0;return t};

test('會員單結果未明，登入失效後重試：不送出，訂單紀錄和查詢碼都留著',async()=>{
 for(const [token,code] of [[()=>null,'signin_again'],[()=>{throw new MemberError('session_expired')},'signin_again'],[()=>{throw new MemberError('unavailable')},'signin_unreachable'],[()=>{throw TypeError('network')},'signin_unreachable']])for(const reloaded of [false,true]){
  const t=await lost();if(code==='signin_again')t.st.who=null;t.st.token=token;t.st.reply=()=>Response.json({data:made(1)});
  const s=reloaded?t.make():t.service;await assert.rejects(s.create(payload(1),'c'),{code});
  assert.equal(t.calls.length,0,'不可以送出');assert.ok(t.session.getItem(PENDING));assert.ok(t.session.getItem(CODE).startsWith(uuid(1)));
  if(code==='signin_again')assert.equal(s.pendingAccess,'signin');
 }
});
test('換成別的帳號：不送出舊單；換回原帳號後用同一個識別碼和內容重試',async()=>{
 const t=await lost(),first=JSON.parse(t.session.getItem(PENDING));t.st.who=B;const other=t.make();
 assert.equal(other.pendingAccess,'other');await assert.rejects(other.create(payload(2),'c'),{code:'other_account'});assert.equal(t.calls.length,0);
 t.st.who=A;t.st.reply=()=>Response.json({data:made(1)});const back=t.make();assert.equal(back.pendingAccess,'ok');await back.create(payload(3),'c');
 assert.equal(t.calls.length,1);assert.deepEqual(t.calls[0].payload,first.payload);assert.equal(t.calls[0].secret,first.secret);assert.equal(t.calls[0].auth,'Bearer token-A');assert.equal(back.pending,null);
});
test('頁面是會員、第一次送出時登入已失效：不會變成訪客單，也不留下待確認紀錄',async()=>{
 const t=setup();const s=createCheckoutService({session:t.session,local:memory(),buyer:()=>A,account:()=>null,token:async()=>null,fetcher:async()=>assert.fail('不可以送出')});
 await assert.rejects(s.create(payload(1),'c'),{code:'signin_again'});assert.equal(s.pending,null);assert.equal(t.session.m.size,0);
});
test('訪客單：之後登入會員再重試，仍以訪客身分送出',async()=>{
 const t=await lost({who:null});t.st.who=A;t.st.reply=()=>Response.json({data:made(1)});const s=t.make();assert.equal(s.pendingAccess,'ok');await s.create(payload(1),'c');
 assert.equal(t.calls[0].auth,null);assert.ok(s.lastCode.startsWith(uuid(1)));
});
test('伺服器說憑證無效（401）或結果不明（503）：訂單紀錄保留',async()=>{
 for(const [status,error,code] of [[401,'session_expired','session_expired'],[503,'unavailable','unknown'],[409,'conflict','conflict']]){const t=setup({reply:()=>Response.json({error},{status})});
  await assert.rejects(t.service.create(payload(1),'c'),{code});assert.equal(t.service.pending.owner,'A');assert.ok(t.service.lastCode)}
});
test('舊版留下、沒有身分的紀錄：登入的 Email 不同就不送',async()=>{
 const old={payload:payload(1),secret:'a'.repeat(64)};
 for(const [who,access] of [[A,'ok'],[B,'other'],[null,'ok']]){const t=setup({who,session:memory({[PENDING]:JSON.stringify(old)})});assert.equal(t.service.pendingAccess,access);
  if(access==='ok'){await t.service.create(payload(1),'c');assert.equal(t.calls.length,1)}else await assert.rejects(t.service.create(payload(1),'c'),{code:'other_account'})}
});
test('新訂單被拒絕：上一張訂單的查詢碼放回來；成立後才換成新的',async()=>{
 const t=setup({who:null}),s=t.service;await s.create(payload(1),'c');const first=s.lastCode;assert.equal(s.returnCode,first);
 for(const error of ['price_changed','check_order','terms_changed','closed']){t.st.reply=()=>Response.json({error},{status:409});await assert.rejects(s.create(payload(2),'c'),{code:error});assert.equal(s.lastCode,first);assert.equal(s.returnCode,first);assert.equal(s.pending,null)}
 t.st.reply=offline;await assert.rejects(s.create(payload(2),'c'));assert.ok(s.lastCode.startsWith(uuid(2)));assert.equal(s.returnCode,first,'結果未明時仍能回到上一張');
 const again=t.make();assert.equal(again.returnCode,first,'重新整理後也在');
 t.st.reply=()=>Response.json({data:made(2)});await again.create(payload(9),'c');assert.ok(again.returnCode.startsWith(uuid(2)));assert.ok(![...t.session.m.values()].some(v=>v.includes(uuid(1))),'舊查詢碼要清掉');
});
test('清查詢碼只清指定的那一張',async()=>{const t=setup({who:null});await t.service.create(payload(1),'c');t.service.forgetCode(uuid(2));assert.ok(t.service.lastCode);t.service.forgetCode(uuid(1));assert.equal(t.service.lastCode,'')});
test('保存下單當下的顯示資料，不混進送出的內容',async()=>{
 const session=memory();let sent;const s=createCheckoutService({session,local:memory(),describe:p=>p.items.map(i=>({id:i.id,name:'原名'})),fetcher:async(_,o)=>{sent=JSON.parse(o.body);throw TypeError('x')}});
 await assert.rejects(s.create(payload(1),'c'));assert.deepEqual(s.pending.view,[{id:'p',name:'原名'}]);assert.deepEqual(sent.payload,payload(1));
});

// 兩個分頁共用 localStorage 的登入
const KEY='wj_member_session_v1',login=(user,n,expires=0)=>({access_token:'t'+n,refresh_token:'r'+n,expires_at:expires,user});
const member=(local,fetcher)=>createMemberService({storage:local,now:()=>1000,fetcher});
test('別的分頁已更新憑證：接著用新的，不拿舊的去更新而被登出',async()=>{
 const local=memory({[KEY]:JSON.stringify(login(A,1))}),s=member(local,async()=>assert.fail('不該連線'));local.setItem(KEY,JSON.stringify(login(A,2,5000)));
 assert.equal(await s.token(),'t2');assert.equal(s.session.refresh_token,'r2');
});
test('更新途中別的分頁先更新完，這邊收到 400：不清掉登入',async()=>{
 const local=memory({[KEY]:JSON.stringify(login(A,1))}),s=member(local,async()=>{local.setItem(KEY,JSON.stringify(login(A,2,5000)));return Response.json({error:'invalid_grant'},{status:400})});
 assert.equal(await s.token(),'t2');assert.equal(JSON.parse(local.getItem(KEY)).refresh_token,'r2');
});
test('別的分頁換了帳號或登出：這一頁算登出，不蓋掉也不清掉對方的登入',async()=>{
 for(const now of [login(B,3,5000),null]){const local=memory({[KEY]:JSON.stringify(login(A,1))}),s=member(local,async()=>assert.fail('不該連線'));now?local.setItem(KEY,JSON.stringify(now)):local.removeItem(KEY);
  await assert.rejects(s.token(),{code:'session_expired'});assert.equal(s.session,null);assert.deepEqual(JSON.parse(local.getItem(KEY)),now)}
 const local=memory({[KEY]:JSON.stringify(login(A,1,5000))}),s=member(local,async()=>new Response('{}',{status:401}));local.setItem(KEY,JSON.stringify(login(B,3,5000)));
 await assert.rejects(s.profile(),{code:'session_expired'});assert.equal(JSON.parse(local.getItem(KEY)).user.id,'B');
});
test('localStorage 不能寫入時，仍用這一頁記住的登入更新憑證',async()=>{
 const s=createMemberService({storage:{getItem:()=>null,setItem(){throw Error('blocked')},removeItem(){}},now:()=>1000,fetcher:async()=>Response.json({access_token:'n',refresh_token:'r',expires_in:1,user:A})});
 await s.signIn('a@example.test','password1','c');assert.equal(await s.token(),'n');
});
