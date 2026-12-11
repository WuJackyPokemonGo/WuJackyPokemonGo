import test from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';import {PGlite} from '@electric-sql/pglite';
import {memberCard,changeLines} from '../member-roster.mjs';import {withoutChanges} from './member-sql-versions.mjs';
const read=f=>readFile(new URL('../'+f,import.meta.url),'utf8');
async function build(sc){const fx=await read('tests/checkout-fixture.sql'),a=fx.indexOf('-- BEGIN SUPABASE STAND-INS'),b=fx.indexOf('\n',fx.indexOf('-- END SUPABASE STAND-INS'))+1;
 const db=new PGlite();await db.exec(fx.slice(a,b));await db.exec(await read('supabase/review/staging-base.sql'));
 await db.exec('alter table public.audit_logs add column if not exists created_at timestamptz not null default now()');await db.exec(sc);return db}
const defs=async db=>(await db.query(`select pg_get_functiondef('private.admin_members(text,jsonb)'::regprocedure) a,pg_get_functiondef('private.member_profile_track()'::regprocedure) b,
 (select string_agg(tgname,',') from pg_trigger where tgrelid='public.customer_accounts'::regclass and not tgisinternal) t`)).rows[0];
test('客人改資料提醒：修補檔套在舊版後與 canonical 相同，重跑不改',async()=>{
 const now=await read('supabase/review/self-checkout.sql'),patch=await read('supabase/review/member-profile-changes.sql');
 const oldDb=await build(withoutChanges(now));await oldDb.exec(patch);const newDb=await build(now);const want=await defs(newDb);
 assert.deepEqual(await defs(oldDb),want);await oldDb.exec(patch);assert.deepEqual(await defs(oldDb),want);
});
test('客人改資料提醒：客人自己改才記、後台改不算提醒、按知道了才消失、紀錄保留、客人讀不到',async()=>{
 const db=await build(await read('supabase/review/self-checkout.sql'));const q=async(s,a=[])=>(await db.query(s,a)).rows;
 const ADMIN='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';await q(`insert into auth.users(id,email) values($1,'owner@test.invalid')`,[ADMIN]);
 const M=(await q(`insert into auth.users(email,raw_user_meta_data) values('m@test.invalid','{"wj_member":"true","line_name":"🐱🐱","line_id":"cat01"}') returning id`))[0].id;
 const as=async(u,fn)=>{await db.exec(`select set_config('request.jwt.claim.sub','${u}',false)`);await db.exec('set role authenticated');try{return await fn()}finally{await db.exec('reset role')}};
 const call=(action,p)=>as(ADMIN,async()=>(await q(`select public.admin_members($1,$2::jsonb) r`,[action,JSON.stringify(p)]))[0].r);
 const me=async()=>(await call('list',{})).find(x=>x.user_id===M);
 assert.deepEqual((await me()).unseen_changes,[]);
 // 客人送出沒改的表單：不算
 await as(M,()=>q(`update customer_accounts set line_name='🐱🐱',line_id='cat01' where user_id=$1`,[M]));assert.equal((await me()).unseen_changes.length,0);
 await as(M,()=>q(`update customer_accounts set line_name='小明' where user_id=$1`,[M]));
 let c=(await me()).unseen_changes;assert.equal(c.length,1);assert.equal(c[0].before.line_name,'🐱🐱');assert.equal(c[0].after.line_name,'小明');
 // 後台自己改的不提醒（已記在 audit_logs）
 await call('update',{user_id:M,admin_nickname:'阿明'});assert.equal((await me()).unseen_changes.length,1);
 await as(M,()=>q(`update customer_accounts set fb_name='Ming' where user_id=$1`,[M]));assert.equal((await me()).unseen_changes.length,2);
 // 客人讀不到紀錄
 await as(M,async()=>{await assert.rejects(q('select * from private.member_profile_changes'),/permission|denied/i)});
 await assert.rejects(as(M,()=>q(`select public.admin_members('seen',$1::jsonb)`,[JSON.stringify({user_id:M})]),/insufficient|privilege|permission/i));
 await call('seen',{user_id:M});assert.deepEqual((await me()).unseen_changes,[]);assert.equal((await me()).admin_nickname,'阿明','知道了不會清掉備註名');
 const h=await call('history',{user_id:M});assert.deepEqual(h.map(x=>x.by).sort(),['member','member','owner']);
 // 之後再改又會出現
 await as(M,()=>q(`update customer_accounts set line_id='ming2' where user_id=$1`,[M]));assert.equal((await me()).unseen_changes.length,1);
});
test('卡片：客人改名顯示「改名」＋原名；只改 LINE ID／FB 顯示「改資料」',()=>{
 const ch=[{at:'2026-12-11T03:00:00Z',before:{line_name:'🐱🐱',line_id:'a',fb_name:null},after:{line_name:'小明',line_id:'a',fb_name:null}},{at:'2026-12-11T04:00:00Z',before:{line_name:'小明',line_id:'a',fb_name:null},after:{line_name:'明明',line_id:'a',fb_name:null}}];
 const c=memberCard({line_name:'明明',unseen_changes:ch});assert.ok(c.tags.includes('改名'));assert.equal(c.name,'明明');assert.equal(c.original,'原：🐱🐱');
 const n=memberCard({line_name:'明明',admin_nickname:'阿明',unseen_changes:ch});assert.equal(n.name,'阿明');assert.equal(n.original,'明明（原：🐱🐱）');
 const f=memberCard({line_name:'x',unseen_changes:[{at:'2026-12-11T03:00:00Z',before:{line_name:'x',line_id:'a',fb_name:null},after:{line_name:'x',line_id:'b',fb_name:null}}]});assert.ok(f.tags.includes('改資料'));assert.equal(f.original,'');
 assert.ok(!memberCard({line_name:'x'}).tags.includes('改名'));
 assert.deepEqual(changeLines(ch[0]),['LINE 名稱：🐱🐱 → 小明']);
 assert.deepEqual(changeLines({before:{line_name:'x',line_id:null,fb_name:'F'},after:{line_name:'x',line_id:'id1',fb_name:null}}),['LINE ID：（空白） → id1','FB：F → （空白）']);
});
