// Advisor 草稿只在本機 PGlite 假資料驗證，不連正式資料庫。
import test from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';import {PGlite} from '@electric-sql/pglite';
const read=f=>readFile(new URL('../'+f,import.meta.url),'utf8');
const OWNER='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',MEMBER='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

test('公開函式仍給 anon；管理函式內有店主檢查；前台呼叫點還在',async()=>{
 const files=await Promise.all(['supabase/production/backup-health.sql','supabase/review/snapshot-version-cache.sql','supabase/production/analytics.sql','supabase/production/crm-threads.sql','supabase/review/crm-features.sql','scripts/supabase-health.mjs','snapshot-version.mjs','analytics.mjs','finance-ui.mjs','crm-ui.mjs'].map(read));
 const sql=files.slice(0,5).join('\n'),js=files.slice(5).join('\n');
 for(const name of ['backup_health','storefront_snapshot_version','track_store_event','track_background_event'])assert.match(js,new RegExp(name),name);
 for(const grant of ["grant execute on function public.backup_health()to anon,authenticated","grant execute on function public.storefront_snapshot_version() to anon,authenticated","grant execute on function public.track_store_event(text,uuid,uuid,uuid)to anon,authenticated","grant execute on function public.track_background_event(text,uuid,uuid,text) to anon,authenticated"])assert.match(sql,new RegExp(grant.replace(/[()]/g,'\\$&')),grant);
 assert.match(sql,/rate:'\|\|ip_hash/,'analytics rate limit');
 assert.match(sql,/interval '20 seconds'/,'snapshot cache');
 for(const fn of ['admin_analytics_report','admin_crm_import_suggestions','admin_crm_import_tasks','admin_crm_import_threads']){
  const at=sql.indexOf('function public.'+fn);assert.ok(at>=0,fn);
  assert.match(sql.slice(at,at+500),/is_store_admin\(\)/,fn+' checks admin');
 }
 assert.match(await read('supabase/review/advisor-hardening-20270101.sql'),/不撤銷/);
 assert.doesNotMatch(await read('supabase/review/advisor-hardening-20270101.sql'),/drop extension|alter extension/i);
});

test('RLS 改寫後語意相同，退回後回到原文；缺表時索引跳過',async()=>{
 const db=new PGlite();await db.exec(await read('tests/checkout-fixture.sql'));await db.exec(await read('supabase/review/self-checkout.sql'));
 const q=async(s,a=[])=>(await db.query(s,a)).rows;
 const policies=async()=>q("select policyname,qual,with_check from pg_policies where tablename='customer_accounts' order by 1");
 const before=await policies();
 await db.exec(await read('supabase/review/advisor-hardening-20270101.sql'));
 await db.exec(await read('supabase/review/advisor-hardening-20270101.sql'));
 const after=await policies();
 assert.match(after.find(p=>p.policyname==='customer_accounts_own_read').qual,/\( SELECT auth\.uid\(\)/);
 assert.match(after.find(p=>p.policyname==='customer_accounts_own_update').qual,/\( SELECT auth\.uid\(\)/);
 await q("insert into auth.users(id,email) values($1,'owner@test.invalid'),($2,'member@test.invalid')",[OWNER,MEMBER]);
 await q("insert into customer_accounts(user_id,line_id,line_name,email) values($1,'owner','店主','owner@test.invalid'),($2,'member','會員','member@test.invalid')",[OWNER,MEMBER]);
 await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub','${MEMBER}',false)`);
 assert.deepEqual((await q('select line_name from customer_accounts')).map(r=>r.line_name),['會員']);
 await db.exec('reset role');
 await db.exec(await read('supabase/review/advisor-hardening-20270101-rollback.sql'));
 assert.deepEqual(await policies(),before);
 await db.close();
});

test('CRM 與折扣表存在時補上外鍵索引，退回後刪除',async()=>{
 const db=new PGlite();
 for(const f of ['tests/checkout-fixture.sql','supabase/production/customer-roster.sql','supabase/production/customer-contacts.sql','supabase/production/crm-threads.sql','supabase/review/self-checkout.sql','supabase/review/crm-features.sql','supabase/review/discounts.sql'])await db.exec(await read(f));
 const q=async s=>(await db.query(s)).rows;
 await db.exec(await read('supabase/review/advisor-hardening-20270101.sql'));
 const names=(await q("select indexname from pg_indexes where indexname in ('discount_owner_user_idx','crm_cases_identity_idx','crm_cases_batch_idx','crm_deals_identity_idx','crm_deals_batch_idx','crm_followups_customer_idx','crm_identities_last_batch_idx','crm_inquiries_identity_idx','crm_inquiries_batch_idx','crm_stock_waits_customer_idx','crm_tasks_customer_idx') order by 1")).map(r=>r.indexname);
 assert.equal(names.length,11);
 await db.exec(await read('supabase/review/advisor-hardening-20270101-rollback.sql'));
 assert.equal((await q("select count(*)::int n from pg_indexes where indexname='crm_tasks_customer_idx'"))[0].n,0);
 await db.close();
});

test('非店主不能呼叫管理匯入或分析報表',async()=>{
 const db=new PGlite();
 for(const f of ['tests/checkout-fixture.sql','supabase/production/customer-roster.sql','supabase/production/customer-contacts.sql','supabase/production/crm-threads.sql','supabase/production/analytics.sql','supabase/review/crm-features.sql'])await db.exec(await read(f));
 await db.exec(`select set_config('request.jwt.claim.sub','${MEMBER}',false); set role authenticated`);
 const q=s=>db.query(s);
 await assert.rejects(()=>q("select public.admin_crm_import_threads(gen_random_uuid(),'[]')"),/insufficient_privilege|permission/);
 await assert.rejects(()=>q("select public.admin_crm_import_suggestions(gen_random_uuid(),'[]')"),/insufficient_privilege|permission/);
 await assert.rejects(()=>q("select public.admin_crm_import_tasks('[]')"),/insufficient_privilege|permission/);
 await assert.rejects(()=>q('select public.admin_analytics_report(current_date,current_date)'),/insufficient_privilege|permission/);
 await db.close();
});
