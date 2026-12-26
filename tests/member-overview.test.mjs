// 會員中心 P3：客戶總覽與最近動態（supabase/review/member-overview.sql 草稿）。本機 PGlite＋假資料。
import test from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';import {PGlite} from '@electric-sql/pglite';
const read=f=>readFile(new URL('../'+f,import.meta.url),'utf8');
const OWNER='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',ADMIN2='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
async function setup(){
 const fx=await read('tests/checkout-fixture.sql'),a=fx.indexOf('-- BEGIN SUPABASE STAND-INS'),b=fx.indexOf('\n',fx.indexOf('-- END SUPABASE STAND-INS'))+1;
 const db=new PGlite();await db.exec(fx.slice(a,b));await db.exec('alter table auth.users add column last_sign_in_at timestamptz');
 await db.exec(await read('supabase/review/staging-base.sql'));
 await db.exec('alter table public.audit_logs add column if not exists created_at timestamptz not null default now()'); // 正式表有 created_at（admin_members 已在用）
 await db.exec(await read('supabase/review/self-checkout.sql'));
 for(const f of ['member-numbers','member-contacts','member-overview'])await db.exec(await read(`supabase/review/${f}.sql`));
 const q=async(s,p=[])=>(await db.query(s,p)).rows;
 await q(`insert into auth.users(id,email) values($1,'owner@test.invalid'),($2,'helper@test.invalid')`,[OWNER,ADMIN2]);await q('insert into admin_profiles values($1)',[ADMIN2]);await q('insert into private.store_owner(user_id) values($1)',[OWNER]);
 const signup=async(email,{at='now()',login=null,line='假會員'}={})=>(await q(`insert into auth.users(email,created_at,last_sign_in_at,raw_user_meta_data) values($1,${at},${login??'null'},jsonb_build_object('wj_member','true','line_name',$2::text)) returning id`,[email,line]))[0].id;
 const order=async(user,{status='completed',amount=500,refund=0,created='now()',completed=null,code='WJ-0000-'+crypto.randomUUID().slice(0,4).toUpperCase()}={})=>{const o=(await q(`insert into orders(status,public_subtotal_twd,refund_amount_twd,created_at,completed_at,public_code) values($1::order_status,$2,$3,${created},${completed??'null'},$4) returning id`,[status,amount,refund,code]))[0].id;
  await q(`insert into app_settings(key,value) values('checkout_order:'||$1,jsonb_build_object('user_id',$2::text))`,[o,user]);return o};
 const as=async(u,fn)=>{await db.exec(`select set_config('request.jwt.claim.sub','${u??''}',false)`);await db.exec(u?'set role authenticated':'set role anon');try{return await fn()}finally{await db.exec('reset role')}};
 const call=(u,action,p={})=>as(u,async()=>(await q(`select public.owner_overview($1,$2::jsonb) r`,[action,JSON.stringify(p)]))[0].r);
 return {db,q,signup,order,call,as};
}

test('權限：只有 Jacky 本人',async()=>{
 const {signup,call}=await setup();const m=await signup('a@test.invalid');
 await call(OWNER,'summary');
 for(const u of [ADMIN2,m])await assert.rejects(call(u,'summary'),/insufficient|privilege/i);
 await assert.rejects(call(null,'activity'),/permission denied/i);
});

test('總覽：台北時間、排除管理員與測試帳號、金額公式與會員卡相同、回購率',async()=>{
 const {q,signup,order,call}=await setup();
 // 台北今天 00:30 ＝ UTC 前一天 16:30；台北昨天 23:30
 const tpe=h=>`((now() at time zone 'Asia/Taipei')::date + interval '${h}') at time zone 'Asia/Taipei'`;
 const a=await signup('a@test.invalid',{at:tpe('0 hours 30 minutes'),login:tpe('0 hours 40 minutes')}); // 今天註冊、今天登入（若現在台北還沒到 00:40 也一樣是今天）
 const b=await signup('b@test.invalid',{at:tpe('-30 minutes'),login:"now()-interval '10 days'"});      // 昨天 23:30 註冊（不算今天）
 const c=await signup('c@test.invalid',{at:"now()-interval '60 days'",login:"now()-interval '40 days'"});
 const t=await signup('test@test.invalid',{login:'now()'});await q(`select private.mark_test_account($1,'test@test.invalid','測試',null)`,[t]);
 await q(`insert into customer_accounts(user_id,line_name,email) values($1,'幫手','helper@test.invalid')`,[ADMIN2]); // 管理員也註冊過
 await order(a,{amount:800,refund:100});await order(a,{status:'paid_awaiting_purchase',amount:300});await order(a,{status:'cancelled',amount:999});
 await order(b,{amount:500,created:"now()-interval '20 days'"});
 await order(t,{amount:5000}); // 測試帳號的單：不算會員統計
 await order(c,{status:'awaiting_payment',amount:200,created:"now()-interval '3 days'"}); // 建立訂單也算活躍
 const s=await call(OWNER,'summary');
 assert.deepEqual({members:s.members,joined_today:s.joined_today,logins_today:s.logins_today,active_7d:s.active_7d,active_30d:s.active_30d,bought:s.bought,unbought:s.unbought,repeat:s.repeat,revenue:Number(s.revenue),repeat_rate:Number(s.repeat_rate),internal:s.internal},
  {members:3,joined_today:1,logins_today:1,active_7d:2,active_30d:3,bought:2,unbought:1,repeat:1,revenue:1500,repeat_rate:0.5,internal:2});
 // 和 admin_members 的會員卡金額一致（同一公式）
 const list=await (async()=>{await q(`select set_config('request.jwt.claim.sub','${OWNER}',false)`);return (await q(`select private.admin_members('list','{}'::jsonb) r`))[0].r})();
 const sum=list.filter(m=>[a,b,c].includes(m.user_id)).reduce((n,m)=>n+Number(m.paid_total),0);assert.equal(sum,Number(s.revenue));
});

test('最近動態：由新到舊、類型與客戶篩選、翻頁、預設排除內部帳號、沒有紀錄的不補造',async()=>{
 const {q,signup,order,call}=await setup();
 const a=await signup('a@test.invalid',{at:"now()-interval '5 hours'",login:"now()-interval '1 hour'",line:'小明'});
 const t=await signup('test@test.invalid',{at:"now()-interval '4 hours'",login:"now()-interval '30 minutes'"});await q(`select private.mark_test_account($1,'test@test.invalid','測試',null)`,[t]);
 await q('select private.member_numbers_backfill()');
 const o=await order(a,{status:'completed',completed:"now()-interval '2 hours'",code:'WJ-1217-ABCD'});
 for(const [act,ago] of [['checkout_created','4 hours'],['checkout_payment_reported','3 hours'],['checkout_payment_confirmed','150 minutes']])
  await q(`insert into audit_logs(entity_type,entity_id,action,created_at) values('order',$1,$2,now()-interval '${ago}')`,[o,act]);
 await q(`insert into audit_logs(entity_type,entity_id,action) values('purchase_batch','x','purchase_created')`); // 無關的紀錄不出現
 const r=await call(OWNER,'activity');
 assert.deepEqual(r.rows.map(x=>[x.type,x.code,x.ref]),[['login','M000001',null],['completed','M000001','WJ-1217-ABCD'],['payment_confirmed','M000001','WJ-1217-ABCD'],['payment_reported','M000001','WJ-1217-ABCD'],['order_created','M000001','WJ-1217-ABCD'],['register','M000001',null]]);
 assert.equal(r.rows[0].name,'小明');assert.equal(r.next_cursor,null);
 assert.equal((await call(OWNER,'activity',{include_internal:true})).rows.length,8,'內部帳號要明確要求才列');
 assert.deepEqual((await call(OWNER,'activity',{types:['login','register']})).rows.map(x=>x.type),['login','register']);
 assert.equal((await call(OWNER,'activity',{user_id:t})).rows.length,0);
 const p1=await call(OWNER,'activity',{limit:2});assert.equal(p1.rows.length,2);assert.ok(p1.next_cursor);
 const p2=await call(OWNER,'activity',{limit:2,cursor:p1.next_cursor});assert.deepEqual(p2.rows.map(x=>x.type),['payment_confirmed','payment_reported']);
 // 同一時間點有好幾筆：一頁一筆往下翻，全部拿得到、不重複
 const at=(await q(`select now() - interval '7 hours' t`))[0].t;for(let i=0;i<5;i++){const u=await signup(`same${i}@test.invalid`);await q('update auth.users set created_at=$2 where id=$1',[u,at])}
 const seen=[];let cur=null;for(;;){const p=await call(OWNER,'activity',{limit:1,types:['register'],...(cur?{cursor:cur}:{})});seen.push(...p.rows.map(x=>x.user_id));if(!p.next_cursor)break;cur=p.next_cursor}
 assert.equal(seen.length,6);assert.equal(new Set(seen).size,6);
 // 日期篩選：只要那一段時間
 assert.deepEqual((await call(OWNER,'activity',{since:new Date(Date.parse(at)-1000).toISOString(),before:new Date(Date.parse(at)+1000).toISOString()})).rows.map(x=>x.type),['register','register','register','register','register']);
 // 客人自己改資料、後台改資料
 await q(`select set_config('request.jwt.claim.sub',$1,false)`,[a]);await q(`update customer_accounts set line_name='小明2' where user_id=$1`,[a]);
 assert.equal((await call(OWNER,'activity',{types:['profile_changed']})).rows[0].ref,'member');
});

test('回復：只移除函式與索引',async()=>{
 const {db,q}=await setup();const before=(await q(`select count(*)::int n from pg_proc where proname in('owner_roster','owner_members')`))[0].n;await db.exec(await read('supabase/review/member-overview-rollback.sql'));
 assert.equal((await q(`select count(*)::int n from pg_proc where proname='owner_overview'`))[0].n,0);
 assert.equal((await q(`select count(*)::int n from pg_proc where proname in('owner_roster','owner_members')`))[0].n,before,'P1、P2 的函式不受影響');
});

// ---------- 畫面用的純函式 ----------
import {activityLine,activityLabel,groupByDay,taipeiDayRange,overviewTiles,taipeiClock} from '../member-roster.mjs';
import {readFileSync} from 'node:fs';
test('動態一行文字、台北時間與日期分組',()=>{
 assert.equal(activityLine({at:'2026-12-17T06:32:00Z',type:'login',code:'M000018'}),'14:32　M000018　登入網站（最近一次）');
 assert.equal(activityLine({at:'2026-12-16T16:05:00Z',type:'payment_reported',code:'M000002',ref:'WJ-1217-ABCD'}),'00:05　M000002　回報付款　WJ-1217-ABCD');
 assert.equal(activityLine({at:'2026-12-17T01:00:00Z',type:'profile_changed',name:'小明',ref:'owner'}),'09:00　小明　後台修改會員資料');
 assert.equal(activityLabel('profile_changed','member'),'客人修改會員資料');
 assert.equal(taipeiClock('2026-12-16T16:00:00Z'),'00:00');
 assert.deepEqual(groupByDay([{at:'2026-12-17T01:00:00Z'},{at:'2026-12-16T16:00:00Z'},{at:'2026-12-16T15:59:00Z'}]).map(g=>[g.day,g.rows.length]),[['2026-12-17',2],['2026-12-16',1]]);
});
test('日期篩選換成台北當天 00:00～隔天 00:00',()=>{
 assert.deepEqual(taipeiDayRange('2026-12-17'),{since:'2026-12-16T16:00:00.000Z',before:'2026-12-17T16:00:00.000Z'});
 assert.equal(taipeiDayRange(''),null);assert.equal(taipeiDayRange('12/17'),null);
});
test('總覽卡片：回購率百分比、營收格式、沒有資料不硬湊',()=>{
 const t=overviewTiles({members:3,joined_today:1,logins_today:1,active_7d:2,active_30d:3,bought:2,unbought:1,repeat:1,revenue:1500,repeat_rate:0.5,internal:2});
 assert.equal(t.find(x=>x.label==='回購率').value,'50%');assert.equal(t.find(x=>x.label==='累積營收').value,'NT$1,500');
 assert.equal(overviewTiles({members:0,bought:0,repeat_rate:null}).find(x=>x.label==='回購率').value,'—');
 assert.deepEqual(overviewTiles(null),[]);
});
test('前台、會員中心、結帳 bundle 不含 owner_overview',()=>{
 for(const f of ['assets/storefront.bundle.js','assets/checkout.bundle.js','assets/account.bundle.js'])assert.doesNotMatch(readFileSync(new URL('../'+f,import.meta.url),'utf8'),/owner_overview/,f);
 assert.match(readFileSync(new URL('../assets/cloud-admin.bundle.js',import.meta.url),'utf8'),/owner_overview/);
});
