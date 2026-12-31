import test from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';import {PGlite} from '@electric-sql/pglite';
const fixture=await readFile(new URL('./checkout-fixture.sql',import.meta.url),'utf8'),sql=await readFile(new URL('../supabase/review/self-checkout.sql',import.meta.url),'utf8');
test('checkout SQL: lifecycle, inventory, capabilities, immutable prices, and admin gates in PostgreSQL',async t=>{
 const db=new PGlite();await db.exec(fixture);await db.exec(sql);
 const query=async(s,args=[])=>(await db.query(s,args)).rows;
 const apiRaw=async(action,payload={},secret='a'.repeat(64))=>(await query('select private.self_checkout($1,$2::jsonb,$3) data',[action,JSON.stringify(payload),secret]))[0].data;
 // Reports need a stored screenshot: put a fake one under the order unless the test supplies proofs.
 const api=async(action,payload={},secret='a'.repeat(64))=>{if(action==='report'&&payload.report&&!('proofs' in payload.report)){const path=payload.id+'/'+crypto.randomUUID()+'.jpg';await query("insert into storage.objects(bucket_id,name) values('payment-proofs',$1)",[path]);payload={...payload,report:{...payload.report,proofs:[path]}}}return apiRaw(action,payload,secret)};
 const admin=async(action,payload={})=>(await query('select private.admin_checkout($1,$2::jsonb) data',[action,JSON.stringify(payload)]))[0].data;
 const pid='11111111-1111-4111-8111-111111111111';await query("insert into products(id,sku,name_zh) values($1,'TEST','測試商品')",[pid]);await query('insert into inventory_balances values($1,2,now())',[pid]);await query('insert into inventory_valuations values($1,10)',[pid]);
 const id=()=>crypto.randomUUID();const payload=(request_id=id(),contact=`buyer-${request_id.slice(0,8)}@example.com`)=>({request_id,line_id:'buyer-line',line_name:'Buyer',email:contact,fb_name:'',note:'',payment_method:'bank',accepted_terms:true,terms_version:'2026-12-01',items:[{id:pid,qty:1,expected_price:80}]});let p=payload(),first;
 await t.test('closed by default',async()=>{await assert.rejects(api('create',p),/closed/)});
 await t.test('checkout catalog preserves bundle search, publication date, featured rank and unknown stock',async()=>{
  const bundle='22222222-2222-4222-8222-222222222222';
  const published='2026-11-27T00:00:00.000Z';
  await query("insert into products(id,sku,name_zh,pokedex_numbers,first_published_at,hot_rank) values($1,'BUNDLE','測試套組',array[1,4,7,25],$2,8)",[bundle,published]);
  try{
   const row=(await query("select p from private.storefront_catalog(0,100) p where p->>'id'=$1",[bundle]))[0].p;
   assert.deepEqual(row.dex_numbers,[1,4,7,25]);
   assert.equal(new Date(row.first_published_at).toISOString(),published);
   assert.equal(row.hot_rank,8);
   assert.equal(row.stock_quantity,null);
   assert.equal(row.status,'available');
  }finally{await query('delete from products where id=$1',[bundle])}
 });
 await t.test('anonymous cannot call RPC or read metadata; non-admin cannot configure',async()=>{await db.exec('set role anon');await assert.rejects(query("select public.self_checkout('config','{}',null)"),/permission denied/);assert.equal((await query('select * from app_settings')).length,0,'anon sees no settings rows');assert.equal((await query('select * from orders')).length,0);await db.exec('reset role');await assert.rejects(admin('settings'),/insufficient_privilege|permission denied/)});
 await db.exec("select set_config('request.jwt.claim.sub','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',false)");
 let settings=await admin('settings');
 await t.test('opening requires confirmed bank fields and rejects stale settings',async()=>{await assert.rejects(admin('save_settings',{version:settings.version,config:{...settings.config,enabled:true}}),/payment method/);await assert.rejects(admin('save_settings',{version:'2000-01-01',config:settings.config}),/changed/)});
 const cfg={...settings.config,enabled:true,allow_guest_checkout:true,allow_buyer_cancel_unpaid:true,payment_methods:{...settings.config.payment_methods,bank:{bank_name:'Test',bank_code:'004',bank_account:'0000012345',account_name:'Test only'}},turnstile_site_key:'test_public_key_12345'};
 settings=await admin('save_settings',{version:settings.version,config:cfg});
 await t.test('reject hidden, inquiry, missing stock, changed price, duplicate and invalid quantities',async()=>{await assert.rejects(api('create',{...p,items:[{id:pid,qty:0,expected_price:80}]}),/quantity/);await assert.rejects(api('create',{...p,items:[{id:pid,qty:1,expected_price:79}]}),/Price changed/);await assert.rejects(api('create',{...p,items:[p.items[0],p.items[0]]}),/Duplicate/);await assert.rejects(api('create',{...p,items:[{...p.items[0],id:'not-a-uuid'}]}),/Invalid items/);await query('update products set is_live=false');await assert.rejects(api('create',p),/unavailable/);await query('update products set is_live=true,price_is_inquiry=true');await assert.rejects(api('create',p),/unavailable/);await query('update products set price_is_inquiry=false');await assert.rejects(api('create',{...p,accepted_terms:false}),/terms/)});
 await t.test('create/replay makes one order; wrong secret and changed replay fail',async()=>{first=await api('create',p);assert.equal(first.total,80);assert.equal((await api('create',p)).id,first.id);assert.equal((await query('select count(*)::int n from orders'))[0].n,1);await assert.rejects(api('create',p,'b'.repeat(64)),/conflict/);await assert.rejects(api('create',{...p,note:'changed'}),/conflict/);await assert.rejects(api('lookup',{id:p.request_id},'b'.repeat(64)),/not found/);assert.equal((await query('select private.checkout_held($1)::int qty',[pid]))[0].qty,1)});
 await t.test('reservations reduce catalog availability and prevent stock theft/oversell',async()=>{const row=(await query('select private.storefront_catalog(0,100) p'))[0].p;assert.equal(row.stock_quantity,1);await assert.rejects(query('update inventory_balances set quantity_on_hand=0'),/reserved/);const next=payload();await api('create',next);await assert.rejects(api('create',payload()),/stock/);await api('cancel',{id:next.request_id});assert.equal((await query('select private.checkout_held($1)::int qty',[pid]))[0].qty,1)});
 await t.test('checkout items cannot be appended, repriced, moved, deleted; totals cannot change',async()=>{await assert.rejects(query('update order_items set sale_unit_price_twd=1 where order_id=$1',[p.request_id]),/immutable/);await assert.rejects(query('delete from order_items where order_id=$1',[p.request_id]),/immutable/);await assert.rejects(query("insert into order_items(order_id,product_id) values($1,$2)",[p.request_id,pid]),/immutable/);await assert.rejects(query('update orders set public_subtotal_twd=1 where id=$1',[p.request_id]),/immutable/)});
 await t.test('report is idempotent, never counts as payment, and prevents buyer cancellation',async()=>{const report={amount:80,last_five:'01234',paid_at:new Date().toISOString()};let o=await api('report',{id:p.request_id,report});assert.equal(o.received,0);assert.equal(o.payment_reported,true);assert.equal((await api('report',{id:p.request_id,report})).id,o.id);await assert.rejects(api('report',{id:p.request_id,report:{...report,last_five:'99999'}}),/already submitted/);await assert.rejects(api('cancel',{id:p.request_id}),/Contact seller/);await assert.rejects(admin('ready',{id:p.request_id,version:(await query('select updated_at from orders where id=$1',[p.request_id]))[0].updated_at,costs:{}}),/payment/)});
 await t.test('partial payment keeps reservation; full payment + known costs allows manual delivery once',async()=>{await query('update orders set received_amount_twd=20 where id=$1',[p.request_id]);await query("update app_settings set value=value||jsonb_build_object('hold_until',(now()-interval '1 day')::text,'report_grace_minutes',0) where key=$1",['checkout_order:'+p.request_id]);assert.equal((await query('select private.checkout_held($1)::int qty',[pid]))[0].qty,1);await query('update orders set received_amount_twd=80 where id=$1',[p.request_id]);let ord=(await query('select * from orders where id=$1',[p.request_id]))[0];await admin('ready',{id:ord.id,version:ord.updated_at,costs:{}});const key=id();await query('select * from public.admin_complete_order_and_deduct_stock($1,$2)',[ord.id,key]);await query('select * from public.admin_complete_order_and_deduct_stock($1,$2)',[ord.id,key]);assert.equal((await query('select quantity_on_hand from inventory_balances'))[0].quantity_on_hand,1);assert.equal((await query("select count(*)::int n from inventory_movements where movement_type='sale'"))[0].n,1);assert.equal((await api('lookup',{id:ord.id})).status,'completed')});
 await t.test('upper and lower case spellings of one product UUID cannot reserve the stock twice',async()=>{const hex='aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';await query("insert into products(id,sku,name_zh) values($1,'HEX','字母編號商品')",[hex]);await query('insert into inventory_balances values($1,2,now())',[hex]);
  const before=Number((await query('select count(*) n from orders'))[0].n);
  await assert.rejects(api('create',{...payload(id(),'hex@example.com'),items:[{id:hex,qty:2,expected_price:80},{id:hex.toUpperCase(),qty:2,expected_price:80}]}),/Duplicate/);
  assert.equal(Number((await query('select count(*) n from orders'))[0].n),before);assert.equal(Number((await query('select private.checkout_held($1) h',[hex]))[0].h),0)});
 await t.test('report renewal re-checks expiry with the wall clock, not the transaction start time',async()=>{const r=payload(id(),'clock@example.com');await api('create',r);const key='checkout_order:'+r.request_id;
  await db.exec('begin');try{await query("update app_settings set value=value||jsonb_build_object('hold_until',(now()+interval '30 milliseconds')::text,'report_grace_minutes',0) where key=$1",[key]);await query('select pg_sleep(0.1)');
   await assert.rejects(api('report',{id:r.request_id,report:{amount:80,last_five:'01234',paid_at:new Date(Date.now()-60000).toISOString()}}),/expired/)}finally{await db.exec('rollback')}
  await api('cancel',{id:r.request_id})});
 await t.test('expiry auto-cancels the unpaid hold; a late payment on it cannot reserve or ship stock',async()=>{const exp=payload(id(),'expired@example.com');await api('create',exp);await query("update app_settings set value=value||jsonb_build_object('hold_until',(now()-interval '1 minute')::text,'report_grace_minutes',0) where key=$1",['checkout_order:'+exp.request_id]);const looked=await api('lookup',{id:exp.request_id});assert.equal(looked.status,'cancelled');assert.equal(looked.auto_cancelled,true);await assert.rejects(api('report',{id:exp.request_id,report:{amount:80,last_five:'01234',paid_at:new Date().toISOString()}}),/expired or closed/);await api('create',payload(id(),'new@example.com'));await query('update orders set received_amount_twd=80 where id=$1',[exp.request_id]);assert.equal((await query('select private.checkout_held($1)::int qty',[pid]))[0].qty,1,'late payment on a cancelled order holds nothing');const late=(await query('select * from orders where id=$1',[exp.request_id]))[0];await assert.rejects(admin('ready',{id:late.id,version:late.updated_at,costs:{}}),/payment/,'cancelled order cannot go to delivery')});
 await t.test('unknown costs stay unknown and are optional; closed checkout still allows lookup',async()=>{
  const active=(await query("select o.* from orders o join app_settings s on s.key='checkout_order:'||o.id::text where o.customer_contact_private like '%Email: new@example.com%'"))[0];
  await query('update order_items set unit_cost_snapshot_twd=null where order_id=$1',[active.id]);await query('update orders set received_amount_twd=80 where id=$1',[active.id]);
  // Costs are optional now, but an invalid cost the owner types is still rejected.
  const item=(await query('select id from order_items where order_id=$1 limit 1',[active.id]))[0];
  await assert.rejects(admin('ready',{id:active.id,version:active.updated_at,costs:{[item.id]:-1}}),/costs/);
  await query("update app_settings set value=jsonb_set(value,'{enabled}','false') where key='self_checkout'");
  assert.equal((await api('lookup',{id:active.id})).id,active.id);await assert.rejects(api('create',payload(id(),'closed@example.com')),/closed/);
  await query("update app_settings set value=jsonb_set(value,'{enabled}','true') where key='self_checkout'");
 });
 await t.test('service role has only gateway RPC and can read public config',async()=>{await db.exec('set role service_role');assert.equal((await query("select public.self_checkout('config','{}',null) c"))[0].c.enabled,true);await db.exec('reset role')});
 await db.close();
});

test('checkout v2 batch 1: contact fields, payment methods, public code, auto-cancel, time errors, switches and row security',async t=>{
 const db=new PGlite();await db.exec(fixture);await db.exec(sql);
 const query=async(s,args=[])=>(await db.query(s,args)).rows;
 const apiRaw=async(action,payload={},secret='a'.repeat(64))=>(await query('select private.self_checkout($1,$2::jsonb,$3) data',[action,JSON.stringify(payload),secret]))[0].data;
 // Reports need a stored screenshot: put a fake one under the order unless the test supplies proofs.
 const api=async(action,payload={},secret='a'.repeat(64))=>{if(action==='report'&&payload.report&&!('proofs' in payload.report)){const path=payload.id+'/'+crypto.randomUUID()+'.jpg';await query("insert into storage.objects(bucket_id,name) values('payment-proofs',$1)",[path]);payload={...payload,report:{...payload.report,proofs:[path]}}}return apiRaw(action,payload,secret)};
 const admin=async(action,payload={})=>(await query('select private.admin_checkout($1,$2::jsonb) data',[action,JSON.stringify(payload)]))[0].data;
 const pid='33333333-3333-4333-8333-333333333333';await query("insert into products(id,sku,name_zh) values($1,'V2','測試商品 v2')",[pid]);await query('insert into inventory_balances values($1,100,now())',[pid]);await query('insert into inventory_valuations values($1,10)',[pid]);
 const id=()=>crypto.randomUUID();
 const order=(over={})=>({request_id:id(),line_id:'line-'+Math.random().toString(36).slice(2,8),line_name:'買家',email:`b${Math.random().toString(36).slice(2,8)}@example.com`,fb_name:'',note:'',payment_method:'bank',accepted_terms:true,terms_version:'2026-12-01',items:[{id:pid,qty:1,expected_price:80}],...over});
 await db.exec("select set_config('request.jwt.claim.sub','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',false)");
 let s=await admin('settings');
 await t.test('defaults: 60-minute hold, new terms version, guest checkout and buyer cancel off',async()=>{
  assert.equal(s.config.hold_minutes,60);assert.equal(s.config.terms_version,'2026-12-01');assert.match(s.config.terms_zh,/4\. 轉帳、無卡存款、LINE Pay：下單後 1 小時內付清（以實際入帳時間為準），2 小時內回報付款；滿 2 小時仍未回報，訂單會自動取消並釋出庫存，已回報的訂單保留到人工核對完成（8591 訂單依專屬賣場規則：開立後保留 24 小時）。/);
  for(const line of ['2. Orders cannot be cancelled until the estimated delivery time has passed. Please double-check your order before placing it.','4. Bank transfer, cardless deposit and LINE Pay: pay in full within 1 hour of ordering (the time the money arrives counts) and report the payment within 2 hours. Orders not reported within 2 hours are cancelled automatically and the stock is released; reported orders are held until we check them (8591 orders follow the dedicated-listing rule: held for 24 hours after the listing is opened).','5. Reported orders stay held until we confirm payment or cancel the order.','7. Self-service checkout accepts Taiwan payment methods only. If you are paying from outside Taiwan, please contact us first.'])assert.ok(s.config.terms_en.split('\n').includes(line),line);
  assert.equal(s.config.allow_guest_checkout,false);assert.equal(s.config.allow_buyer_cancel_unpaid,false);assert.equal(s.config.max_unpaid_per_buyer,1);assert.equal(s.config.report_grace_minutes,60);
 });
 const bank={bank_name:'測試銀行',bank_code:'004',bank_account:'0000012345',account_name:'測試戶名'};
 s=await admin('save_settings',{version:s.version,config:{...s.config,enabled:true,turnstile_site_key:'test_public_key_12345',payment_methods:{...s.config.payment_methods,bank,p8591:{enabled:true,fee_percent:6,min_fee:6},linepay:{linepay_id:'',linepay_name:''}}}});
 await t.test('guest checkout is refused while the switch is off',async()=>{await assert.rejects(api('create',order()),/Sign in/)});
 s=await admin('save_settings',{version:s.version,config:{...s.config,allow_guest_checkout:true}});
 await t.test('config lists available methods but never returns payment details',async()=>{
  const c=await api('config');assert.deepEqual(c.payment_methods,['bank','p8591']);
  assert.deepEqual((await query("select private.checkout_methods(jsonb_build_object('payment_methods',jsonb_build_object('bank',jsonb_build_object('bank_name','銀行','bank_code','013','bank_account','123456789012','account_name','')))) m"))[0].m,['bank'],'bank holder name is optional');
  assert.deepEqual((await query("select private.checkout_methods(jsonb_build_object('payment_methods',jsonb_build_object('bank',jsonb_build_object('bank_name','銀行','bank_code','013','bank_account','123456789012','account_name',repeat('名',101))))) m"))[0].m,[],'an over-long holder name still closes it');assert.equal(c.linepay,null,'incomplete LINE Pay is not offered');assert.doesNotMatch(JSON.stringify(c),/0000012345|測試戶名/);
 });
 await t.test('LINE name and a valid email are required; LINE ID and FB name are optional',async()=>{
  const noId=await api('create',order({line_id:''}));assert.equal(noId.contact.line_id,null);
  assert.match((await query('select customer_contact_private c from orders where id=$1',[noId.id]))[0].c,/^LINE ID: （未填）｜LINE 名稱: 買家｜/);
  for(const bad of [{line_id:'x'.repeat(101)},{line_name:' '},{email:''},{email:'not-an-email'},{fb_name:'x'.repeat(101)}])await assert.rejects(api('create',order(bad)),/buyer details/);
  const o=await api('create',order({fb_name:'FB 名稱'}));assert.equal(o.contact.fb_name,'FB 名稱');assert.equal(o.contact.line_name,'買家');
  const row=(await query('select customer_contact_private c from orders where id=$1',[o.id]))[0].c;assert.match(row,/LINE ID: .*｜LINE 名稱: 買家｜Email: .*｜FB: FB 名稱/);
 });
 await t.test('only complete Taiwan methods can be used; overseas and incomplete ones are refused',async()=>{
  for(const m of ['paypal','usdt','alipay','cardless','linepay',''])await assert.rejects(api('create',order({payment_method:m})),/Payment method not available/);
  const o=await api('create',order({payment_method:'p8591',p8591_member:'123456'}));assert.equal(o.payment_method,'p8591');assert.equal(o.p8591.member,'123456');assert.equal(o.payment.bank_account,undefined,'8591 orders carry no bank details');
  const b=await api('create',order());assert.equal(b.payment.bank_account,'0000012345');
 });
 await t.test('terms acceptance time comes from the server and an old terms version is refused',async()=>{
  const before=Date.now();const o=await api('create',order({terms_accepted_at:'2000-01-01T00:00:00Z'}));
  assert.equal(o.terms,'2026-12-01');assert.ok(new Date(o.terms_accepted_at).getTime()>=before-5000,'server time, not client');
  await assert.rejects(api('create',order({terms_version:'review-1'})),/terms/);
 });
 await t.test('public code is WJ-MMDD-XXXX from the right alphabet; order_number is not exposed',async()=>{
  const o=await api('create',order());const mmdd=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Taipei',month:'2-digit',day:'2-digit'}).format(new Date()).replace('-','');
  assert.match(o.code,new RegExp('^WJ-'+mmdd+'-[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{4}$'));assert.equal('number' in o,false);
 });
 await t.test('100,000 generated codes: alphabet only, no 0/O/1/I, retry keeps them unique',async()=>{
  await query('create temp table codes(c text primary key)');
  await query(`do $$declare c text;begin for n in 1..100000 loop for attempt in 1..10 loop c:=private.checkout_new_code();begin insert into codes values(c);exit;exception when unique_violation then if attempt=10 then raise;end if;end;end loop;end loop;end $$`);
  const r=(await query(`select count(*)::int n,count(*) filter(where c!~'^WJ-[0-9]{4}-[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{4}$')::int bad from codes`))[0];
  assert.equal(r.n,100000);assert.equal(r.bad,0);
 });
 await t.test('expired unpaid orders are really cancelled and release stock; reported ones are kept',async()=>{
  const a=order(),b=order();await api('create',a);await api('create',b,'b'.repeat(64));
  await api('report',{id:b.request_id,report:{amount:80,last_five:'12345',paid_at:new Date().toISOString()}},'b'.repeat(64));
  for(const x of [a,b])await query(`update app_settings set value=value||jsonb_build_object('hold_until',(now()-interval '1 minute')::text,'report_grace_minutes',0) where key=$1`,['checkout_order:'+x.request_id]);
  const n=(await query('select private.checkout_expire_due() n'))[0].n;assert.ok(n>=1);
  const la=await api('lookup',{id:a.request_id});assert.equal(la.status,'cancelled');assert.equal(la.auto_cancelled,true);
  assert.equal((await query('select cancellation_reason r from orders where id=$1',[a.request_id]))[0].r,'逾時未付款自動取消');
  const lb=await api('lookup',{id:b.request_id},'b'.repeat(64));assert.notEqual(lb.status,'cancelled','reported order not auto-cancelled');
 });
 await t.test('transfer time in the future and before the order are separate errors; 8591 orders have no payment report',async()=>{
  const o=order();await api('create',o);
  await assert.rejects(api('report',{id:o.request_id,report:{amount:80,last_five:'12345',paid_at:new Date(Date.now()+3600e3).toISOString()}}),e=>e.code==='PT431');
  await assert.rejects(api('report',{id:o.request_id,report:{amount:80,last_five:'12345',paid_at:new Date(Date.now()-86400e3).toISOString()}}),e=>e.code==='PT432');
  await assert.rejects(api('report',{id:o.request_id,report:{amount:80,paid_at:new Date().toISOString()}}),/Invalid transfer report/,'bank needs last five');
  const p=order({payment_method:'p8591',p8591_member:'555'});await api('create',p);
  await assert.rejects(api('report',{id:p.request_id,report:{amount:80,order_ref:'A12345678',paid_at:new Date().toISOString()}}),e=>e.code==='PT434','8591 is paid on 8591; nothing to report');
 });
 await t.test('each buyer may hold at most 1 unpaid order (by email or by caller fingerprint)',async()=>{
  const email='limit@example.com',fp='f'.repeat(64);
  await api('create',order({email}));
  await assert.rejects(api('create',order({email})),/Too many unpaid/);
  await api('create',order({client_fingerprint:fp}));
  await assert.rejects(api('create',order({client_fingerprint:fp})),/Too many unpaid/);
 });
 await t.test('buyer cancel is refused while allow_buyer_cancel_unpaid is off',async()=>{
  const o=order();await api('create',o);await assert.rejects(api('cancel',{id:o.request_id}),/Contact seller/);
 });
 await t.test('rate limits go to a private table, not app_settings',async()=>{
  await api('throttle',{fingerprint:'c'.repeat(64)});
  assert.equal((await query("select count(*)::int n from app_settings where key like 'checkout_rate:%'"))[0].n,0);
  assert.ok((await query('select count(*)::int n from private.checkout_rate'))[0].n>0);
 });
 await t.test('anon and a signed-in non-admin read no settings, order metadata or orders',async()=>{
  await db.exec("select set_config('request.jwt.claim.sub','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',false)");
  for(const role of ['anon','authenticated']){
   await db.exec('set role '+role);
   assert.equal((await query("select * from app_settings where key like 'checkout_order:%' or key='self_checkout'")).length,0,role);
   assert.equal((await query('select * from orders')).length,0,role);assert.equal((await query('select * from order_items')).length,0,role);
   await assert.rejects(query('select * from private.checkout_rate'),/permission denied/);
   await db.exec('reset role');
  }
  await assert.rejects(admin('settings'),/insufficient_privilege|permission denied/);
 });
});

test('checkout v2 batch 2: members sign up, order without a guest switch, see only their own orders',async t=>{
 const db=new PGlite();await db.exec(fixture);await db.exec(sql);
 const query=async(s,args=[])=>(await db.query(s,args)).rows;
 const as=async(uid,role,fn)=>{await db.exec(`select set_config('request.jwt.claim.sub','${uid??''}',false)`);if(role)await db.exec('set role '+role);try{return await fn()}finally{await db.exec('reset role')}};
 const apiRaw=async(action,payload={},secret=null)=>(await query('select private.self_checkout($1,$2::jsonb,$3) data',[action,JSON.stringify(payload),secret]))[0].data;
 // Reports need a stored screenshot: put a fake one under the order unless the test supplies proofs.
 const api=async(action,payload={},secret=null)=>{if(action==='report'&&payload.report&&!('proofs' in payload.report)){const path=payload.id+'/'+crypto.randomUUID()+'.jpg';await query("insert into storage.objects(bucket_id,name) values('payment-proofs',$1)",[path]);payload={...payload,report:{...payload.report,proofs:[path]}}}return apiRaw(action,payload,secret)};
 const ADMIN='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
 const admin=async(fn,action,payload={})=>as(ADMIN,null,async()=>(await query(`select private.${fn}($1,$2::jsonb) data`,[action,JSON.stringify(payload)]))[0].data);
 const pid='44444444-4444-4444-8444-444444444444';await query("insert into products(id,sku,name_zh) values($1,'M','會員測試商品')",[pid]);await query('insert into inventory_balances values($1,50,now())',[pid]);await query('insert into inventory_valuations values($1,10)',[pid]);
 let s=await admin('admin_checkout','settings');
 await admin('admin_checkout','save_settings',{version:s.version,config:{...s.config,enabled:true,turnstile_site_key:'test_public_key_12345',payment_methods:{...s.config.payment_methods,bank:{bank_name:'測試銀行',bank_code:'004',bank_account:'0000012345',account_name:'測試'}}}});
 const signup=async(email,meta)=>(await query("insert into auth.users(email,raw_user_meta_data) values($1,$2) returning id",[email,JSON.stringify(meta)]))[0].id;
 const A=await signup('a@example.com',{wj_member:'true',line_id:'line-a',line_name:'會員A',fb_name:'FB A'});
 const B=await signup('b@example.com',{wj_member:'true',line_id:'line-b',line_name:'會員B'});
 const order=(member,over={})=>({request_id:crypto.randomUUID(),line_id:'x',line_name:'x',email:`m${Math.random().toString(36).slice(2,8)}@example.com`,fb_name:'',note:'',payment_method:'bank',accepted_terms:true,terms_version:'2026-12-01',items:[{id:pid,qty:1,expected_price:80}],member_user_id:member,...over});
 await t.test('terms: Chinese up to 6000 and English up to 12000 characters can be saved (English terms are ~9,000 after the 2026-12-15 revision); longer ones are refused',async()=>{
  const cur=await admin('admin_checkout','settings');const long='x'.repeat(3500);
  const saved=await admin('admin_checkout','save_settings',{version:cur.version,config:{...cur.config,terms_en:long,terms_zh:'中'.repeat(3500)}});
  assert.equal(saved.config.terms_en.length,3500);assert.equal(saved.config.terms_version,'2026-12-01');
  await assert.rejects(admin('admin_checkout','save_settings',{version:saved.version,config:{...saved.config,terms_en:'x'.repeat(12001)}}),/./);
  await assert.rejects(admin('admin_checkout','save_settings',{version:saved.version,config:{...saved.config,terms_zh:'中'.repeat(6001)}}),/./);
  const en=await admin('admin_checkout','save_settings',{version:saved.version,config:{...saved.config,terms_en:'x'.repeat(12000),terms_zh:'中'.repeat(6000)}});assert.equal(en.config.terms_en.length,12000);assert.equal(en.config.terms_zh.length,6000);
 });
 await t.test('signup creates the member row; missing LINE fields abort the signup; non-member users are left alone',async()=>{
  const row=(await query('select * from customer_accounts where user_id=$1',[A]))[0];assert.equal(row.line_name,'會員A');assert.equal(row.email,'a@example.com');assert.equal(row.must_change_password,false);
  await assert.rejects(signup('c@example.com',{wj_member:'true',line_id:'c',line_name:''}),/required/);
  const D=await signup('d@example.com',{wj_member:'true',line_id:' ',line_name:'D'});assert.equal((await query('select line_id from customer_accounts where user_id=$1',[D]))[0].line_id,null,'LINE ID is optional and blank is stored as null');
  const adminUser=await signup('owner@example.com',{});assert.equal((await query('select count(*)::int n from customer_accounts where user_id=$1',[adminUser]))[0].n,0);
 });
 await t.test('no password ever lands in member data',async()=>{await signup('p@example.com',{wj_member:'true',line_id:'p',line_name:'P',password:'should-not-be-copied'});const row=(await query("select to_jsonb(a) j from customer_accounts a where email='p@example.com'"))[0].j;assert.doesNotMatch(JSON.stringify(row),/should-not-be-copied/)});
 let a1,b1;
 await t.test('members can order while guest checkout is off; guests cannot',async()=>{
  await assert.rejects(api('create',order(null),'a'.repeat(64)),/Sign in/);
  a1=await api('create',order(A),'1'.repeat(64));b1=await api('create',order(B),'2'.repeat(64));assert.ok(a1.code&&b1.code);
 });
 await t.test('my orders: A sees only A\'s order; B only B\'s; a guest sees nothing',async()=>{
  const la=await api('my_orders',{member_user_id:A}),lb=await api('my_orders',{member_user_id:B});
  assert.deepEqual(la.map(o=>o.id),[a1.id]);assert.deepEqual(lb.map(o=>o.id),[b1.id]);
  await assert.rejects(api('my_orders',{}),/Sign in/);
 });
 await t.test('A cannot look up, report on or cancel B\'s order without B\'s code',async()=>{
  await assert.rejects(api('lookup',{id:b1.id,member_user_id:A}),/not found/);
  await assert.rejects(api('report',{id:b1.id,member_user_id:A,report:{amount:80,last_five:'12345',paid_at:new Date().toISOString()}}),/not found/);
  assert.equal((await api('lookup',{id:a1.id,member_user_id:A})).id,a1.id,'owner can, without a code');
 });
 await t.test('RLS: member A reads only A\'s account row and no orders or order metadata at all',async()=>{
  await as(A,'authenticated',async()=>{
   assert.deepEqual((await query('select user_id from customer_accounts')).map(r=>r.user_id),[A]);
   assert.equal((await query('select * from orders')).length,0);assert.equal((await query('select * from order_items')).length,0);
   assert.equal((await query("select * from app_settings where key like 'checkout_order:%'")).length,0);
   await assert.rejects(query("select private.self_checkout('my_orders','{}',null)"),/permission denied/);
  });
  await as(null,'anon',async()=>{await assert.rejects(query('select * from customer_accounts'),/permission denied/)});
 });
 await t.test('A can edit own LINE/FB fields only; cannot touch B, email or the password flag',async()=>{
  await as(A,'authenticated',async()=>{
   await query("update customer_accounts set line_name='會員A2'");
   await assert.rejects(query('update customer_accounts set must_change_password=false'),/permission denied/);
   await assert.rejects(query("update customer_accounts set email='x@example.com'"),/permission denied/);
   await query("update customer_accounts set line_name='hacked' where user_id=$1",[B]);
   await assert.rejects(query('insert into customer_accounts(user_id,line_id,line_name,email) values($1,$2,$3,$4)',[crypto.randomUUID(),'x','x','x@example.com']),/permission denied/);
  });
  assert.equal((await query('select line_name from customer_accounts where user_id=$1',[A]))[0].line_name,'會員A2');
  assert.equal((await query('select line_name from customer_accounts where user_id=$1',[B]))[0].line_name,'會員B','B untouched');
 });
 await t.test('A\'s payment screenshots: member B, a signed-out visitor and A cannot read them; only the admin can',async()=>{
  const file=crypto.randomUUID(),path=a1.id+'/'+file+'.jpg';await query("insert into storage.objects(bucket_id,name) values('payment-proofs',$1)",[path]);
  await api('report',{id:a1.id,member_user_id:A,report:{amount:80,last_five:'12345',paid_at:new Date().toISOString(),proofs:[path]}});
  for(const [who,uid,role] of [['member B',B,'authenticated'],['signed-out visitor',null,'anon'],['member A (owner)',A,'authenticated']])await as(uid,role,async()=>{
   assert.equal((await query("select name from storage.objects where bucket_id='payment-proofs' and name=$1",[path])).length,0,who+' cannot read the file');
   assert.equal((await query("select name from storage.objects where bucket_id='payment-proofs'")).length,0,who+' cannot list the bucket');
   await assert.rejects(query("update storage.objects set bucket_id='public' where name=$1",[path]).then(r=>{if(!r.length)throw new Error('row-level security: nothing visible')}),/row-level security|permission/);
  });
  // Buyers never get the stored file name back, so there is nothing to guess or share.
  assert.doesNotMatch(JSON.stringify(await api('my_orders',{member_user_id:A})),new RegExp(file));
  assert.doesNotMatch(JSON.stringify(await api('lookup',{id:a1.id,member_user_id:A})),new RegExp(file));
  await assert.rejects(api('lookup',{id:a1.id,member_user_id:B}),/not found/);
  await as(ADMIN,'authenticated',async()=>assert.deepEqual((await query("select name from storage.objects where bucket_id='payment-proofs' and name=$1",[path])).map(r=>r.name),[path],'admin can read'));
 });
 await t.test('temporary password: only an admin can mark a reset; the member must change it before ordering',async()=>{
  await assert.rejects(query("select private.member_password_mark('reset',$1,$2)",[B,A]),/insufficient_privilege|permission/,'a member cannot reset another');
  await query("select private.member_password_mark('reset',$1,$2)",[ADMIN,A]);
  await assert.rejects(api('create',order(A),'3'.repeat(64)),/temporary password/);
  await assert.rejects(api('report',{id:a1.id,member_user_id:A,report:{amount:80,last_five:'12345',paid_at:new Date().toISOString()}}),/temporary password/);
  await assert.rejects(query("select private.member_password_mark('changed',$1,$2)",[B,A]),/insufficient_privilege|permission/,'only the member clears their own flag');
  await query("select private.member_password_mark('changed',$1,$1)",[A]);
  // A 已回報 a1、還沒核對，算未付款（unpaid-cap-reported.sql）；Jacky 核對收款後才能再下單。
  await assert.rejects(api('create',order(A),'4'.repeat(64)),/Too many unpaid/);
  await query('update orders set received_amount_twd=80 where id=$1',[a1.id]);
  assert.ok((await api('create',order(A),'4'.repeat(64))).code);
  assert.match(JSON.stringify(await query("select reason from audit_logs where action like 'member_password%'")),/not stored/);
 });
 await t.test('admin member list and orders; non-admin refused',async()=>{
  const list=await admin('admin_members','list');assert.ok(list.some(m=>m.line_id==='line-a'&&m.orders>=1));for(const m of list)assert.deepEqual(Object.keys(m).filter(k=>/pass/i.test(k)),['must_change_password'],'only the yes/no flag, never a password value');
  const orders=await admin('admin_members','orders',{user_id:A});assert.ok(orders.every(o=>o.id));
  await as(B,'authenticated',async()=>{await assert.rejects(query("select public.admin_members('list','{}')"),/insufficient_privilege|permission/)});
 });
 await db.close();
});

test('checkout v2 batch 3: screenshots are required and private; Discord notices carry no private data',async t=>{
 const db=new PGlite();await db.exec(fixture);await db.exec(sql);
 const query=async(s,args=[])=>(await db.query(s,args)).rows;
 const api=async(action,payload={},secret='a'.repeat(64))=>(await query('select private.self_checkout($1,$2::jsonb,$3) data',[action,JSON.stringify(payload),secret]))[0].data;
 const ADMIN='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';await db.exec(`select set_config('request.jwt.claim.sub','${ADMIN}',false)`);
 const admin=async(action,payload={})=>(await query('select private.admin_checkout($1,$2::jsonb) data',[action,JSON.stringify(payload)]))[0].data;
 const pid='55555555-5555-4555-8555-555555555555';await query("insert into products(id,sku,name_zh) values($1,'P','截圖測試')",[pid]);await query('insert into inventory_balances values($1,50,now())',[pid]);await query('insert into inventory_valuations values($1,10)',[pid]);
 let s=await admin('settings');
 s=await admin('save_settings',{version:s.version,config:{...s.config,enabled:true,allow_guest_checkout:true,turnstile_site_key:'test_public_key_12345',payment_methods:{...s.config.payment_methods,bank:{bank_name:'測試銀行',bank_code:'004',bank_account:'0000012345',account_name:'測試戶名'}}}});
 // Stand-in for the generic "new_order" notice that production adds on every order insert.
 await db.exec(`create function private.fake_new_order() returns trigger language plpgsql as $$begin insert into private.notification_outbox(dedupe_key,payload) values('new_order:'||new.id::text||':x','{"type":"new_order"}');return new;end$$;create trigger fake_new_order after insert on public.orders for each row execute function private.fake_new_order();`);
 const order=()=>({request_id:crypto.randomUUID(),line_id:'line-x',line_name:'截圖買家',email:`s${Math.random().toString(36).slice(2,8)}@example.com`,fb_name:'',note:'',payment_method:'bank',accepted_terms:true,terms_version:'2026-12-01',items:[{id:pid,qty:2,expected_price:80}]});
 const proof=async(oid,ext='jpg')=>{const p=oid+'/'+crypto.randomUUID()+'.'+ext;await query("insert into storage.objects(bucket_id,name) values('payment-proofs',$1)",[p]);return p};
 const report=(over={})=>({amount:160,last_five:'12345',paid_at:new Date().toISOString(),...over});
 await t.test('Discord switch off: nothing queued',async()=>{const o=order();await api('create',o);assert.equal((await query("select count(*)::int n from private.notification_outbox where dedupe_key like 'checkout_%'"))[0].n,0)});
 s=await admin('save_settings',{version:s.version,config:{...s.config,discord_notify:true}});
 let o;
 await t.test('report without a screenshot, with another order\'s file, a missing file or more than 3 is refused',async()=>{
  o=order();await api('create',o);const other=order();await api('create',other,'b'.repeat(64));
  for(const proofs of [[],[await proof(other.request_id)],[o.request_id+'/'+crypto.randomUUID()+'.jpg'],[await proof(o.request_id),await proof(o.request_id),await proof(o.request_id),await proof(o.request_id)],[await proof(o.request_id,'pdf')]])
   await assert.rejects(api('report',{id:o.request_id,report:report({proofs})}),e=>e.code==='PT433',JSON.stringify(proofs));
  await assert.rejects(api('report',{id:o.request_id,report:report()}),e=>e.code==='PT433','proofs missing entirely');
 });
 await t.test('report with 1 to 3 stored screenshots works; a retry with newly uploaded files is the same report',async()=>{
  const same=report();
  const first=await api('report',{id:o.request_id,report:{...same,proofs:[await proof(o.request_id),await proof(o.request_id,'png')]}});assert.equal(first.payment_reported,true);
  assert.equal((await api('report',{id:o.request_id,report:{...same,proofs:[await proof(o.request_id,'webp')]}})).id,o.request_id,'retry accepted');
  await assert.rejects(api('report',{id:o.request_id,report:{...same,amount:999,proofs:[await proof(o.request_id)]}}),/already submitted/,'a different report is refused');
  const meta=(await query("select value->'payment_report' r from app_settings where key=$1",['checkout_order:'+o.request_id]))[0].r;
  assert.equal(meta.proofs.length,2,'first upload kept');assert.equal(meta.delete_after,null);
 });
 await t.test('Discord notices: new order and payment report, with code, amount, method, units, LINE name and Taiwan time only',async()=>{
  const rows=(await query("select dedupe_key,payload from private.notification_outbox where dedupe_key like 'checkout_%:'||$1 order by id",[o.request_id]));
  assert.deepEqual(rows.map(r=>r.payload.type),['checkout_order','checkout_payment_report']);
  const p=rows[0].payload;assert.match(p.code,/^WJ-\d{4}-/);assert.equal(p.amount,160);assert.equal(p.method,'bank');assert.equal(p.units,2);assert.equal(p.line_name,'截圖買家');assert.match(p.at,/^\d{4}\/\d{2}\/\d{2} \d{2}:\d{2}$/);
  assert.doesNotMatch(JSON.stringify(rows),/@example\.com|0000012345|12345|line-x|secret|\.jpg/,'no email, account, last five, LINE ID, secret or file');
  assert.equal((await query("select count(*)::int n from private.notification_outbox where dedupe_key like 'new_order:'||$1||':%'",[o.request_id]))[0].n,0,'generic notice with the internal number removed');
 });
 await t.test('only store admins can read screenshots; anon and members cannot list or read them',async()=>{
  await db.exec("select set_config('request.jwt.claim.sub','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',false)");
  for(const role of ['anon','authenticated']){await db.exec('set role '+role);assert.equal((await query("select * from storage.objects where bucket_id='payment-proofs'")).length,0,role);await assert.rejects(query("insert into storage.objects(bucket_id,name) values('payment-proofs',$1)",[o.request_id+'/x.jpg']),/row-level security|permission/);await db.exec('reset role')}
  await db.exec(`select set_config('request.jwt.claim.sub','${ADMIN}',false)`);await db.exec('set role authenticated');
  assert.ok((await query("select * from storage.objects where bucket_id='payment-proofs'")).length>0,'admin can read');await db.exec('reset role');
  assert.equal((await query("select public from storage.buckets where id='payment-proofs'"))[0].public,false);
 });
 await db.close();
});

test('checkout v2 batch 4: owner list filters by state and finds orders by WJ code in any case',async()=>{
 const db=new PGlite();await db.exec(fixture);await db.exec(sql);
 const query=async(s,args=[])=>(await db.query(s,args)).rows;
 const api=async(action,payload={},secret='a'.repeat(64))=>(await query('select private.self_checkout($1,$2::jsonb,$3) data',[action,JSON.stringify(payload),secret]))[0].data;
 await db.exec("select set_config('request.jwt.claim.sub','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',false)");
 const admin=async(action,payload={})=>(await query('select private.admin_checkout($1,$2::jsonb) data',[action,JSON.stringify(payload)]))[0].data;
 const pid='66666666-6666-4666-8666-666666666666';await query("insert into products(id,sku,name_zh) values($1,'L','清單測試')",[pid]);await query('insert into inventory_balances values($1,50,now())',[pid]);await query('insert into inventory_valuations values($1,10)',[pid]);
 let s=await admin('settings');await admin('save_settings',{version:s.version,config:{...s.config,enabled:true,allow_guest_checkout:true,turnstile_site_key:'test_public_key_12345',payment_methods:{...s.config.payment_methods,bank:{bank_name:'測試銀行',bank_code:'004',bank_account:'0000012345',account_name:'測試'}}}});
 const make=async(name)=>{const o={request_id:crypto.randomUUID(),line_id:'id-'+name,line_name:name,email:name+'@example.com',fb_name:'',note:'',payment_method:'bank',accepted_terms:true,terms_version:'2026-12-01',items:[{id:pid,qty:1,expected_price:80}]};return api('create',o)};
 const waiting=await make('waiting'),reported=await make('reported'),late=await make('late');
 const path=reported.id+'/'+crypto.randomUUID()+'.jpg';await query("insert into storage.objects(bucket_id,name) values('payment-proofs',$1)",[path]);
 await api('report',{id:reported.id,report:{amount:80,last_five:'12345',paid_at:new Date().toISOString(),proofs:[path]}});
 await query(`update app_settings set value=value||jsonb_build_object('hold_until',(now()-interval '1 minute')::text,'report_grace_minutes',0) where key=$1`,['checkout_order:'+late.id]);
 const all=await admin('list');assert.deepEqual(all.counts,{awaiting_contact:0,contacted:0,awaiting_store:0,store_open:0,awaiting:1,reported:1,auto_cancelled:1,to_deliver:0,completed:0,closed:0,all:3});
 assert.deepEqual((await admin('list',{state:'reported'})).orders.map(o=>o.code),[reported.code]);
 assert.equal((await admin('list',{state:'reported'})).orders[0].report.proofs[0],path);
 assert.deepEqual((await admin('list',{q:waiting.code.toLowerCase()})).orders.map(o=>o.id),[waiting.id],'WJ code search ignores case');
 assert.deepEqual((await admin('list',{q:'late@'})).orders.map(o=>o.id),[late.id],'email search');
 await db.exec("select set_config('request.jwt.claim.sub','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',false)");await assert.rejects(admin('list'),/insufficient_privilege/);
 await db.close();
});

test('8591 and LINE Pay: member number, no 60-minute cancel, 24 hours after the listing opens, LINE Pay from settings',async t=>{
 const db=new PGlite();await db.exec(fixture);await db.exec(sql);
 const query=async(s,args=[])=>(await db.query(s,args)).rows;
 const api=async(action,payload={},secret='c'.repeat(64))=>(await query('select private.self_checkout($1,$2::jsonb,$3) data',[action,JSON.stringify(payload),secret]))[0].data;
 const ADMIN='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';await db.exec(`select set_config('request.jwt.claim.sub','${ADMIN}',false)`);
 const admin=async(action,payload={})=>(await query('select private.admin_checkout($1,$2::jsonb) data',[action,JSON.stringify(payload)]))[0].data;
 const pid='77777777-7777-4777-8777-777777777777';await query("insert into products(id,sku,name_zh) values($1,'P8','8591 測試')",[pid]);await query('insert into inventory_balances values($1,100,now())',[pid]);await query('insert into inventory_valuations values($1,10)',[pid]);
 let s=await admin('settings');
 await t.test('defaults: 8591 off; LINE Pay collector pkft4567 / 威 stored as settings',async()=>{
  assert.equal(s.config.payment_methods.p8591.enabled,false);assert.equal(s.config.payment_methods.p8591.fee_percent,6);assert.equal(s.config.payment_methods.p8591.min_fee,6);assert.deepEqual(s.config.payment_methods.linepay,{linepay_id:'pkft4567',linepay_name:'威'});
 });
 s=await admin('save_settings',{version:s.version,config:{...s.config,enabled:true,allow_guest_checkout:true,discord_notify:true,max_unpaid_per_buyer:20,turnstile_site_key:'test_public_key_12345',payment_methods:{...s.config.payment_methods,p8591:{enabled:true,fee_percent:6,min_fee:6}}}});
 const order=(over={})=>({request_id:crypto.randomUUID(),line_id:'line-x',line_name:'買家八',email:`e${Math.random().toString(36).slice(2,8)}@example.com`,fb_name:'',note:'',payment_method:'p8591',p8591_member:'1234567',accepted_terms:true,terms_version:'2026-12-01',items:[{id:pid,qty:1,expected_price:80}],...over});
 const held=async()=>(await query('select private.checkout_held($1) n',[pid]))[0].n;
 const meta=async oid=>(await query('select value v from app_settings where key=$1',['checkout_order:'+oid]))[0].v;
 await t.test('8591 member number: digits only (the "No." prefix is fixed on the page)',async()=>{
  for(const bad of [undefined,'','No.123','12a','１２３',' 123','-1','1.5','1'.repeat(13)])await assert.rejects(api('create',order({p8591_member:bad})),e=>e.code==='PT423',String(bad));
  const o=await api('create',order({p8591_member:'0012'}));assert.equal(o.p8591.member,'0012');assert.equal(o.p8591.region,'tw','no region sent = Taiwan');
 });
 await t.test('8591 region: tw / hk stored on the order and in the notification; anything else refused',async()=>{
  for(const bad of ['jp','HK','x'])await assert.rejects(api('create',order({p8591_region:bad})),e=>e.code==='PT423',bad);
  const hk=await api('create',order({p8591_region:'hk'}));assert.equal(hk.p8591.region,'hk');assert.equal((await meta(hk.id)).p8591.region,'hk');
  assert.equal((await api('create',order({p8591_region:'tw'}))).p8591.region,'tw');
  await query("select private.checkout_notify('checkout_placed',$1)",[hk.id]);
  assert.equal((await query("select payload->>'p8591_region' r from private.notification_outbox where dedupe_key=$1",['checkout_placed:'+hk.id]))[0].r,'hk');
 });
 await t.test('8591 order: no bank details, no deadline, and never cancelled by the 60-minute rule (even after 13 hours)',async()=>{
  const o=await api('create',order());assert.equal(o.hold_until,null);assert.equal(o.p8591.opened_at,null);assert.equal(o.payment.bank_account,undefined);
  const before=await held();
  await query("update orders set created_at=now()-interval '13 hours' where id=$1",[o.id]);
  assert.equal((await query('select private.checkout_expire_due() n'))[0].n,0);
  const after=await api('lookup',{id:o.id});assert.equal(after.status,'pending_review');assert.equal(after.auto_cancelled,false);assert.equal(after.expired,false);
  assert.equal(await held(),before,'stock stays held while waiting for the listing');
  const list=await admin('list',{state:'awaiting_store'});assert.ok(list.orders.some(x=>x.id===o.id));assert.ok(list.counts.awaiting_store>=1);
  assert.deepEqual((await admin('list',{q:'No. 1234567'})).orders.map(x=>x.p8591.member).filter((v,i,a)=>a.indexOf(v)===i),['1234567'],'search by 8591 number');
  assert.ok(new Date(after.p8591.due_at)-new Date(after.created_at)===12*3600e3,'12-hour target shown to the owner');
 });
 await t.test('"opened the 8591 listing": 24-hour hold, buyer sees it, repeating changes nothing; cancelled only after 24 hours',async()=>{
  const o=await api('create',order());
  const opened=await admin('open_store',{id:o.id});const until=new Date(opened.p8591.store_until);
  assert.ok(Math.abs(until-Date.now()-24*3600e3)<60e3,'held for 24 hours from opening');assert.equal(opened.hold_until?new Date(opened.hold_until).getTime():0,until.getTime());
  const mine=await api('lookup',{id:o.id});assert.equal(mine.p8591.store_until,opened.p8591.store_until,'buyer lookup shows the listing deadline');
  assert.equal((await admin('open_store',{id:o.id})).p8591.store_until,opened.p8591.store_until,'second press keeps the first deadline');
  assert.ok((await admin('list',{state:'store_open'})).orders.some(x=>x.id===o.id));
  // 23 hours later: still open.
  await query(`update app_settings set value=value||jsonb_build_object('hold_until',(now()+interval '1 hour')::text,'report_grace_minutes',0) where key=$1`,['checkout_order:'+o.id]);
  await query('select private.checkout_expire_due()');assert.equal((await api('lookup',{id:o.id})).status,'pending_review');
  // Past 24 hours: cancelled automatically, stock released.
  const before=await held();
  await query(`update app_settings set value=value||jsonb_build_object('hold_until',(now()-interval '1 minute')::text,'report_grace_minutes',0) where key=$1`,['checkout_order:'+o.id]);
  await query('select private.checkout_expire_due()');const gone=await api('lookup',{id:o.id});assert.equal(gone.status,'cancelled');assert.equal(gone.auto_cancelled,true);assert.equal(await held(),before-1);
  await assert.rejects(admin('open_store',{id:(await api('create',order({payment_method:'linepay',p8591_member:undefined}))).id}),/Not an 8591 order/);
  await db.exec("select set_config('request.jwt.claim.sub','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',false)");await assert.rejects(admin('open_store',{id:o.id}),/insufficient_privilege/);await db.exec(`select set_config('request.jwt.claim.sub','${ADMIN}',false)`);
 });
 await t.test('8591 waiting over 12 hours: one Discord reminder per 12 hours, only code, LINE name and hours; never cancelled',async()=>{
  const reminders=async oid=>(await query("select dedupe_key,payload from private.notification_outbox where dedupe_key like 'checkout_8591_waiting:'||$1||':%' order by id",[oid])).map(r=>r.payload);
  const at=async(oid,h)=>{await query(`update orders set created_at=now()-make_interval(hours=>${h}) where id=$1`,[oid]);await query('select private.checkout_expire_due()')};
  const o=await api('create',order({line_name:'等候客人'})),opened=await api('create',order());await admin('open_store',{id:opened.id});
  await at(o.id,11);assert.equal((await reminders(o.id)).length,0,'nothing before 12 hours');
  await at(o.id,13);let r=await reminders(o.id);assert.equal(r.length,1);
  assert.deepEqual(r[0],{type:'checkout_8591_waiting',code:o.code,line_name:'等候客人',hours:13},'code, LINE name and hours only');
  for(let i=0;i<5;i++)await query('select private.checkout_expire_due()');await at(o.id,23);assert.equal((await reminders(o.id)).length,1,'no repeat inside the same 12 hours');
  await at(o.id,25);assert.equal((await reminders(o.id)).length,2,'one more after another 12 hours');await at(o.id,30);assert.equal((await reminders(o.id)).length,2);
  assert.equal((await api('lookup',{id:o.id})).status,'pending_review','still not cancelled');
  await at(opened.id,30);assert.equal((await reminders(opened.id)).length,0,'opened listings are not reminded');
  s=await admin('settings');s=await admin('save_settings',{version:s.version,config:{...s.config,discord_notify:false}});
  const quiet=await api('create',order());await at(quiet.id,13);assert.equal((await reminders(quiet.id)).length,0,'Discord switch off: nothing queued');
  s=await admin('settings');s=await admin('save_settings',{version:s.version,config:{...s.config,discord_notify:true}});
 });
 await t.test('8591 fee follows the official 8591 calculator: P = max(S + 6, floor(S / 0.94)), fee = P - S',async()=>{
  const amounts=async(sub,pct=6,min=6)=>(await query('select private.checkout_8591_amounts($1,$2,$3) a',[sub,pct,min]))[0].a;
  // Values Jacky measured on the official 8591 fee calculator.
  for(const [sub,pay] of [[110,117],[120,127],[350,372],[5000,5319],[80,86],[94,100]])assert.deepEqual(await amounts(sub),{fee_percent:6,min_fee:6,subtotal:sub,fee:pay-sub,payable:pay},`${sub} -> ${pay}`);
  assert.deepEqual(await amounts(1),{fee_percent:6,min_fee:6,subtotal:1,fee:6,payable:7},'minimum fee');
  assert.equal((await amounts(2147483647)).payable,2284557071,'largest order total');
  assert.deepEqual(await amounts(350,0,0),{fee_percent:0,min_fee:0,subtotal:350,fee:0,payable:350});
  for(const [pct,min] of [[6,6],[6.5,6],[10,0],[29.99,20]]){const bp=Math.round(pct*100);
   const rows=await query('select n,private.checkout_8591_amounts(n,$1,$2) a from generate_series(1,5000) n',[pct,min]);
   for(const {n,a} of rows){assert.equal(a.payable,Math.max(n+min,Number(BigInt(n)*10000n/BigInt(10000-bp))),`${pct}% min ${min}: ${n}`);assert.equal(a.fee,a.payable-n);assert.ok(a.fee>=min)}}
  for(const bad of [{fee_percent:-1},{fee_percent:30},{fee_percent:6.123},{fee_percent:'6'},{fee_percent:null},{min_fee:-1},{min_fee:1.5},{min_fee:'6'},{min_fee:1001},{min_fee:null}])
   await assert.rejects((async()=>{const cur=await admin('settings');return admin('save_settings',{version:cur.version,config:{...cur.config,payment_methods:{...cur.config.payment_methods,p8591:{enabled:true,fee_percent:6,min_fee:6,...bad}}}})})(),/Invalid checkout settings/,JSON.stringify(bad));
 });
 await t.test('8591 fee rate, minimum and amounts are fixed on the order; changing the setting only affects new orders',async()=>{
  assert.deepEqual((await api('config')).p8591,{fee_percent:6,min_fee:6});
  const o=await api('create',order({items:[{id:pid,qty:1,expected_price:80}]}));
  assert.deepEqual({pct:o.p8591.fee_percent,min:o.p8591.min_fee,sub:o.p8591.subtotal,fee:o.p8591.fee,pay:o.p8591.payable},{pct:6,min:6,sub:80,fee:6,pay:86});assert.equal(o.total,80,'order total stays the product subtotal');
  let cur=await admin('settings');cur=await admin('save_settings',{version:cur.version,config:{...cur.config,payment_methods:{...cur.config.payment_methods,p8591:{enabled:true,fee_percent:10,min_fee:10}}}});
  assert.equal((await api('lookup',{id:o.id})).p8591.payable,86,'old order unchanged');
  const n=await api('create',order());assert.deepEqual([n.p8591.fee_percent,n.p8591.min_fee,n.p8591.payable],[10,10,90],'80 at 10% min 10: max(90, 88) = 90');
  const lp=await api('create',order({payment_method:'linepay',p8591_member:undefined}));assert.equal(lp.p8591,null);assert.equal(lp.total,80,'other methods unchanged');
  const notice=(await query('select payload from private.notification_outbox where dedupe_key=$1',['checkout_order:'+o.id]))[0].payload;
  assert.deepEqual([notice.p8591_subtotal,notice.p8591_fee,notice.p8591_payable,notice.p8591_fee_percent,notice.p8591_min_fee],[80,6,86,6,6]);
  cur=await admin('settings');await admin('save_settings',{version:cur.version,config:{...cur.config,payment_methods:{...cur.config.payment_methods,p8591:{enabled:true,fee_percent:6,min_fee:6}}}});
 });
 await t.test('Discord notice carries the 8591 member number',async()=>{
  const o=await api('create',order({p8591_member:'9988'}));const n=(await query("select payload from private.notification_outbox where dedupe_key=$1",['checkout_order:'+o.id]))[0].payload;assert.equal(n.p8591_member,'9988');assert.equal(n.method,'p8591');
 });
 await t.test('LINE Pay: 60-minute hold and a screenshot is required',async()=>{
  const o=await api('create',order({payment_method:'linepay',p8591_member:undefined}));assert.equal(o.p8591,null);
  assert.ok(Math.abs(new Date(o.hold_until)-Date.now()-60*60e3)<60e3,'60-minute hold');
  const report={amount:80,paid_at:new Date().toISOString()};
  await assert.rejects(api('report',{id:o.id,report}),e=>e.code==='PT433','no screenshot');
  await assert.rejects(api('report',{id:o.id,report:{...report,proofs:[]}}),e=>e.code==='PT433','empty list');
  const path=o.id+'/'+crypto.randomUUID()+'.jpg';await query("insert into storage.objects(bucket_id,name) values('payment-proofs',$1)",[path]);
  assert.equal((await api('report',{id:o.id,report:{...report,proofs:[path]}})).payment_reported,true);
 });
 await t.test('LINE Pay collector comes from settings: changing it in the admin changes what buyers see',async()=>{
  assert.deepEqual((await api('config')).linepay,{linepay_id:'pkft4567',linepay_name:'威'});
  s=await admin('settings');s=await admin('save_settings',{version:s.version,config:{...s.config,payment_methods:{...s.config.payment_methods,linepay:{linepay_id:'new.friend_01',linepay_name:'小明'}}}});
  assert.deepEqual((await api('config')).linepay,{linepay_id:'new.friend_01',linepay_name:'小明'});
  const o=await api('create',order({payment_method:'linepay',p8591_member:undefined}));assert.equal(o.payment.linepay_id,'new.friend_01');assert.equal(o.payment.linepay_name,'小明');
  s=await admin('settings');await admin('save_settings',{version:s.version,config:{...s.config,payment_methods:{...s.config.payment_methods,linepay:{linepay_id:'bad id',linepay_name:'小明'}}}});
  const c=await api('config');assert.equal(c.linepay,null);assert.ok(!c.payment_methods.includes('linepay'),'an invalid LINE ID turns LINE Pay off');
 });
 await db.close();
});
