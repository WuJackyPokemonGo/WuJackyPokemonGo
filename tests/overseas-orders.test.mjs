import test from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';import {execFileSync} from 'node:child_process';import {PGlite} from '@electric-sql/pglite';
// 海外幣種直接送單＋確認收款實收金額（supabase/review/overseas-orders.sql；canonical self-checkout.sql）。
const read=f=>readFile(new URL('../'+f,import.meta.url),'utf8');
const FUNCS=['private.checkout_methods(jsonb)','private.self_checkout(text,jsonb,text)','private.checkout_8591_reminders()','private.checkout_snapshot(uuid)','private.checkout_order_guard()',
 'private.admin_checkout(text,jsonb)','private.admin_complete_order_and_deduct_stock(uuid,uuid)','private.checkout_overseas_methods()','private.checkout_is_overseas(text)'];
async function build(selfCheckout,extra=[]){
 const fx=await read('tests/checkout-fixture.sql'),a=fx.indexOf('-- BEGIN SUPABASE STAND-INS'),b=fx.indexOf('\n',fx.indexOf('-- END SUPABASE STAND-INS'))+1;
 const db=new PGlite();await db.exec(fx.slice(a,b));await db.exec(await read('supabase/review/staging-base.sql'));await db.exec(selfCheckout);
 for(const f of extra)await db.exec(await read(f));return db}
const defs=async db=>{const out=[];for(const f of FUNCS)out.push((await db.query(`select pg_get_functiondef('${f}'::regprocedure) d`)).rows[0].d);return out};
// 修補檔對照「它加進來那一版」的 canonical（94d55a5），不是今天的：之後的修補（戶名選填 12/08、付款回報寬限 12/11 等）會再改同一批函式。
const git=args=>execFileSync('git',args,{encoding:'utf8',cwd:new URL('..',import.meta.url).pathname});
test('海外送單：修補檔套在上一版後與 canonical 相同，重跑不改',async()=>{
 let old,now,patch;try{old=git(['show','5db35b1:supabase/review/self-checkout.sql']);now=git(['show','94d55a5:supabase/review/self-checkout.sql']);patch=git(['show','94d55a5:supabase/review/overseas-orders.sql'])}catch{return}// shallow clone without those commits
 assert.equal(patch,await read('supabase/review/overseas-orders.sql'),'overseas-orders.sql changed after 94d55a5: update the pinned commit');
 const oldDb=await build(old);await oldDb.exec(patch);const newDb=await build(now),want=await defs(newDb);
 assert.deepEqual(await defs(oldDb),want);await newDb.exec(patch);assert.deepEqual(await defs(newDb),want);await oldDb.exec(patch);assert.deepEqual(await defs(oldDb),want);
});
test('海外送單與實收金額',async t=>{
 const db=await build(await read('supabase/review/self-checkout.sql'),['supabase/review/staging-extra.sql','supabase/review/staging-admin-orders.sql']);
 const q=async(s,args=[])=>(await db.query(s,args)).rows;
 {const fin=await read('supabase/production/finance.sql'),a=fin.indexOf('create or replace function private.sync_order_money'),b=fin.indexOf('$$;',a)+3;await db.exec(fin.slice(a,b))}
 const ADMIN='ad000000-0000-4000-8000-000000000001';await q('insert into public.admin_profiles values($1)',[ADMIN]);
 await q(`update app_settings set value=value||'{"allow_guest_checkout":true,"discord_notify":true}' where key='self_checkout'`);
 const as=async(uid,fn)=>{await db.exec(`select set_config('request.jwt.claim.sub','${uid??''}',false)`);await db.exec(uid?'set role authenticated':'set role anon');try{return await fn()}finally{await db.exec('reset role')}};
 const ck=(action,payload)=>as(ADMIN,async()=>(await q('select public.admin_checkout($1,$2::jsonb) r',[action,JSON.stringify(payload)]))[0].r);
 const P80='50000000-0000-4000-8000-000000000001';
 const create=async(method='bank')=>(await q('select private.self_checkout($1,$2::jsonb,$3) r',['create',JSON.stringify({request_id:crypto.randomUUID(),line_id:'line',line_name:'測試',email:`t${Math.random().toString(36).slice(2,8)}@test.invalid`,fb_name:'',note:'',payment_method:method,accepted_terms:true,terms_version:'2026-12-01',items:[{id:P80,qty:1,expected_price:80}]}),'d'.repeat(64)]))[0].r;
 const order=async id=>(await q('select * from orders where id=$1',[id]))[0];
 const meta=async id=>(await q('select value v from app_settings where key=$1',['checkout_order:'+id]))[0].v;
 const setOverseas=on=>q(`update app_settings set value=jsonb_set(value,'{payment_methods,overseas}',$1::jsonb) where key='self_checkout'`,[JSON.stringify({enabled:on})]);

 await t.test('後台沒開海外付款就不能用海外方式下單',async()=>{
  await setOverseas(false);await assert.rejects(create('payme'),/not available/);
  await setOverseas(true);const cfg=(await q("select private.checkout_methods(value) m from app_settings where key='self_checkout'"))[0].m;
  for(const m of ['alipay_hk','payme','fps','alipay_cn','wechat','tng','paypal','wise','binance'])assert.ok(cfg.includes(m),m);
 });
 await t.test('海外單：保留不自動取消、不能回報、已聯繫後 24 小時、逾時取消',async()=>{
  await setOverseas(true);const o=await create('fps');
  assert.equal(o.hold_until,null,'held until contacted');assert.ok(o.overseas.due_at);assert.equal(o.overseas.contacted_at,null);
  await assert.rejects(q('select private.self_checkout($1,$2::jsonb,$3)',['report',JSON.stringify({id:o.id,report:{amount:80,paid_at:new Date().toISOString(),last_five:''}}),'d'.repeat(64)]),/no report needed/);
  await q('select private.checkout_expire_due()');assert.equal((await order(o.id)).status,'pending_review');
  let list=await ck('list',{state:'awaiting_contact'});assert.ok(list.orders.some(x=>x.id===o.id));assert.ok(list.counts.awaiting_contact>=1);
  // 12 小時沒聯繫：提醒一次，同一個 12 小時內不重複
  await q("update orders set created_at=now()-interval '13 hours' where id=$1",[o.id]);await q('select private.checkout_expire_due()');await q('select private.checkout_expire_due()');
  const rem=await q("select payload from private.notification_outbox where dedupe_key like 'checkout_contact_waiting:'||$1||':%'",[o.id]);
  assert.equal(rem.length,1);assert.equal(rem[0].payload.method,'fps');assert.equal(rem[0].payload.hours,13);
  assert.equal((await order(o.id)).status,'pending_review','still not cancelled');
  await assert.rejects(ck('open_store',{id:o.id}),/Not an 8591/);
  const snap=await ck('contacted',{id:o.id});assert.ok(snap.overseas.contacted_at);
  const m=await meta(o.id);assert.equal(new Date(m.hold_until).getTime(),new Date(m.overseas.contact_until).getTime());
  assert.ok(Math.abs(new Date(m.hold_until)-Date.now()-24*3600e3)<60e3);
  assert.equal((await ck('contacted',{id:o.id})).overseas.contacted_at,snap.overseas.contacted_at,'a retry is a no-op');
  list=await ck('list',{state:'contacted'});assert.ok(list.orders.some(x=>x.id===o.id));
  await q(`update app_settings set value=value||jsonb_build_object('hold_until',now()-interval '1 minute') where key=$1`,['checkout_order:'+o.id]);
  await q('select private.checkout_expire_due()');assert.equal((await order(o.id)).status,'cancelled');
  const b=await create('bank');await assert.rejects(ck('contacted',{id:b.id}),/Not an overseas/);
 });
 await t.test('確認收款：少收記手續費，不留尚待收款',async()=>{
  const o=await create('payme');let row=await order(o.id);
  await assert.rejects(ck('confirm_payment',{id:o.id,version:row.updated_at,received:81}),/between 1 and the order total/);
  await assert.rejects(ck('confirm_payment',{id:o.id,version:row.updated_at,received:0}),/between 1/);
  await assert.rejects(ck('confirm_payment',{id:o.id,version:row.updated_at,received:75,diff_kind:'x'}),/between 1/);
  await assert.rejects(ck('confirm_payment',{id:o.id,version:row.updated_at,received:75,expr:'80*2'}),/between 1/);
  const snap=await ck('confirm_payment',{id:o.id,version:row.updated_at,received:75,expr:'80-5'});
  assert.equal(snap.status,'arrived_for_check');row=await order(o.id);
  assert.equal(row.received_amount_twd,80);assert.equal(row.fee_twd,5);assert.equal(row.private_adjustments_twd,0);
  assert.match(row.payment_reference_private,/實收 80-5=75（手續費 5）/);
  const s=(await ck('detail',{id:o.id})).settlement;assert.deepEqual([s.received,s.gap,s.kind,s.expr],[75,5,'fee','80-5']);
  assert.equal(snap.settlement,undefined,'buyer-facing snapshot has no settlement');
  const done=await ck('complete',{id:o.id,version:row.updated_at});assert.equal(done.status,'completed');
 });
 await t.test('確認收款：少收記折讓，交付照常扣庫存',async()=>{
  const o=await create('bank');let row=await order(o.id);
  const snap=await ck('confirm_payment',{id:o.id,version:row.updated_at,received:78,diff_kind:'discount'});
  assert.equal(snap.status,'arrived_for_check');row=await order(o.id);
  assert.equal(row.received_amount_twd,78);assert.equal(row.private_adjustments_twd,-2);assert.equal(row.fee_twd,0);
  assert.match(row.payment_reference_private,/實收 78（折讓 2）/);
  const list=await ck('list',{state:'to_deliver'});assert.equal(list.orders.find(x=>x.id===o.id).settlement.kind,'discount');
  assert.equal((await ck('complete',{id:o.id,version:row.updated_at})).status,'completed');
  // 折讓只能在確認收款時記；直接改金額仍被擋
  await assert.rejects(q('update orders set private_adjustments_twd=-1 where id=$1',[o.id]),/immutable/);
 });
 await t.test('確認收款不帶金額＝全額（舊畫面照常）',async()=>{
  const o=await create('bank');const row=await order(o.id);
  await ck('confirm_payment',{id:o.id,version:row.updated_at});const r=await order(o.id);
  assert.equal(r.received_amount_twd,80);assert.equal(r.fee_twd,0);assert.equal(r.private_adjustments_twd,0);
  assert.equal((await meta(o.id)).settlement.gap,0);
 });
});
