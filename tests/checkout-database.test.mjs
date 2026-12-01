import test from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';import {PGlite} from '@electric-sql/pglite';
const fixture=await readFile(new URL('./checkout-fixture.sql',import.meta.url),'utf8'),sql=await readFile(new URL('../supabase/review/self-checkout.sql',import.meta.url),'utf8');
test('checkout SQL: lifecycle, inventory, capabilities, immutable prices, and admin gates in PostgreSQL',async t=>{
 const db=new PGlite();await db.exec(fixture);await db.exec(sql);
 const query=async(s,args=[])=>(await db.query(s,args)).rows;
 const api=async(action,payload={},secret='a'.repeat(64))=>(await query('select private.self_checkout($1,$2::jsonb,$3) data',[action,JSON.stringify(payload),secret]))[0].data;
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
 await t.test('partial payment keeps reservation; full payment + known costs allows manual delivery once',async()=>{await query('update orders set received_amount_twd=20 where id=$1',[p.request_id]);await query("update app_settings set value=jsonb_set(value,'{hold_until}',to_jsonb((now()-interval '1 day')::text)) where key=$1",['checkout_order:'+p.request_id]);assert.equal((await query('select private.checkout_held($1)::int qty',[pid]))[0].qty,1);await query('update orders set received_amount_twd=80 where id=$1',[p.request_id]);let ord=(await query('select * from orders where id=$1',[p.request_id]))[0];await admin('ready',{id:ord.id,version:ord.updated_at,costs:{}});const key=id();await query('select * from public.admin_complete_order_and_deduct_stock($1,$2)',[ord.id,key]);await query('select * from public.admin_complete_order_and_deduct_stock($1,$2)',[ord.id,key]);assert.equal((await query('select quantity_on_hand from inventory_balances'))[0].quantity_on_hand,1);assert.equal((await query("select count(*)::int n from inventory_movements where movement_type='sale'"))[0].n,1);assert.equal((await api('lookup',{id:ord.id})).status,'completed')});
 await t.test('upper and lower case spellings of one product UUID cannot reserve the stock twice',async()=>{const hex='aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';await query("insert into products(id,sku,name_zh) values($1,'HEX','字母編號商品')",[hex]);await query('insert into inventory_balances values($1,2,now())',[hex]);
  const before=Number((await query('select count(*) n from orders'))[0].n);
  await assert.rejects(api('create',{...payload(id(),'hex@example.com'),items:[{id:hex,qty:2,expected_price:80},{id:hex.toUpperCase(),qty:2,expected_price:80}]}),/Duplicate/);
  assert.equal(Number((await query('select count(*) n from orders'))[0].n),before);assert.equal(Number((await query('select private.checkout_held($1) h',[hex]))[0].h),0)});
 await t.test('report renewal re-checks expiry with the wall clock, not the transaction start time',async()=>{const r=payload(id(),'clock@example.com');await api('create',r);const key='checkout_order:'+r.request_id;
  await db.exec('begin');try{await query("update app_settings set value=jsonb_set(value,'{hold_until}',to_jsonb((now()+interval '30 milliseconds')::text)) where key=$1",[key]);await query('select pg_sleep(0.1)');
   await assert.rejects(api('report',{id:r.request_id,report:{amount:80,last_five:'01234',paid_at:new Date(Date.now()-60000).toISOString()}}),/expired/)}finally{await db.exec('rollback')}
  await api('cancel',{id:r.request_id})});
 await t.test('expiry auto-cancels the unpaid hold; a late payment on it cannot reserve or ship stock',async()=>{const exp=payload(id(),'expired@example.com');await api('create',exp);await query("update app_settings set value=jsonb_set(value,'{hold_until}',to_jsonb((now()-interval '1 minute')::text)) where key=$1",['checkout_order:'+exp.request_id]);const looked=await api('lookup',{id:exp.request_id});assert.equal(looked.status,'cancelled');assert.equal(looked.auto_cancelled,true);await assert.rejects(api('report',{id:exp.request_id,report:{amount:80,last_five:'01234',paid_at:new Date().toISOString()}}),/expired or closed/);await api('create',payload(id(),'new@example.com'));await query('update orders set received_amount_twd=80 where id=$1',[exp.request_id]);assert.equal((await query('select private.checkout_held($1)::int qty',[pid]))[0].qty,1,'late payment on a cancelled order holds nothing');const late=(await query('select * from orders where id=$1',[exp.request_id]))[0];await assert.rejects(admin('ready',{id:late.id,version:late.updated_at,costs:{}}),/payment/,'cancelled order cannot go to delivery')});
 await t.test('unknown costs stay unknown until owner supplies them; closed checkout still allows lookup',async()=>{
  const active=(await query("select o.* from orders o join app_settings s on s.key='checkout_order:'||o.id::text where o.customer_contact_private like '%Email: new@example.com%'"))[0];
  await query('update order_items set unit_cost_snapshot_twd=null where order_id=$1',[active.id]);await query('update orders set received_amount_twd=80 where id=$1',[active.id]);
  await assert.rejects(admin('ready',{id:active.id,version:active.updated_at,costs:{}}),/costs/);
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
 const api=async(action,payload={},secret='a'.repeat(64))=>(await query('select private.self_checkout($1,$2::jsonb,$3) data',[action,JSON.stringify(payload),secret]))[0].data;
 const admin=async(action,payload={})=>(await query('select private.admin_checkout($1,$2::jsonb) data',[action,JSON.stringify(payload)]))[0].data;
 const pid='33333333-3333-4333-8333-333333333333';await query("insert into products(id,sku,name_zh) values($1,'V2','測試商品 v2')",[pid]);await query('insert into inventory_balances values($1,100,now())',[pid]);await query('insert into inventory_valuations values($1,10)',[pid]);
 const id=()=>crypto.randomUUID();
 const order=(over={})=>({request_id:id(),line_id:'line-'+Math.random().toString(36).slice(2,8),line_name:'買家',email:`b${Math.random().toString(36).slice(2,8)}@example.com`,fb_name:'',note:'',payment_method:'bank',accepted_terms:true,terms_version:'2026-12-01',items:[{id:pid,qty:1,expected_price:80}],...over});
 await db.exec("select set_config('request.jwt.claim.sub','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',false)");
 let s=await admin('settings');
 await t.test('defaults: 60-minute hold, new terms version, guest checkout and buyer cancel off',async()=>{
  assert.equal(s.config.hold_minutes,60);assert.equal(s.config.terms_version,'2026-12-01');assert.match(s.config.terms_zh,/未付款保留 1 小時/);
  assert.equal(s.config.allow_guest_checkout,false);assert.equal(s.config.allow_buyer_cancel_unpaid,false);assert.equal(s.config.max_unpaid_per_buyer,2);
 });
 const bank={bank_name:'測試銀行',bank_code:'004',bank_account:'0000012345',account_name:'測試戶名'};
 s=await admin('save_settings',{version:s.version,config:{...s.config,enabled:true,turnstile_site_key:'test_public_key_12345',payment_methods:{...s.config.payment_methods,bank,p8591:{instructions_zh:'到 8591 賣場下標',instructions_en:'Buy on our 8591 listing'}}}});
 await t.test('guest checkout is refused while the switch is off',async()=>{await assert.rejects(api('create',order()),/Sign in/)});
 s=await admin('save_settings',{version:s.version,config:{...s.config,allow_guest_checkout:true}});
 await t.test('config lists available methods but never returns payment details',async()=>{
  const c=await api('config');assert.deepEqual(c.payment_methods,['bank','p8591']);assert.doesNotMatch(JSON.stringify(c),/0000012345|測試戶名/);
 });
 await t.test('LINE ID, LINE name and a valid email are required; FB name is optional',async()=>{
  for(const bad of [{line_id:''},{line_name:' '},{email:''},{email:'not-an-email'},{fb_name:'x'.repeat(101)}])await assert.rejects(api('create',order(bad)),/buyer details/);
  const o=await api('create',order({fb_name:'FB 名稱'}));assert.equal(o.contact.fb_name,'FB 名稱');assert.equal(o.contact.line_name,'買家');
  const row=(await query('select customer_contact_private c from orders where id=$1',[o.id]))[0].c;assert.match(row,/LINE ID: .*｜LINE 名稱: 買家｜Email: .*｜FB: FB 名稱/);
 });
 await t.test('only complete Taiwan methods can be used; overseas and incomplete ones are refused',async()=>{
  for(const m of ['paypal','usdt','alipay','cardless','linepay',''])await assert.rejects(api('create',order({payment_method:m})),/Payment method not available/);
  const o=await api('create',order({payment_method:'p8591'}));assert.equal(o.payment_method,'p8591');assert.equal(o.payment.instructions_zh,'到 8591 賣場下標');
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
  for(const x of [a,b])await query(`update app_settings set value=jsonb_set(value,'{hold_until}',to_jsonb((now()-interval '1 minute')::text)) where key=$1`,['checkout_order:'+x.request_id]);
  const n=(await query('select private.checkout_expire_due() n'))[0].n;assert.ok(n>=1);
  const la=await api('lookup',{id:a.request_id});assert.equal(la.status,'cancelled');assert.equal(la.auto_cancelled,true);
  assert.equal((await query('select cancellation_reason r from orders where id=$1',[a.request_id]))[0].r,'逾時未付款自動取消');
  const lb=await api('lookup',{id:b.request_id},'b'.repeat(64));assert.notEqual(lb.status,'cancelled','reported order not auto-cancelled');
 });
 await t.test('transfer time in the future and before the order are separate errors; 8591 needs its order number',async()=>{
  const o=order();await api('create',o);
  await assert.rejects(api('report',{id:o.request_id,report:{amount:80,last_five:'12345',paid_at:new Date(Date.now()+3600e3).toISOString()}}),e=>e.code==='PT431');
  await assert.rejects(api('report',{id:o.request_id,report:{amount:80,last_five:'12345',paid_at:new Date(Date.now()-86400e3).toISOString()}}),e=>e.code==='PT432');
  await assert.rejects(api('report',{id:o.request_id,report:{amount:80,paid_at:new Date().toISOString()}}),/Invalid transfer report/,'bank needs last five');
  const p=order({payment_method:'p8591'});await api('create',p);
  await assert.rejects(api('report',{id:p.request_id,report:{amount:80,paid_at:new Date().toISOString()}}),/Invalid transfer report/,'8591 needs order number');
  assert.equal((await api('report',{id:p.request_id,report:{amount:80,order_ref:'A12345678',paid_at:new Date().toISOString()}})).payment_reported,true);
 });
 await t.test('each buyer may hold at most 2 unpaid orders (by email or by caller fingerprint)',async()=>{
  const email='limit@example.com',fp='f'.repeat(64);
  await api('create',order({email}));await api('create',order({email}));
  await assert.rejects(api('create',order({email})),/Too many unpaid/);
  await api('create',order({client_fingerprint:fp}));await api('create',order({client_fingerprint:fp}));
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
