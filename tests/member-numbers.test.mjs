// 會員中心 P1：A／T／M 三軌永久編號、內部身分分類、Jacky 本人專用權限（supabase/review/member-numbers.sql 草稿）。
// 本機 PGlite＋假資料；沒有連任何 Supabase。真正多連線同時註冊只能在測試專案驗（待授權）。
// 第九階段改版（A／T／M）後，因「禁止執行任何 SQL（含本機）」這個檔案沒有在本機執行過；結果以 PR 的 GitHub CI 為準（未確認）。
import test from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';import {PGlite} from '@electric-sql/pglite';
const read=f=>readFile(new URL('../'+f,import.meta.url),'utf8');
// OWNER 在 fixture 裡已是管理員
const OWNER='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',ADMIN2='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
async function setup(){
 const fx=await read('tests/checkout-fixture.sql'),a=fx.indexOf('-- BEGIN SUPABASE STAND-INS'),b=fx.indexOf('\n',fx.indexOf('-- END SUPABASE STAND-INS'))+1;
 const db=new PGlite();await db.exec(fx.slice(a,b));await db.exec(await read('supabase/review/staging-base.sql'));await db.exec(await read('supabase/review/self-checkout.sql'));
 const q=async(s,p=[])=>(await db.query(s,p)).rows;
 // Jacky 比第二位管理員晚註冊：補號仍要讓 Jacky 拿 A000001
 await q(`insert into auth.users(id,email,created_at) values($1,'owner@test.invalid','2025-06-01T00:00:00Z'),($2,'helper@test.invalid','2025-01-01T00:00:00Z')`,[OWNER,ADMIN2]);
 await q('insert into admin_profiles values($1)',[ADMIN2]);
 const signup=async(email,at,line='假會員',id=null)=>(await q(`insert into auth.users(id,email,created_at,raw_user_meta_data) values(coalesce($4::uuid,gen_random_uuid()),$1,$2::timestamptz,jsonb_build_object('wj_member','true','line_name',$3::text)) returning id`,[email,at,line,id]))[0].id;
 const as=async(u,fn)=>{await db.exec(`select set_config('request.jwt.claim.sub','${u??''}',false)`);await db.exec(u?'set role authenticated':'set role anon');try{return await fn()}finally{await db.exec('reset role');await db.exec(`select set_config('request.jwt.claim.sub','',false)`)}};
 const owner=(u,action,p={})=>as(u,async()=>(await q('select public.owner_members($1,$2::jsonb) r',[action,JSON.stringify(p)]))[0].r);
 const codes=async()=>Object.fromEntries((await q(`select u.email,private.member_code(m.prefix,m.member_no) c from private.member_numbers m join auth.users u on u.id=m.user_id where m.retired_at is null`)).map(r=>[r.email,r.c]));
 return {db,q,signup,as,owner,codes,apply:async()=>db.exec(await read('supabase/review/member-numbers.sql'))};
}

test('權限：只有 Jacky 本人能讀；另一位管理員、會員、訪客都被資料庫拒絕',async()=>{
 const {q,signup,as,owner,apply}=await setup();await apply();
 const m=await signup('amy@test.invalid','2026-01-01T00:00:00Z');
 await assert.rejects(owner(OWNER,'numbers'),/insufficient|privilege/i,'還沒登記 Jacky 本人前，管理員也不行');
 await q('insert into private.store_owner(user_id) values($1)',[OWNER]);
 assert.ok((await owner(OWNER,'numbers')).rows.length>=1);
 await assert.rejects(owner(ADMIN2,'numbers'),/insufficient|privilege/i,'另一位管理員');
 await assert.rejects(owner(m,'numbers'),/insufficient|privilege/i,'一般會員');
 await assert.rejects(owner(null,'numbers'),/permission denied/i,'訪客（anon）連函式都不能執行');
 for(const t of ['member_numbers','store_owner','member_identity','internal_account_emails','member_number_state','owner_audit'])
  for(const u of [ADMIN2,m])await assert.rejects(as(u,()=>q(`select * from private.${t}`)),/permission denied/i,t);
 for(const s of ['member_no_seq_a','member_no_seq_t','member_no_seq_m'])
  await assert.rejects(as(ADMIN2,()=>q(`select nextval('private.${s}')`)),/permission denied/i,s);
 await q('delete from admin_profiles where user_id=$1',[OWNER]);
 await assert.rejects(owner(OWNER,'numbers'),/insufficient|privilege/i,'不再是管理員就不能讀');
});

test('補號：A→T→M 各自從 1 起；Jacky 排 A000001；同軌依註冊時間、同時間依 UID；名字含 test 的正式會員照常拿 M',async()=>{
 const {q,signup,owner,codes,apply}=await setup();
 const T='2026-03-01T00:00:00Z';
 await signup('first@test.invalid','2026-01-01T00:00:00Z');
 await signup('same-b@test.invalid',T,'同時間B','00000000-0000-4000-8000-00000000000b');
 await signup('same-a@test.invalid',T,'同時間A','00000000-0000-4000-8000-00000000000a');
 const t1=await signup('qa-one@test.invalid','2026-02-01T00:00:00Z','測試');
 const t2=await signup('qa-two@test.invalid','2026-02-02T00:00:00Z','測試2');
 await signup('testudo@test.invalid','2026-04-01T00:00:00Z','test 王小明'); // 正式會員，不可只靠前綴誤判
 await q(`insert into customer_accounts(user_id,line_name,email) values($1,'幫手','helper@test.invalid')`,[ADMIN2]);
 await apply();
 await q('insert into private.store_owner(user_id) values($1)',[OWNER]);
 await signup('early@test.invalid','2026-12-17T00:00:00Z'); // 套用後、補號前註冊：先不配號
 assert.deepEqual(await codes(),{});
 await assert.rejects(q(`select private.mark_test_account($1,'other@test.invalid','x',null)`,[t1]),/do not match/,'UID＋完整 Email 要相符');
 await assert.rejects(q(`select private.mark_test_account($1,'helper@test.invalid','x',null)`,[ADMIN2]),/admin permission/,'仍有管理權限的帳號不能標成測試');
 await q(`select private.mark_test_account($1,' QA-One@Test.invalid ','測試帳號 1',null)`,[t1]);
 await q(`select private.mark_test_account($1,'qa-two@test.invalid','測試帳號 2',null)`,[t2]);
 assert.deepEqual((await q('select private.member_numbers_backfill() n'))[0].n,{A:2,T:2,M:5});
 assert.deepEqual(await codes(),{'owner@test.invalid':'A000001','helper@test.invalid':'A000002','qa-one@test.invalid':'T000001','qa-two@test.invalid':'T000002',
  'first@test.invalid':'M000001','same-a@test.invalid':'M000002','same-b@test.invalid':'M000003','testudo@test.invalid':'M000004','early@test.invalid':'M000005'});
 await assert.rejects(q('select private.member_numbers_backfill()'),/already backfilled/);
 const rows=(await owner(OWNER,'numbers')).rows;
 assert.deepEqual(rows.map(r=>r.prefix),['A','A','T','T','M','M','M','M','M'],'預設順序 A→T→M');
 assert.equal(rows.find(r=>r.user_id===ADMIN2).kind,'admin');assert.equal(rows.find(r=>r.user_id===t1).kind,'test');
 await signup('new@test.invalid','2026-12-18T00:00:00Z');
 assert.equal((await codes())['new@test.invalid'],'M000006','補號後新註冊自動配下一個 M');
});

test('內部身分與權限分開：新增管理員換 A；暫停權限仍是管理員分類；改分類要 Jacky 明確操作、要理由、不碰權限',async()=>{
 const {q,signup,owner,codes,apply}=await setup();await apply();
 await q('insert into private.store_owner(user_id) values($1)',[OWNER]);await q('select private.member_numbers_backfill()');
 const c=await signup('staff@test.invalid','2026-12-18T00:00:00Z');
 assert.equal((await codes())['staff@test.invalid'],'M000001');
 await q('insert into admin_profiles values($1)',[c]);
 assert.equal((await codes())['staff@test.invalid'],'A000003','正式會員升管理員：M000001 作廢、發 A000003');
 assert.deepEqual((await owner(OWNER,'numbers')).rows.find(r=>r.user_id===c).former,['M000001']);
 // 暫停第二位管理員的權限：分類保持 admin，不會自動變成客戶
 await q(`insert into customer_accounts(user_id,line_name,email) values($1,'幫手','helper@test.invalid')`,[ADMIN2]);
 await q('delete from admin_profiles where user_id=$1',[ADMIN2]);
 const a2=(await owner(OWNER,'internal')).admins.find(a=>a.user_id===ADMIN2);
 assert.deepEqual([a2.code,a2.has_permission],['A000002',false]);
 assert.equal((await owner(OWNER,'numbers')).rows.find(r=>r.user_id===ADMIN2).kind,'admin');
 assert.equal((await codes())['helper@test.invalid'],'A000002');
 // 誤分類修正：要理由；Jacky 本人不能改成客戶；改測試要走 mark_test；還有權限的不能改成客戶
 await assert.rejects(owner(OWNER,'set_kind',{user_id:ADMIN2,kind:'customer',reason:''}),/reason/i);
 await assert.rejects(owner(OWNER,'set_kind',{user_id:OWNER,kind:'customer',reason:'測試'}),/owner stays admin/);
 await assert.rejects(owner(OWNER,'set_kind',{user_id:ADMIN2,kind:'test',reason:'測試'}),/mark_test/);
 await assert.rejects(owner(OWNER,'set_kind',{user_id:c,kind:'customer',reason:'誤分類'}),/admin permission/);
 const perms=async()=>(await q('select array_agg(user_id order by user_id)::text a from admin_profiles'))[0].a,p0=await perms();
 const r=await owner(OWNER,'set_kind',{user_id:ADMIN2,kind:'customer',reason:'其實是客人'});
 assert.deepEqual([r.kind,r.code],['customer','M000002']);
 assert.equal(await perms(),p0,'改分類不新增或移除任何管理權限');
 assert.deepEqual((await owner(OWNER,'numbers')).rows.find(r=>r.user_id===ADMIN2).former,['A000002']);
 assert.equal((await q(`select count(*)::int n from private.owner_audit where action='member_kind_set'`))[0].n,1);
});

test('永久不變：改 Email 不變、刪除帳號作廢不重用、不能改號／換軌／刪號／復用；測試↔正式換軌都留舊號',async()=>{
 const {q,signup,owner,codes,apply}=await setup();await apply();
 await q('insert into private.store_owner(user_id) values($1)',[OWNER]);
 const a=await signup('a@test.invalid','2026-01-01T00:00:00Z'),b=await signup('b@test.invalid','2026-01-02T00:00:00Z');
 await q('select private.member_numbers_backfill()');
 await q(`update auth.users set email='a2@test.invalid' where id=$1`,[a]);await q(`update customer_accounts set email='a2@test.invalid' where user_id=$1`,[a]);
 assert.equal((await codes())['a2@test.invalid'],'M000001');
 await assert.rejects(q(`update private.member_numbers set member_no=99 where prefix='M' and member_no=1`),/cannot change/);
 await assert.rejects(q(`update private.member_numbers set prefix='T' where prefix='M' and member_no=1`),/cannot change/);
 await assert.rejects(q(`delete from private.member_numbers where prefix='M' and member_no=1`),/permanent/);
 await assert.rejects(q(`update private.member_numbers set user_id=$1 where prefix='M' and member_no=1`,[b]),/another account/);
 await q('delete from auth.users where id=$1',[b]);
 assert.deepEqual((await q(`select user_id,retired_reason from private.member_numbers where prefix='M' and member_no=2`))[0],{user_id:null,retired_reason:'deleted'});
 await signup('c@test.invalid','2026-12-18T00:00:00Z');
 assert.equal((await codes())['c@test.invalid'],'M000003','M000002 作廢，不重用');
 await owner(OWNER,'mark_test',{user_id:a,email:'a2@test.invalid',note:'其實是測試'});
 assert.equal((await codes())['a2@test.invalid'],'T000001');
 const back=await owner(OWNER,'unmark_test',{user_id:a});
 assert.deepEqual([back.kind,back.code],['customer','M000004']);
 assert.deepEqual((await q('select prefix,member_no,retired_reason from private.member_numbers where user_id=$1 order by assigned_at',[a])).map(r=>[r.prefix+Number(r.member_no),r.retired_reason]),
  [['M1','reclassified'],['T1','reclassified'],['M4',null]]);
 assert.deepEqual((await owner(OWNER,'numbers')).rows.find(r=>r.user_id===a).former,['M000001','T000001']);
 await assert.rejects(q(`update private.member_numbers set retired_at=null,retired_reason=null where prefix='T' and member_no=1`),/cannot be reused/);
 assert.equal((await q(`select count(*)::int n from private.owner_audit where action in('member_marked_test','member_kind_set')`))[0].n,2);
 assert.equal((await q(`select count(*)::int n from audit_logs where action in('member_marked_test','member_kind_set')`))[0].n,0,'不寫進 audit_logs');
});

test('註冊前登記的測試 Email 直接拿 T；相似 Email 不算；配號失敗不會擋註冊，之後可補發',async()=>{
 const {q,signup,owner,codes,apply}=await setup();await apply();
 await q('insert into private.store_owner(user_id) values($1)',[OWNER]);await q('select private.member_numbers_backfill()');
 await owner(OWNER,'add_test_email',{email:' QA-Two@Test.invalid ',note:'測試帳號 2'});
 const t2=await signup('qa-two@test.invalid','2026-12-18T00:00:00Z');
 assert.equal((await codes())['qa-two@test.invalid'],'T000001');
 assert.equal((await owner(OWNER,'numbers')).rows.find(r=>r.user_id===t2).kind,'test');
 await signup('qa-two-plus@test.invalid','2026-12-18T00:30:00Z');
 assert.equal((await codes())['qa-two-plus@test.invalid'],'M000001','相似 Email 不會被當成測試帳號');
 await q(`alter function private.member_number_assign(uuid) rename to member_number_assign_ok`);
 await q(`create function private.member_number_assign(p uuid) returns text language plpgsql as $$begin raise exception 'boom';end$$`);
 const z=await signup('z@test.invalid','2026-12-18T01:00:00Z');
 assert.equal((await q('select count(*)::int n from customer_accounts where user_id=$1',[z]))[0].n,1,'註冊沒有被擋');
 await q('drop function private.member_number_assign(uuid)');await q('alter function private.member_number_assign_ok(uuid) rename to member_number_assign');
 assert.equal((await owner(OWNER,'assign_missing')).assigned,1);
 assert.equal((await codes())['z@test.invalid'],'M000002');
});

test('大量註冊不重複（序號）；超過 999999 自動加長',async()=>{
 const {q,signup,codes,apply}=await setup();await apply();await q('select private.member_numbers_backfill()');
 for(let i=0;i<40;i++)await signup(`bulk${i}@test.invalid`,'2026-12-18T00:00:00Z');
 const all=Object.values(await codes());assert.equal(new Set(all).size,all.length);assert.equal(all.filter(c=>c.startsWith('M')).length,40);
 assert.deepEqual((await q(`select private.member_code('M',1) a,private.member_code('A',999999) b,private.member_code('T',1000000) c,private.member_code(null,1) d`))[0],{a:'M000001',b:'A999999',c:'T1000000',d:null});
});

test('內部帳號：列出管理員、測試帳號，以及他們「已收款以上」的訂單給 Jacky 確認（不自動排除營收、不刪單）',async()=>{
 const {q,signup,owner,apply}=await setup();await apply();await q('insert into private.store_owner(user_id) values($1)',[OWNER]);
 const t=await signup('qa@test.invalid','2026-01-01T00:00:00Z'),c=await signup('real@test.invalid','2026-01-02T00:00:00Z');
 await q(`select private.mark_test_account($1,'qa@test.invalid','測試',null)`,[t]);
 for(const [u,status,amt] of [[t,'completed',500],[t,'cancelled',300],[c,'completed',800]]){
  const o=(await q(`insert into orders(status,public_subtotal_twd) values($1::order_status,$2) returning id`,[status,amt]))[0].id;
  await q(`insert into app_settings(key,value) values('checkout_order:'||$1,jsonb_build_object('user_id',$2::text,'code',$3::text))`,[o,u,'WJ'+amt]);
 }
 const n0=(await q('select count(*)::int n from orders'))[0].n;
 const r=await owner(OWNER,'internal');
 assert.deepEqual(r.admins.map(a=>[a.user_id,a.is_owner]).sort(),[[OWNER,true],[ADMIN2,false]].sort());
 assert.deepEqual(r.tests.map(x=>x.email),['qa@test.invalid']);
 assert.deepEqual(r.paid_orders.map(o=>[o.code,o.kind,Number(o.amount)]),[['WJ500','test',500]],'只列內部帳號已收款的單；正式會員與已取消不列');
 assert.equal((await q('select count(*)::int n from orders'))[0].n,n0,'不刪任何訂單');
});

test('隱私：admin_members（兩位管理員共用）不回傳編號與分類；前台與會員用的函式不碰新表',async()=>{
 const {q,signup,as,apply}=await setup();await apply();await q('insert into private.store_owner(user_id) values($1)',[OWNER]);
 await signup('a@test.invalid','2026-01-01T00:00:00Z');await q('select private.member_numbers_backfill()');
 const list=await as(ADMIN2,async()=>(await q(`select public.admin_members('list','{}'::jsonb) r`))[0].r);
 assert.ok(list.length>=1);assert.ok(!JSON.stringify(list).match(/member_no|[ATM]0000\d|"code"|"kind"|"prefix"/),'admin_members 沒有編號與分類');
 const sc=await read('supabase/review/self-checkout.sql');
 assert.doesNotMatch(sc,/member_numbers|member_code|store_owner|member_identity|internal_account_emails/,'canonical（self_checkout、storefront、admin_members）不引用新表');
 const fns=(await q(`select p.proname from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and pg_get_functiondef(p.oid) ~ 'member_numbers|member_code|member_identity'`)).map(r=>r.proname);
 assert.deepEqual(fns,[],'public 函式只有 owner_members 包裝（它只呼叫 private.owner_members）');
});

test('草稿檔：不含真實 UID／Email；可重跑；回復後完全移除且 admin_members、管理權限不變',async()=>{
 const src=await read('supabase/review/member-numbers.sql');
 assert.doesNotMatch(src,/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i,'沒有寫死 UID');
 assert.doesNotMatch(src.replace(/<<[^>]*>>/g,''),/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[a-z]{2,}/,'沒有寫死 Email');
 const {db,q,signup,apply}=await setup();
 const def=async()=>(await q(`select md5(pg_get_functiondef('private.admin_members(text,jsonb)'::regprocedure)) d`))[0].d;
 const perms=async()=>(await q('select array_agg(user_id order by user_id)::text a from admin_profiles'))[0].a;
 const before=await def(),p0=await perms();
 await apply();await apply();await q('select private.member_numbers_backfill()');await signup('a@test.invalid','2026-12-18T00:00:00Z');
 assert.equal(await def(),before);assert.equal(await perms(),p0);
 await db.exec(await read('supabase/review/member-numbers-rollback.sql'));
 const left=(await q(`select c.relname from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='private' and c.relname ~ 'member_n|member_identity|store_owner|internal_acc|owner_audit'`)).map(r=>r.relname);
 assert.deepEqual(left,[]);
 assert.equal(await def(),before);assert.equal(await perms(),p0);
 await signup('b@test.invalid','2026-12-18T01:00:00Z'); // 回復後註冊照常
});
