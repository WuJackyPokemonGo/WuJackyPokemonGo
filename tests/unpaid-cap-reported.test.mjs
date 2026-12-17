// 已回報付款、還沒核對的訂單也算進每位買家未付款上限（unpaid-cap-reported.sql，資安掃描 12/17）。
// 回報假付款不能再拿來繞過上限、一直占著庫存；Jacky 核對收款或取消後就不算。
import test from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';import {PGlite} from '@electric-sql/pglite';
const read=f=>readFile(new URL('../'+f,import.meta.url),'utf8');
const fixture=await read('tests/checkout-fixture.sql'),sql=await read('supabase/review/self-checkout.sql'),patch=await read('supabase/review/unpaid-cap-reported.sql');
function beforePatch(src){let old=src;
 for(const m of patch.matchAll(/src:=replace\(src,\$(a\d+)\$([\s\S]*?)\$\1\$,\$(b\d+)\$([\s\S]*?)\$\3\$\);/g)){assert.equal(old.split(m[4]).length,2,m[4].slice(0,60));old=old.replace(m[4],m[2])}
 assert.notEqual(old,src);return old}
const def=async db=>(await db.query(`select pg_get_functiondef('private.self_checkout(text,jsonb,text)'::regprocedure) d`)).rows[0].d;
test('未付款上限：修補檔套在舊版後與 canonical 相同，重跑不改',async()=>{
 const oldDb=new PGlite();await oldDb.exec(fixture);await oldDb.exec(beforePatch(sql));
 const newDb=new PGlite();await newDb.exec(fixture);await newDb.exec(sql);const want=await def(newDb);
 assert.notEqual(await def(oldDb),want);await oldDb.exec(patch);assert.equal(await def(oldDb),want);
 await oldDb.exec(patch);assert.equal(await def(oldDb),want);await newDb.exec(patch);assert.equal(await def(newDb),want);
});
test('未付款上限：已回報未核對的也算；核對收款或取消後就不算',async t=>{
 const db=new PGlite();await db.exec(fixture);await db.exec(sql);
 const query=async(s,args=[])=>(await db.query(s,args)).rows;
 const api=async(action,payload={},secret='a'.repeat(64))=>{if(action==='report'&&payload.report&&!('proofs' in payload.report)){const path=payload.id+'/'+crypto.randomUUID()+'.jpg';await query("insert into storage.objects(bucket_id,name) values('payment-proofs',$1)",[path]);payload={...payload,report:{...payload.report,proofs:[path]}}}return (await query('select private.self_checkout($1,$2::jsonb,$3) data',[action,JSON.stringify(payload),secret]))[0].data};
 const admin=async(action,payload={})=>(await query('select private.admin_checkout($1,$2::jsonb) data',[action,JSON.stringify(payload)]))[0].data;
 const pid='55555555-5555-4555-8555-555555555555';await query("insert into products(id,sku,name_zh) values($1,'CAP','上限測試')",[pid]);await query('insert into inventory_balances values($1,10,now())',[pid]);await query('insert into inventory_valuations values($1,10)',[pid]);
 const order=(over={})=>({request_id:crypto.randomUUID(),line_id:'line-x',line_name:'買家',email:`g${Math.random().toString(36).slice(2,8)}@example.com`,fb_name:'',note:'',payment_method:'bank',accepted_terms:true,terms_version:'2026-12-01',items:[{id:pid,qty:1,expected_price:80}],...over});
 await db.exec("select set_config('request.jwt.claim.sub','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',false)");
 let s=await admin('settings');
 s=await admin('save_settings',{version:s.version,config:{...s.config,enabled:true,allow_guest_checkout:true,turnstile_site_key:'test_public_key_12345',payment_methods:{...s.config.payment_methods,bank:{bank_name:'測試銀行',bank_code:'004',bank_account:'0000012345',account_name:'測試'}}}});
 assert.equal(s.config.max_unpaid_per_buyer,1);
 const report={amount:80,last_five:'12345',paid_at:new Date().toISOString()};
 const shift=(oid,expr)=>query(`update app_settings set value=value||jsonb_build_object('hold_until',(${expr})::text) where key=$1`,['checkout_order:'+oid]);
 const version=async oid=>(await query('select updated_at from orders where id=$1',[oid]))[0].updated_at;
 await t.test('同 Email：回報付款後仍不能再下第二筆',async()=>{
  const email='reported@example.com',a=order({email});await api('create',a);await api('report',{id:a.request_id,report});
  await assert.rejects(api('create',order({email})),/Too many unpaid/);
 });
 await t.test('同裝置指紋：回報付款後仍不能再下第二筆；就算付款／回報期限都過了也一樣',async()=>{
  const fp='c'.repeat(64),a=order({client_fingerprint:fp});await api('create',a);await api('report',{id:a.request_id,report});
  await shift(a.request_id,"now()-interval '3 days'");
  await assert.rejects(api('create',order({client_fingerprint:fp})),/Too many unpaid/);
 });
 await t.test('Jacky 取消那筆已回報的單後，同一人可以再下單',async()=>{
  const email='cancelled@example.com',a=order({email});await api('create',a);await api('report',{id:a.request_id,report});
  await assert.rejects(api('create',order({email})),/Too many unpaid/);
  await admin('cancel',{id:a.request_id,version:await version(a.request_id),reason:'查無款項'});
  const ok=await api('create',order({email}));assert.equal(ok.status,'pending_review');
 });
 await t.test('實收金額大於 0（已核對收款）就不算未付款',async()=>{
  const email='paid@example.com',a=order({email});await api('create',a);await api('report',{id:a.request_id,report});
  await query('update orders set received_amount_twd=80 where id=$1',[a.request_id]);
  const ok=await api('create',order({email}));assert.equal(ok.status,'pending_review');
 });
 await t.test('沒回報、付款與回報期限都過了的單不算（等自動取消）',async()=>{
  const email='late@example.com',a=order({email});await api('create',a);await shift(a.request_id,"now()-interval '3 days'");
  const ok=await api('create',order({email}));assert.equal(ok.status,'pending_review');
 });
});
