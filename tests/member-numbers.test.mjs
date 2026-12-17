// 會員中心 P1：永久內部會員編號、內部帳號分類、Jacky 本人專用權限（supabase/review/member-numbers.sql 草稿）。
// 本機 PGlite＋假資料；沒有連任何 Supabase。真正多連線同時註冊只能在測試專案驗（待授權）。
import test from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';import {PGlite} from '@electric-sql/pglite';
const read=f=>readFile(new URL('../'+f,import.meta.url),'utf8');
const OWNER='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',ADMIN2='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
async function setup({backfill=false}={}){
 const fx=await read('tests/checkout-fixture.sql'),a=fx.indexOf('-- BEGIN SUPABASE STAND-INS'),b=fx.indexOf('\n',fx.indexOf('-- END SUPABASE STAND-INS'))+1;
 const db=new PGlite();await db.exec(fx.slice(a,b));await db.exec(await read('supabase/review/staging-base.sql'));await db.exec(await read('supabase/review/self-checkout.sql'));
 const q=async(s,p=[])=>(await db.query(s,p)).rows;
 await q(`insert into auth.users(id,email) values($1,'owner@test.invalid'),($2,'helper@test.invalid')`,[OWNER,ADMIN2]);await q('insert into admin_profiles values($1)',[ADMIN2]);
 const signup=async(email,at,line='假會員',id=null)=>(await q(`insert into auth.users(id,email,created_at,raw_user_meta_data) values(coalesce($4::uuid,gen_random_uuid()),$1,$2::timestamptz,jsonb_build_object('wj_member','true','line_name',$3::text)) returning id`,[email,at,line,id]))[0].id;
 const as=async(u,fn)=>{await db.exec(`select set_config('request.jwt.claim.sub','${u??''}',false)`);await db.exec(u?'set role authenticated':'set role anon');try{return await fn()}finally{await db.exec('reset role');await db.exec(`select set_config('request.jwt.claim.sub','',false)`)}};
 const owner=(u,action,p={})=>as(u,async()=>(await q('select public.owner_members($1,$2::jsonb) r',[action,JSON.stringify(p)]))[0].r);
 const codes=async()=>Object.fromEntries((await q(`select u.email,private.member_code(m.member_no) c from private.member_numbers m join auth.users u on u.id=m.user_id where m.retired_at is null`)).map(r=>[r.email,r.c]));
 return {db,q,signup,as,owner,codes,apply:async()=>db.exec(await read('supabase/review/member-numbers.sql'))};
}

test('權限：只有 Jacky 本人能讀；另一位管理員、會員、訪客都被資料庫拒絕',async()=>{
 const {q,signup,as,owner,apply}=await setup();await apply();
 const m=await signup('amy@test.invalid','2026-01-01T00:00:00Z');
 await assert.rejects(owner(OWNER,'numbers'),/insufficient|privilege/i,'還沒登記 Jacky 本人前，管理員也不行');
 await q('insert into private.store_owner(user_id) values($1)',[OWNER]);
 assert.ok((await owner(OWNER,'numbers')).rows.length===1);
 await assert.rejects(owner(ADMIN2,'numbers'),/insufficient|privilege/i,'另一位管理員');
 await assert.rejects(owner(m,'numbers'),/insufficient|privilege/i,'一般會員');
 await assert.rejects(owner(null,'numbers'),/permission denied/i,'訪客（anon）連函式都不能執行');
 // 表直接讀也不行（不是只靠前端隱藏）
 for(const t of ['member_numbers','store_owner','internal_accounts','internal_account_emails','member_number_state'])
  for(const u of [ADMIN2,m])await assert.rejects(as(u,()=>q(`select * from private.${t}`)),/permission denied/i,t);
 // Jacky 本人如果被移出管理員，也立刻失去權限
 await q('delete from admin_profiles where user_id=$1',[OWNER]).catch(()=>{});
 await assert.rejects(owner(OWNER,'numbers'),/insufficient|privilege/i,'不再是管理員就不能讀');
});

test('補號：依註冊時間、同時間依 UID；管理員與測試帳號不占號；名字含 test 的正式會員照常編號',async()=>{
 const {q,signup,owner,codes,apply}=await setup();
 const T='2026-03-01T00:00:00Z';
 await signup('first@test.invalid','2026-01-01T00:00:00Z');
 await signup('same-b@test.invalid',T,'同時間B','00000000-0000-4000-8000-00000000000b');
 await signup('same-a@test.invalid',T,'同時間A','00000000-0000-4000-8000-00000000000a');
 const tester=await signup('test@test.invalid','2026-02-01T00:00:00Z','測試');
 await signup('testudo@test.invalid','2026-04-01T00:00:00Z','test 王小明'); // 正式會員，不可誤排
 // 管理員也從網站註冊過（有 customer_accounts）
 await q(`insert into customer_accounts(user_id,line_name,email) values($1,'幫手','helper@test.invalid')`,[ADMIN2]);
 await apply();
 await q('insert into private.store_owner(user_id) values($1)',[OWNER]);
 // 套用後、補號前註冊：不配號（避免插隊拿到比老會員小的號）
 await signup('early@test.invalid','2026-12-17T00:00:00Z');
 assert.deepEqual(await codes(),{});
 // 標記測試帳號要 UID＋完整 Email 相符
 await assert.rejects(q(`select private.mark_test_account($1,'TEST2@test.invalid','x',null)`,[tester]),/do not match/);
 await assert.rejects(q(`select private.mark_test_account($1,'helper@test.invalid','x',null)`,[ADMIN2]),/Admins are already internal/);
 await q(`select private.mark_test_account($1,' Test@Test.invalid ','測試帳號 1',null)`,[tester]);
 assert.equal((await q('select private.member_numbers_backfill() n'))[0].n,5);
 assert.deepEqual(await codes(),{'first@test.invalid':'M000001','same-a@test.invalid':'M000002','same-b@test.invalid':'M000003','testudo@test.invalid':'M000004','early@test.invalid':'M000005'});
 await assert.rejects(q('select private.member_numbers_backfill()'),/already backfilled/);
 const rows=(await owner(OWNER,'numbers')).rows;
 assert.equal(rows.find(r=>r.user_id===tester).kind,'test');assert.equal(rows.find(r=>r.user_id===tester).code,null);
 assert.equal(rows.find(r=>r.user_id===ADMIN2).kind,'admin');assert.equal(rows.find(r=>r.user_id===ADMIN2).code,null);
 // 補號後新註冊自動配號
 await signup('new@test.invalid','2026-12-18T00:00:00Z');
 assert.equal((await codes())['new@test.invalid'],'M000006');
});

test('永久不變：改 Email 不變、刪除會員作廢不重用、不能改號或刪號、標成測試作廢後取消會拿新號',async()=>{
 const {q,signup,owner,codes,apply}=await setup();await apply();
 await q('insert into private.store_owner(user_id) values($1)',[OWNER]);
 const a=await signup('a@test.invalid','2026-01-01T00:00:00Z'),b=await signup('b@test.invalid','2026-01-02T00:00:00Z');
 await q('select private.member_numbers_backfill()');
 await q(`update auth.users set email='a2@test.invalid' where id=$1`,[a]);await q(`update customer_accounts set email='a2@test.invalid' where user_id=$1`,[a]);
 assert.equal((await codes())['a2@test.invalid'],'M000001');
 await assert.rejects(q('update private.member_numbers set member_no=99 where member_no=1'),/cannot change/);
 await assert.rejects(q('delete from private.member_numbers where member_no=1'),/permanent/);
 await assert.rejects(q('update private.member_numbers set user_id=$1 where member_no=1',[b]),/another account/);
 // 刪除會員（auth.users 刪掉會連帶刪 customer_accounts）：號碼保留為已作廢
 await q('delete from auth.users where id=$1',[b]);
 assert.deepEqual((await q('select user_id,retired_reason from private.member_numbers where member_no=2'))[0],{user_id:null,retired_reason:'deleted'});
 await signup('c@test.invalid','2026-12-18T00:00:00Z');
 assert.equal((await codes())['c@test.invalid'],'M000003','2 號作廢，不重用');
 // 已有號碼的會員改標成測試：號碼作廢；取消測試：給新號，舊號留作紀錄
 await owner(OWNER,'mark_test',{user_id:a,email:'a2@test.invalid',note:'其實是測試'});
 assert.equal((await codes())['a2@test.invalid'],undefined);
 const back=await owner(OWNER,'unmark_test',{user_id:a});
 assert.deepEqual([back.kind,back.member_no],['customer',4]);
 assert.deepEqual((await q('select member_no,retired_reason from private.member_numbers where user_id=$1 order by member_no',[a])).map(r=>[Number(r.member_no),r.retired_reason]),[[1,'internal'],[4,null]]);
 assert.equal((await q(`select count(*)::int n from audit_logs where action in('member_marked_test','member_unmarked_test')`))[0].n,2);
});

test('註冊前登記的測試 Email 不配號；配號失敗不會擋註冊，之後可補發',async()=>{
 const {q,signup,owner,codes,apply}=await setup();await apply();
 await q('insert into private.store_owner(user_id) values($1)',[OWNER]);await q('select private.member_numbers_backfill()');
 await owner(OWNER,'add_test_email',{email:' Test2@Test.invalid ',note:'測試帳號 2'});
 const t2=await signup('test2@test.invalid','2026-12-18T00:00:00Z');
 assert.deepEqual(await codes(),{});
 assert.equal((await owner(OWNER,'numbers')).rows.find(r=>r.user_id===t2).kind,'test');
 // 模擬配號出錯：註冊仍成功，之後 assign_missing 補
 await q(`alter function private.member_number_assign(uuid) rename to member_number_assign_ok`);
 await q(`create function private.member_number_assign(p uuid) returns bigint language plpgsql as $$begin raise exception 'boom';end$$`);
 const z=await signup('z@test.invalid','2026-12-18T01:00:00Z');
 assert.equal((await q('select count(*)::int n from customer_accounts where user_id=$1',[z]))[0].n,1,'註冊沒有被擋');
 await q('drop function private.member_number_assign(uuid)');await q('alter function private.member_number_assign_ok(uuid) rename to member_number_assign');
 assert.equal((await owner(OWNER,'assign_missing')).assigned,1);
 assert.equal((await codes())['z@test.invalid'],'M000001');
});

test('大量註冊不重複（序號）；超過 999999 自動加長',async()=>{
 const {q,signup,codes,apply}=await setup();await apply();await q('select private.member_numbers_backfill()');
 for(let i=0;i<40;i++)await signup(`bulk${i}@test.invalid`,'2026-12-18T00:00:00Z');
 const all=Object.values(await codes());assert.equal(new Set(all).size,40);
 assert.deepEqual((await q(`select private.member_code(1) a,private.member_code(999999) b,private.member_code(1000000) c`))[0],{a:'M000001',b:'M999999',c:'M1000000'});
});

test('內部帳號：列出管理員、測試帳號，以及他們「已收款以上」的訂單給 Jacky 確認（不自動排除營收）',async()=>{
 const {q,signup,owner,apply}=await setup();await apply();await q('insert into private.store_owner(user_id) values($1)',[OWNER]);
 const t=await signup('test@test.invalid','2026-01-01T00:00:00Z'),c=await signup('real@test.invalid','2026-01-02T00:00:00Z');
 await q(`select private.mark_test_account($1,'test@test.invalid','測試',null)`,[t]);
 for(const [u,status,amt] of [[t,'completed',500],[t,'cancelled',300],[c,'completed',800]]){
  const o=(await q(`insert into orders(status,public_subtotal_twd) values($1::order_status,$2) returning id`,[status,amt]))[0].id;
  await q(`insert into app_settings(key,value) values('checkout_order:'||$1,jsonb_build_object('user_id',$2::text,'code',$3::text))`,[o,u,'WJ'+amt]);
 }
 const r=await owner(OWNER,'internal');
 assert.deepEqual(r.admins.map(a=>[a.user_id,a.is_owner]).sort(),[[OWNER,true],[ADMIN2,false]].sort());
 assert.deepEqual(r.tests.map(x=>x.email),['test@test.invalid']);
 assert.deepEqual(r.paid_orders.map(o=>[o.code,o.kind,Number(o.amount)]),[['WJ500','test',500]],'只列內部帳號已收款的單；正式會員與已取消不列');
});

test('隱私：admin_members（兩位管理員共用）不回傳會員編號；前台與會員用的函式不碰新表',async()=>{
 const {q,signup,as,apply}=await setup();await apply();await q('insert into private.store_owner(user_id) values($1)',[OWNER]);
 await signup('a@test.invalid','2026-01-01T00:00:00Z');await q('select private.member_numbers_backfill()');
 const list=await as(ADMIN2,async()=>(await q(`select public.admin_members('list','{}'::jsonb) r`))[0].r);
 assert.equal(list.length,1);assert.ok(!JSON.stringify(list).match(/member_no|M0000|"code"|"kind"/),'admin_members 沒有編號與分類');
 const sc=await read('supabase/review/self-checkout.sql');
 assert.doesNotMatch(sc,/member_numbers|member_code|store_owner|internal_accounts/,'canonical（self_checkout、storefront、admin_members）不引用新表');
 const fns=(await q(`select p.proname from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and pg_get_functiondef(p.oid) ~ 'member_numbers|member_code|internal_accounts'`)).map(r=>r.proname);
 assert.deepEqual(fns,[],'public 函式只有 owner_members 包裝（它只呼叫 private.owner_members）');
});

test('草稿檔：不含真實 UID／Email；可重跑；回復後完全移除且 admin_members 不變',async()=>{
 const src=await read('supabase/review/member-numbers.sql');
 assert.doesNotMatch(src,/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i,'沒有寫死 UID');
 assert.doesNotMatch(src.replace(/<<[^>]*>>/g,''),/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[a-z]{2,}/,'沒有寫死 Email');
 const {db,q,signup,apply}=await setup();
 const def=async()=>(await q(`select md5(pg_get_functiondef('private.admin_members(text,jsonb)'::regprocedure)) d`))[0].d;
 const before=await def();
 await apply();await apply();await q('select private.member_numbers_backfill()');await signup('a@test.invalid','2026-12-18T00:00:00Z');
 assert.equal(await def(),before);
 await db.exec(await read('supabase/review/member-numbers-rollback.sql'));
 const left=(await q(`select c.relname from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='private' and c.relname ~ 'member_n|store_owner|internal_acc'`)).map(r=>r.relname);
 assert.deepEqual(left,[]);
 assert.equal(await def(),before);
 await signup('b@test.invalid','2026-12-18T01:00:00Z'); // 回復後註冊照常
});
