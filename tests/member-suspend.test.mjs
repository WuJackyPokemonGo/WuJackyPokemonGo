import test from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';import {PGlite} from '@electric-sql/pglite';
const read=f=>readFile(new URL('../'+f,import.meta.url),'utf8');
async function build(selfCheckout){
 const fx=await read('tests/checkout-fixture.sql'),a=fx.indexOf('-- BEGIN SUPABASE STAND-INS'),b=fx.indexOf('\n',fx.indexOf('-- END SUPABASE STAND-INS'))+1;
 const db=new PGlite();await db.exec(fx.slice(a,b));await db.exec(await read('supabase/review/staging-base.sql'));await db.exec(selfCheckout);return db}
const defs=async db=>(await db.query(`select pg_get_functiondef('private.admin_members(text,jsonb)'::regprocedure) a,pg_get_functiondef('private.self_checkout(text,jsonb,text)'::regprocedure) b,
 pg_get_functiondef('private.member_suspend_mark(text,uuid,uuid,text)'::regprocedure) c,(select string_agg(column_name,',' order by column_name) from information_schema.columns where table_name='customer_accounts') cols`)).rows[0];
// 正式站修補檔套在「舊版」（拿掉停權）後要跟 canonical 一樣；重跑不改。
test('停權：修補檔套在舊版後與 canonical 相同，重跑不改',async()=>{
 const now=await read('supabase/review/self-checkout.sql'),patch=await read('supabase/review/member-suspend.sql');
 let old=now;const drop=(a,b='')=>{assert.equal(old.split(a).length,2,a.slice(0,60));old=old.replace(a,b)};
 drop(" -- 停權（member-suspend.sql）：Edge Function 記錄並封鎖登入；self_checkout 也會擋。\n suspended_at timestamptz,\n suspended_reason text check(suspended_reason is null or length(suspended_reason)<=200),\n");
 drop("'suspended_at',a.suspended_at,'suspended_reason',a.suspended_reason,\n   'is_admin',exists(select 1 from public.admin_profiles p where p.user_id=a.user_id),");
 drop(" if p_action='admins' then\n  select coalesce(jsonb_agg(jsonb_build_object('user_id',p.user_id,'email',x.email,'created_at',x.created_at) order by x.created_at),'[]')\n  into r from public.admin_profiles p left join auth.users x on x.id=p.user_id;\n  return r;\n end if;\n");
 drop("\n  if account.suspended_at is not null and p_action not in('config','throttle') then raise sqlstate 'PT403' using message='Account suspended';end if;");
 const s=old.indexOf('\n-- Called only by the members Edge Function (service role): suspend'),e=old.indexOf('to service_role;',old.indexOf('public.member_suspend_mark(text,uuid,uuid,text) to service_role'))+'to service_role;'.length;old=old.slice(0,s)+old.slice(e);
 const oldDb=await build(old);await oldDb.exec(patch);const newDb=await build(now);const want=await defs(newDb);
 assert.deepEqual(await defs(oldDb),want);await newDb.exec(patch);assert.deepEqual(await defs(newDb),want);
});
test('停權：只有管理員能停權、管理員不能被停權、停權會員不能下單，解除後恢復；名單含管理員',async()=>{
 const db=await build(await read('supabase/review/self-checkout.sql'));await db.exec(await read('supabase/review/member-suspend.sql'));
 const q=async(s,a=[])=>(await db.query(s,a)).rows;const ADMIN='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
 await q(`insert into auth.users(id,email) values($1,'owner@test.invalid')`,[ADMIN]);
 const M=(await q(`insert into auth.users(email,raw_user_meta_data) values('m@test.invalid','{"wj_member":"true","line_name":"小明"}') returning id`))[0].id;
 const mark=(act,actor,user,reason=null)=>q('select private.member_suspend_mark($1,$2,$3,$4) r',[act,actor,user,reason]);
 await assert.rejects(mark('suspend',M,M),/insufficient|privilege|permission/i,'a member cannot suspend');
 await assert.rejects(mark('suspend',ADMIN,ADMIN),/admins cannot be suspended/);
 await mark('suspend',ADMIN,M,'拿舊明細');
 const row=(await q('select suspended_at,suspended_reason from customer_accounts where user_id=$1',[M]))[0];assert.ok(row.suspended_at);assert.equal(row.suspended_reason,'拿舊明細');
 await assert.rejects(q(`select private.self_checkout('my_orders',$1::jsonb,null)`,[JSON.stringify({member_user_id:M})]),/Account suspended/);
 assert.ok((await q(`select private.self_checkout('config',$1::jsonb,null) r`,[JSON.stringify({member_user_id:M})]))[0].r,'config still works');
 await mark('unsuspend',ADMIN,M);assert.equal((await q('select suspended_at from customer_accounts where user_id=$1',[M]))[0].suspended_at,null);
 await q(`select private.self_checkout('my_orders',$1::jsonb,null)`,[JSON.stringify({member_user_id:M})]);
 assert.equal((await q(`select count(*)::int n from audit_logs where action in('member_suspended','member_unsuspended')`))[0].n,2);
 await db.exec(`select set_config('request.jwt.claim.sub','${ADMIN}',false)`);await db.exec('set role authenticated');
 const list=(await q(`select public.admin_members('list','{}') r`))[0].r,admins=(await q(`select public.admin_members('admins','{}') r`))[0].r;await db.exec('reset role');
 assert.equal(list[0].suspended_at,null);assert.equal(list[0].is_admin,false);assert.deepEqual(admins.map(a=>a.email),['owner@test.invalid']);
});
test('停權的會員登入時看到「帳號已停權」，不是「密碼不正確」',async()=>{
 const {createMemberService}=await import('../member-service.mjs');
 const store=new Map(),storage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)};
 const fetcher=async()=>new Response(JSON.stringify({code:400,error_code:'user_banned',msg:'User is banned'}),{status:400});
 await assert.rejects(createMemberService({storage,fetcher}).signIn('m@test.invalid','12345678','captcha'),e=>e.code==='suspended'&&/停權/.test(e.message));
});
