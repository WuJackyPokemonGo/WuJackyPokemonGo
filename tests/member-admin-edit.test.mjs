import test from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';import {PGlite} from '@electric-sql/pglite';
import {memberCard,memberEditPayload} from '../member-roster.mjs';
const read=f=>readFile(new URL('../'+f,import.meta.url),'utf8');
async function build(sc){const fx=await read('tests/checkout-fixture.sql'),a=fx.indexOf('-- BEGIN SUPABASE STAND-INS'),b=fx.indexOf('\n',fx.indexOf('-- END SUPABASE STAND-INS'))+1;
 const db=new PGlite();await db.exec(fx.slice(a,b));await db.exec(await read('supabase/review/staging-base.sql'));await db.exec(sc);return db}
const def=async db=>(await db.query(`select pg_get_functiondef('private.admin_members(text,jsonb)'::regprocedure) d`)).rows[0].d;
// 把 canonical 退回「還沒有後台編輯」的版本，模擬正式站現況。
function withoutEdit(now){let old=now;const drop=(a,b='')=>{assert.equal(old.split(a).length,2,a.slice(0,60));old=old.replace(a,b)};
 const t=now.indexOf('-- 後台備註名／備註（member-admin-edit.sql，Jacky 12/11）：客人看不到'),te=now.indexOf('\n',now.indexOf('revoke all on table private.member_admin_notes'))+1;old=old.slice(0,t)+old.slice(te);
 drop("   'admin_nickname',n.nickname,'admin_note',n.note,\n");
 drop("  -- 後台備註名／備註（member-admin-edit.sql，Jacky 12/11）：只有後台看得到，搜尋也找得到。\n  left join private.member_admin_notes n on n.user_id=a.user_id\n");
 drop("\n   or a.fb_name ilike '%'||(p_payload->>'q')||'%' or n.nickname ilike '%'||(p_payload->>'q')||'%' or n.note ilike '%'||(p_payload->>'q')||'%';",";");
 const u=old.indexOf(" -- 後台編輯會員（member-admin-edit.sql"),ue=old.indexOf(" raise invalid_parameter_value using message='Unknown member action';");old=old.slice(0,u)+old.slice(ue);
 return old}
test('後台編輯會員：修補檔套在舊版後與 canonical 相同，重跑不改',async()=>{
 const now=await read('supabase/review/self-checkout.sql'),patch=await read('supabase/review/member-admin-edit.sql');
 const oldDb=await build(withoutEdit(now));await oldDb.exec(patch);const newDb=await build(now);const want=await def(newDb);
 assert.equal(await def(oldDb),want);await oldDb.exec(patch);assert.equal(await def(oldDb),want);await newDb.exec(patch);assert.equal(await def(newDb),want);
});
test('後台編輯會員：只有管理員能改、備註客人看不到、只改有給的欄位、留紀錄、搜尋找得到備註名',async()=>{
 const db=await build(await read('supabase/review/self-checkout.sql'));const q=async(s,a=[])=>(await db.query(s,a)).rows;
 const ADMIN='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';await q(`insert into auth.users(id,email) values($1,'owner@test.invalid')`,[ADMIN]);
 const M=(await q(`insert into auth.users(email,raw_user_meta_data) values('m@test.invalid','{"wj_member":"true","line_name":"🐱🐱","line_id":"cat01"}') returning id`))[0].id;
 const as=async(u,fn)=>{await db.exec(`select set_config('request.jwt.claim.sub','${u}',false)`);await db.exec('set role authenticated');try{return await fn()}finally{await db.exec('reset role')}};
 const call=(u,action,p)=>as(u,async()=>(await q(`select public.admin_members($1,$2::jsonb) r`,[action,JSON.stringify(p)]))[0].r);
 await assert.rejects(call(M,'update',{user_id:M,admin_nickname:'x'}),/insufficient|privilege|permission/i,'a member cannot edit');
 const after=await call(ADMIN,'update',{user_id:M,admin_nickname:' 阿明（台中） ',admin_note:'沒加 LINE，用 FB 聯絡',fb_name:'Ming Chen'});
 assert.deepEqual(after,{line_name:'🐱🐱',line_id:'cat01',fb_name:'Ming Chen',admin_nickname:'阿明（台中）',admin_note:'沒加 LINE，用 FB 聯絡'});
 // 只改有給的欄位；空白＝清掉
 const again=await call(ADMIN,'update',{user_id:M,line_id:'',admin_note:''});
 assert.equal(again.line_id,null);assert.equal(again.admin_note,null);assert.equal(again.admin_nickname,'阿明（台中）');assert.equal(again.line_name,'🐱🐱');
 await assert.rejects(call(ADMIN,'update',{user_id:M,line_name:'  '}),/check|violat/i,'LINE 名稱不能空白');
 await assert.rejects(call(ADMIN,'update',{user_id:'00000000-0000-4000-8000-000000000000',admin_nickname:'x'}),/not found/i);
 const logs=await q(`select action,before_data,after_data from audit_logs where entity_id=$1 and action='member_admin_edit'`,[M]);assert.equal(logs.length,2);assert.equal(logs[0].before_data.admin_nickname,null);
 const list=await call(ADMIN,'list',{q:'台中'});assert.equal(list.length,1);assert.equal(list[0].admin_nickname,'阿明（台中）');
 assert.equal((await call(ADMIN,'list',{q:'Ming'})).length,1,'FB 名稱也搜得到');
 // 客人登入後也能自己改 LINE 名稱／LINE ID／FB（會員中心），不會動到後台備註名
 await as(M,()=>q(`update customer_accounts set line_name='小明',line_id='ming',fb_name=null where user_id=$1`,[M]));
 const mine=(await call(ADMIN,'list',{}))[0];assert.equal(mine.line_name,'小明');assert.equal(mine.line_id,'ming');assert.equal(mine.admin_nickname,'阿明（台中）');
 await as(M,()=>q(`update customer_accounts set must_change_password=false where user_id=$1`,[M])).then(()=>assert.fail('member must not change other columns'),e=>assert.match(e.message,/permission|denied/i));
 // 客人自己讀不到後台備註
 await as(M,async()=>{await assert.rejects(q('select * from private.member_admin_notes'),/permission|denied/i);const own=(await q('select * from customer_accounts'))[0];assert.ok(!('admin_nickname' in own)&&!('nickname' in own))});
});
test('會員卡：有備註名時名字用備註名，原本名字小字顯示',()=>{
 assert.deepEqual([memberCard({line_name:'🐱🐱',admin_nickname:'阿明'}).name,memberCard({line_name:'🐱🐱',admin_nickname:'阿明'}).original],['阿明','🐱🐱']);
 assert.equal(memberCard({line_name:'🐱🐱'}).original,'');
});
test('編輯表單：只送改過的欄位，LINE 名稱不能空白',()=>{
 const m={line_name:'🐱',line_id:'a',fb_name:null,admin_nickname:null,admin_note:null};
 assert.deepEqual(memberEditPayload(m,{line_name:'🐱',line_id:'a',fb_name:'',admin_nickname:'阿明',admin_note:''}),{admin_nickname:'阿明'});
 assert.deepEqual(memberEditPayload(m,{line_name:'🐱',line_id:' ',fb_name:'',admin_nickname:'',admin_note:''}),{line_id:''});
 assert.throws(()=>memberEditPayload(m,{line_name:' ',line_id:'a',fb_name:'',admin_nickname:'',admin_note:''}),/LINE 名稱/);
 assert.throws(()=>memberEditPayload(m,{line_name:'🐱',line_id:'a',fb_name:'',admin_nickname:'x'.repeat(51),admin_note:''}),/備註名/);
});
