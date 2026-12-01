import test from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';import {PGlite} from '@electric-sql/pglite';
// The test-project stand-in for the admin order detail (supabase/review/staging-admin-orders.sql), run in
// the same order as on wujacky-staging: Supabase stand-ins, staging-base, self-checkout, staging-extra.
const read=f=>readFile(new URL('../'+f,import.meta.url),'utf8');
test('test-project order detail: mark paid, ready, complete, cancel; admin only; retries are safe',async t=>{
 const fx=await read('tests/checkout-fixture.sql'),a=fx.indexOf('-- BEGIN SUPABASE STAND-INS'),b=fx.indexOf('\n',fx.indexOf('-- END SUPABASE STAND-INS'))+1;
 const db=new PGlite();await db.exec(fx.slice(a,b));
 for(const f of ['supabase/review/staging-base.sql','supabase/review/self-checkout.sql','supabase/review/staging-extra.sql','supabase/review/staging-admin-orders.sql'])await db.exec(await read(f));
 const q=async(s,args=[])=>(await db.query(s,args)).rows;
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

 await t.test('mark paid: awaiting payment -> record the receipt -> ready -> complete deducts stock once',async()=>{
  const o=await create();let row=await order(o.id);
  await op(ADMIN,'transition_order',{id:o.id,expected_updated_at:row.updated_at,status:'awaiting_payment',reason:'客人已回報，核對中'});
  row=await order(o.id);assert.equal(row.status,'awaiting_payment');
  const request=crypto.randomUUID(),payment={id:o.id,expected_updated_at:row.updated_at,kind:'receipt',amount_twd:80,occurred_at:new Date().toISOString(),reference_private:'測試帳戶末五碼 12345',allow_overpayment:false,reason:'核對截圖與入帳'};
  await op(ADMIN,'record_payment',payment,request);
  assert.deepEqual(await op(ADMIN,'record_payment',payment,request),{id:o.id,received:80},'a retry returns the first result');
  row=await order(o.id);assert.equal(row.received_amount_twd,80,'recorded once');assert.equal((await q('select count(*)::int n from order_payments where order_id=$1',[o.id]))[0].n,1);
  await as(ADMIN,()=>q('select public.admin_checkout($1,$2::jsonb)',['ready',JSON.stringify({id:o.id,version:row.updated_at})]));
  row=await order(o.id);assert.equal(row.status,'arrived_for_check');
  const before=await stock();await op(ADMIN,'complete_order',{id:o.id,expected_updated_at:row.updated_at});
  assert.equal((await order(o.id)).status,'completed');assert.equal(await stock(),before-1);
  const history=await as(ADMIN,()=>q("select action from audit_logs where entity_type='order' and entity_id=$1 order by created_at",[o.id]));
  assert.ok(['order_status_changed','payment_recorded','checkout_ready','order_completed_stock_deducted'].every(a=>history.some(h=>h.action===a)),JSON.stringify(history));
 });
 await t.test('mark paid in one step: awaiting payment -> paid with amount, time and reference',async()=>{
  const o=await create();let row=await order(o.id);
  await op(ADMIN,'transition_order',{id:o.id,expected_updated_at:row.updated_at,status:'awaiting_payment',reason:'核對中的訂單'});row=await order(o.id);
  await assert.rejects(op(ADMIN,'transition_order',{id:o.id,expected_updated_at:row.updated_at,status:'paid_awaiting_purchase',reason:'已收款',received_amount_twd:79,received_at:new Date().toISOString(),payment_reference_private:'x'}),/Full payment/);
  await op(ADMIN,'transition_order',{id:o.id,expected_updated_at:row.updated_at,status:'paid_awaiting_purchase',reason:'已收款',received_amount_twd:80,received_at:new Date().toISOString(),payment_reference_private:'末五碼 54321'});
  row=await order(o.id);assert.equal(row.status,'paid_awaiting_purchase');assert.equal(row.received_amount_twd,80);
 });
 await t.test('cancel releases the reservation; cancelling after money arrived is refused',async()=>{
  const o=await create(),before=await held();let row=await order(o.id);
  await op(ADMIN,'transition_order',{id:o.id,expected_updated_at:row.updated_at,status:'cancelled',reason:'客人要求取消'});
  row=await order(o.id);assert.equal(row.status,'cancelled');assert.equal(row.cancellation_reason,'客人要求取消');assert.equal(await held(),before-1);
  const p=await create();row=await order(p.id);await op(ADMIN,'transition_order',{id:p.id,expected_updated_at:row.updated_at,status:'awaiting_payment',reason:'核對中的訂單'});row=await order(p.id);
  await op(ADMIN,'record_payment',{id:p.id,expected_updated_at:row.updated_at,kind:'receipt',amount_twd:80,occurred_at:new Date().toISOString(),reference_private:'ref',reason:'已收款'});row=await order(p.id);
  await assert.rejects(op(ADMIN,'transition_order',{id:p.id,expected_updated_at:row.updated_at,status:'cancelled',reason:'想取消'}),/refund it before cancelling/);
 });
 await t.test('8591: open the listing, then cancel it from the detail',async()=>{
  const o=await create('p8591',{p8591_member:'1234567'});
  const opened=await as(ADMIN,async()=>(await q('select public.admin_checkout($1,$2::jsonb) r',['open_store',JSON.stringify({id:o.id})]))[0].r);assert.ok(opened.p8591.store_until);
  const row=await order(o.id);await op(ADMIN,'transition_order',{id:o.id,expected_updated_at:row.updated_at,status:'cancelled',reason:'客人沒有在 8591 下標'});
  assert.equal((await order(o.id)).status,'cancelled');
 });
 await t.test('stale page, unsupported actions and overpayment are refused',async()=>{
  const o=await create();let row=await order(o.id);
  await assert.rejects(op(ADMIN,'transition_order',{id:o.id,expected_updated_at:'2000-01-01T00:00:00Z',status:'awaiting_payment',reason:'過期頁面'}),e=>e.code==='PT409');
  await assert.rejects(op(ADMIN,'save_order',{id:o.id}),e=>e.code==='0A000');
  await assert.rejects(op(ADMIN,'transition_order',{id:o.id,expected_updated_at:row.updated_at,status:'refund_pending',reason:'不支援'}),e=>e.code==='0A000');
  await op(ADMIN,'transition_order',{id:o.id,expected_updated_at:row.updated_at,status:'awaiting_payment',reason:'核對中的訂單'});row=await order(o.id);
  await assert.rejects(op(ADMIN,'record_payment',{id:o.id,expected_updated_at:row.updated_at,kind:'receipt',amount_twd:81,occurred_at:new Date().toISOString(),reference_private:'ref',reason:'多收了'}),/more than is still due/);
  await assert.rejects(op(ADMIN,'record_payment',{id:o.id,expected_updated_at:row.updated_at,kind:'refund',amount_twd:1,occurred_at:new Date().toISOString(),reference_private:'ref',reason:'退款'}),e=>e.code==='0A000');
 });
 await t.test('only admins: members and signed-out visitors can neither act nor read payments, purchases or history',async()=>{
  const o=await create();const row=await order(o.id);
  await assert.rejects(op(OTHER,'transition_order',{id:o.id,expected_updated_at:row.updated_at,status:'cancelled',reason:'不是管理員'}),/Store admin only|insufficient_privilege/);
  await assert.rejects(op(null,'transition_order',{id:o.id,status:'cancelled',reason:'未登入'}),/permission denied/);
  assert.equal((await order(o.id)).status,'pending_review','nothing changed');
  for(const table of ['order_payments','purchase_batches','audit_logs','orders','inventory_valuations']){
   assert.equal((await as(OTHER,()=>q(`select * from public.${table}`))).length,0,'member: '+table);
   await assert.rejects(as(null,()=>q(`select * from public.${table}`)).then(r=>{if(r.length===0)throw Error('permission denied (no rows)')}),/permission denied/,'signed out: '+table);
  }
  assert.ok((await as(ADMIN,()=>q('select * from public.order_payments'))).length>0,'admin reads payments');
  await assert.rejects(as(ADMIN,()=>q("insert into public.order_payments(order_id,kind,amount_twd,occurred_at,reference_private) values($1,'receipt',1,now(),'x')",[o.id])),/row-level security|permission/,'no direct writes, even for admins');
 });
 await db.close();
});
