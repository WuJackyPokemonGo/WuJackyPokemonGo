import {withoutOverseas} from './overseas-revert.mjs';import test from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';import {PGlite} from '@electric-sql/pglite';
// The test-project stand-in for the admin order detail (supabase/review/staging-admin-orders.sql), run in
// the same order as on wujacky-staging: Supabase stand-ins, staging-base, self-checkout, staging-extra.
const read=f=>readFile(new URL('../'+f,import.meta.url),'utf8');
test('one-click owner actions: confirm payment, complete without costs, cancel with reason',async t=>{
 const fx=await read('tests/checkout-fixture.sql'),a=fx.indexOf('-- BEGIN SUPABASE STAND-INS'),b=fx.indexOf('\n',fx.indexOf('-- END SUPABASE STAND-INS'))+1;
 const db=new PGlite();await db.exec(fx.slice(a,b));
 for(const f of ['supabase/review/staging-base.sql','supabase/review/self-checkout.sql','supabase/review/staging-extra.sql','supabase/review/staging-admin-orders.sql'])await db.exec(await read(f));
 const q=async(s,args=[])=>(await db.query(s,args)).rows;
 // The test-project stand-in has no payment ledger sync; load production's (supabase/production/finance.sql).
 {const fin=await read('supabase/production/finance.sql'),a=fin.indexOf('create or replace function private.sync_order_money'),b=fin.indexOf('$$;',a)+3;await db.exec(fin.slice(a,b))}
 const ADMIN='ad000000-0000-4000-8000-000000000001',OTHER='0e000000-0000-4000-8000-000000000002';
 await q('insert into public.admin_profiles values($1)',[ADMIN]);
 await q(`update app_settings set value=value||'{"allow_guest_checkout":true}' where key='self_checkout'`);
 const as=async(uid,fn)=>{await db.exec(`select set_config('request.jwt.claim.sub','${uid??''}',false)`);await db.exec(uid?'set role authenticated':'set role anon');try{return await fn()}finally{await db.exec('reset role')}};
 const op=(uid,action,payload,request=crypto.randomUUID())=>as(uid,async()=>(await q('select public.admin_store_operation($1,$2::jsonb,$3) r',[action,JSON.stringify(payload),request]))[0].r);
 const P80='50000000-0000-4000-8000-000000000001';
 const create=async(method='bank',extra={})=>(await q('select private.self_checkout($1,$2::jsonb,$3) r',['create',JSON.stringify({request_id:crypto.randomUUID(),line_id:'line',line_name:'測試',email:`t${Math.random().toString(36).slice(2,8)}@test.invalid`,fb_name:'',note:'',payment_method:method,accepted_terms:true,terms_version:'2026-12-01',items:[{id:P80,qty:1,expected_price:80}],...extra}),'d'.repeat(64)]))[0].r;
 const order=async id=>(await q('select * from orders where id=$1',[id]))[0];
 const stock=async()=>(await q('select quantity_on_hand n from inventory_balances where product_id=$1',[P80]))[0].n;
 const held=async()=>Number((await q('select private.checkout_held($1) n',[P80]))[0].n);

 const ck=(uid,action,payload)=>as(uid,async()=>(await q('select public.admin_checkout($1,$2::jsonb) r',[action,JSON.stringify(payload)]))[0].r);
 await t.test('confirm payment records the full total once and makes the order ready; complete deducts stock with no cost',async()=>{
  const h0=await held();const o=await create();await q('update order_items set unit_cost_snapshot_twd=null where order_id=$1',[o.id]);let row=await order(o.id);
  assert.equal(row.status,'pending_review');
  await assert.rejects(ck(OTHER,'confirm_payment',{id:o.id,version:row.updated_at}),/permission|privilege/);
  await assert.rejects(ck(ADMIN,'confirm_payment',{id:o.id,version:'2000-01-01T00:00:00Z'}),/changed/);
  const snap=await ck(ADMIN,'confirm_payment',{id:o.id,version:row.updated_at});
  assert.equal(snap.status,'arrived_for_check');assert.equal(snap.received,80);
  assert.equal((await ck(ADMIN,'confirm_payment',{id:o.id,version:row.updated_at})).status,'arrived_for_check','a retry is a no-op');
  assert.equal((await q("select count(*)::int n from order_payments where order_id=$1 and kind='receipt'",[o.id]))[0].n,1);
  assert.equal(await held(),h0+1,'stock stays held after payment');
  row=await order(o.id);const before=await stock();
  const done=await ck(ADMIN,'complete',{id:o.id,version:row.updated_at});
  assert.equal(done.status,'completed');assert.equal(await stock(),before-1);assert.equal(await held(),h0);
  assert.equal((await q('select unit_cost_snapshot_twd c from order_items where order_id=$1',[o.id]))[0].c,null,'cost stays unknown, never invented');
  assert.equal((await ck(ADMIN,'complete',{id:o.id,version:row.updated_at})).status,'completed','a retry is a no-op');
  assert.equal(await stock(),before-1,'stock deducted once');
  const list=await ck(ADMIN,'list',{state:'completed'});assert.ok(list.orders.some(x=>x.id===o.id));
 });
 await t.test('cancel needs a reason, releases the hold, and refuses paid orders',async()=>{
  const h0=await held();const o=await create();let row=await order(o.id);assert.equal(await held(),h0+1);
  await assert.rejects(ck(ADMIN,'cancel',{id:o.id,version:row.updated_at,reason:' '}),/reason/);
  const snap=await ck(ADMIN,'cancel',{id:o.id,version:row.updated_at,reason:'客人改變心意'});
  assert.equal(snap.status,'cancelled');assert.equal(await held(),h0);
  row=await order(o.id);assert.equal(row.cancellation_reason,'客人改變心意');
  const p=await create();row=await order(p.id);await ck(ADMIN,'confirm_payment',{id:p.id,version:row.updated_at});row=await order(p.id);
  await assert.rejects(ck(ADMIN,'cancel',{id:p.id,version:row.updated_at,reason:'想取消'}),/refund/);
  assert.equal((await ck(ADMIN,'list',{state:'to_deliver'})).orders.filter(x=>x.id===p.id).length,1);
 });
 await t.test('confirm payment refuses closed orders',async()=>{
  const o=await create();let row=await order(o.id);await ck(ADMIN,'cancel',{id:o.id,version:row.updated_at,reason:'測試取消'});row=await order(o.id);
  await assert.rejects(ck(ADMIN,'confirm_payment',{id:o.id,version:row.updated_at}),/closed/);
 });
});
test('production patch carries the same admin_checkout body as self-checkout.sql',async()=>{
 const read=f=>readFile(new URL('../'+f,import.meta.url),'utf8');
 const canon=withoutOverseas(await read('supabase/review/self-checkout.sql'),await read('supabase/review/overseas-orders.sql')),patch=await read('supabase/review/checkout-one-click.sql');
 const body=(s,head)=>{const a=s.indexOf(head);return s.slice(a+head.length,s.indexOf('end $$;',a))};
 // Later patches on top of this one (checkout-payment-checks.sql adds 'checks') are stripped before comparing.
 const later=s=>s.replaceAll(",'checks',private.checkout_payment_checks(ord.id)",'').replaceAll(",'checks',private.checkout_payment_checks(t.id)",'')
  // payment-grace.sql adds the report_grace_minutes check.
  .replace("\n   or coalesce(cfg->>'report_grace_minutes','0')!~'^[0-9]{1,4}$' or ('0'||regexp_replace(coalesce(cfg->>'report_grace_minutes','0'),'[^0-9]','','g'))::numeric>1440",'')
  // terms-limit-12000.sql then terms-en-limit.sql raise the terms limits.
  .replace("length(coalesce(cfg->>'terms_zh','')) not between 1 and 6000","length(coalesce(cfg->>'terms_zh','')) not between 1 and 4000").replace("length(coalesce(cfg->>'terms_en','')) not between 1 and 12000","length(coalesce(cfg->>'terms_en','')) not between 1 and 8000")
  .replace("length(coalesce(cfg->>'terms_en','')) not between 1 and 8000","length(coalesce(cfg->>'terms_en','')) not between 1 and 4000");
 assert.equal(body(patch,'create or replace function private.admin_checkout(p_action text,p_payload jsonb)'),later(body(canon,'create function private.admin_checkout(p_action text,p_payload jsonb)')));
});
