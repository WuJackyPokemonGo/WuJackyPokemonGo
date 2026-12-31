// 付款回報寬限（Jacky 12/11）：轉帳／無卡／LINE Pay 下單後 60 分鐘內付清；之後 60 分鐘仍可回報、庫存保留；
// 下單後 2 小時沒回報才自動取消。已回報的保留到 Jacky 核對完。30 天內 2 筆逾時未付款不能再自助下單。
import test from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';import {PGlite} from '@electric-sql/pglite';
const read=f=>readFile(new URL('../'+f,import.meta.url),'utf8');
const fixture=await read('tests/checkout-fixture.sql'),sql=await read('supabase/review/self-checkout.sql'),patch=await read('supabase/review/payment-grace.sql'),unpaidCap=await read('supabase/review/unpaid-cap-reported.sql');
// 後來的 unpaid-cap-reported.sql 改了同一段；先把它退回，再退回寬限修補。
function beforeUnpaidCap(src){let old=src;
 for(const m of unpaidCap.matchAll(/src:=replace\(src,\$(a\d+)\$([\s\S]*?)\$\1\$,\$(b\d+)\$([\s\S]*?)\$\3\$\);/g)){assert.equal(old.split(m[4]).length,2,m[4].slice(0,60));old=old.replace(m[4],m[2])}
 return old}
// canonical 退回套用前：把修補檔裡每組 $bN$→$aN$ 換回去，拿掉 helper 與預設值。
function beforeGrace(src){let old=beforeUnpaidCap(src);
 for(const m of patch.matchAll(/src:=replace\(src,\$(a\d+)\$([\s\S]*?)\$\1\$,\$(b\d+)\$([\s\S]*?)\$\3\$\);/g)){assert.equal(old.split(m[4]).length,2,m[4].slice(0,60));old=old.replace(m[4],m[2])}
 const h=old.indexOf('-- 回報寬限（payment-grace.sql'),he=old.indexOf('revoke all on function private.checkout_report_until(jsonb) from public,anon,authenticated;\n\n',h);assert.ok(h>0&&he>h);
 old=old.slice(0,h)+old.slice(he+'revoke all on function private.checkout_report_until(jsonb) from public,anon,authenticated;\n\n'.length);
 const d="'hold_minutes',60,'report_grace_minutes',60,'report_hold_hours',24,'max_units',20,'max_unpaid_per_buyer',1,";assert.equal(old.split(d).length,2);
 old=old.replace("length(coalesce(cfg->>'terms_zh','')) not between 1 and 6000","length(coalesce(cfg->>'terms_zh','')) not between 1 and 4000").replace("length(coalesce(cfg->>'terms_en','')) not between 1 and 12000","length(coalesce(cfg->>'terms_en','')) not between 1 and 8000").replace("length(coalesce(cfg->>'terms_en','')) not between 1 and 8000","length(coalesce(cfg->>'terms_en','')) not between 1 and 4000");
 return old.replace(d,"'hold_minutes',60,'report_hold_hours',24,'max_units',20,'max_unpaid_per_buyer',2,")}
const FNS=['checkout_held(uuid,uuid)','checkout_expire_due()','checkout_snapshot(uuid)','self_checkout(text,jsonb,text)','admin_checkout(text,jsonb)','checkout_report_until(jsonb)'];
const defs=async db=>{const out={};for(const f of FNS)out[f]=(await db.query(`select pg_get_functiondef('private.${f}'::regprocedure) d`)).rows[0].d;return out};
test('回報寬限：修補檔套在舊版後與 canonical 相同，重跑不改；設定只在第一次補上',async()=>{
 const oldDb=new PGlite();await oldDb.exec(fixture);await oldDb.exec(beforeGrace(sql));
 await oldDb.exec(patch);await oldDb.exec(await read('supabase/review/terms-en-limit.sql'));await oldDb.exec(await read('supabase/review/terms-limit-12000.sql'));await oldDb.exec(unpaidCap);const newDb=new PGlite();await newDb.exec(fixture);await newDb.exec(sql);const want=await defs(newDb);
 assert.deepEqual(await defs(oldDb),want);
 const cfg=async db=>(await db.query(`select value->'report_grace_minutes' g,value->'max_unpaid_per_buyer' m from app_settings where key='self_checkout'`)).rows[0];
 assert.deepEqual(await cfg(oldDb),{g:60,m:1});
 await oldDb.exec(`update app_settings set value=value||'{"report_grace_minutes":30,"max_unpaid_per_buyer":3}' where key='self_checkout'`);
 await oldDb.exec(patch);assert.deepEqual(await defs(oldDb),want);assert.deepEqual(await cfg(oldDb),{g:30,m:3},'重跑不覆蓋 Jacky 之後的調整');
});
test('回報寬限：期限後不能付但能回報、庫存保留；2 小時沒回報才取消；已回報保留到核對；逾時 2 次不能再下單',async t=>{
 const db=new PGlite();await db.exec(fixture);await db.exec(sql);
 const query=async(s,args=[])=>(await db.query(s,args)).rows;
 const apiRaw=async(action,payload={},secret='a'.repeat(64))=>(await query('select private.self_checkout($1,$2::jsonb,$3) data',[action,JSON.stringify(payload),secret]))[0].data;
 const api=async(action,payload={},secret='a'.repeat(64))=>{if(action==='report'&&payload.report&&!('proofs' in payload.report)){const path=payload.id+'/'+crypto.randomUUID()+'.jpg';await query("insert into storage.objects(bucket_id,name) values('payment-proofs',$1)",[path]);payload={...payload,report:{...payload.report,proofs:[path]}}}return apiRaw(action,payload,secret)};
 const admin=async(action,payload={})=>(await query('select private.admin_checkout($1,$2::jsonb) data',[action,JSON.stringify(payload)]))[0].data;
 const pid='44444444-4444-4444-8444-444444444444';await query("insert into products(id,sku,name_zh) values($1,'LAST','最後一件')",[pid]);await query('insert into inventory_balances values($1,1,now())',[pid]);await query('insert into inventory_valuations values($1,10)',[pid]);
 const id=()=>crypto.randomUUID();
 const order=(over={})=>({request_id:id(),line_id:'line-x',line_name:'買家',email:`g${Math.random().toString(36).slice(2,8)}@example.com`,fb_name:'',note:'',payment_method:'bank',accepted_terms:true,terms_version:'2026-12-01',items:[{id:pid,qty:1,expected_price:80}],...over});
 await db.exec("select set_config('request.jwt.claim.sub','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',false)");
 let s=await admin('settings');
 s=await admin('save_settings',{version:s.version,config:{...s.config,enabled:true,allow_guest_checkout:true,turnstile_site_key:'test_public_key_12345',payment_methods:{...s.config.payment_methods,bank:{bank_name:'測試銀行',bank_code:'004',bank_account:'0000012345',account_name:'測試'},p8591:{enabled:true,fee_percent:6,min_fee:6}}}});
 const held=async()=>Number((await query('select private.checkout_held($1) h',[pid]))[0].h);
 const shift=(oid,expr)=>query(`update app_settings set value=value||jsonb_build_object('hold_until',(${expr})::text) where key=$1`,['checkout_order:'+oid]);
 const report={amount:80,last_five:'12345',paid_at:new Date().toISOString()};
 await t.test('設定：寬限 60 分、每人 1 筆未付款；config 給前台寬限分鐘數；非數字或超過 1440 拒收',async()=>{
  assert.equal(s.config.report_grace_minutes,60);assert.equal(s.config.max_unpaid_per_buyer,1);
  assert.equal((await api('config')).report_grace_minutes,60);
  for(const bad of ['abc',2000,-1])await assert.rejects(admin('save_settings',{version:s.version,config:{...s.config,report_grace_minutes:bad}}),/Invalid checkout settings/);
 });
 let a;
 await t.test('下單：付款期限 60 分、回報到 120 分；期限內 pay_closed=false',async()=>{
  a=order();const o=await api('create',a);const t0=Date.now();
  assert.ok(Math.abs(new Date(o.hold_until)-t0-60*60e3)<60e3);assert.ok(Math.abs(new Date(o.report_until)-t0-120*60e3)<60e3);
  assert.equal(o.pay_closed,false);assert.equal(o.expired,false);assert.equal(await held(),1);
 });
 await t.test('第 61 分鐘：不能再付、但可以回報；庫存仍保留，別人買不到最後一件，也不會被自動取消',async()=>{
  await shift(a.request_id,"now()-interval '1 minute'");
  const o=await api('lookup',{id:a.request_id});assert.equal(o.pay_closed,true);assert.equal(o.expired,false);assert.equal(o.status,'pending_review');
  assert.equal(await held(),1);await assert.rejects(api('create',order()),/stock/);
  assert.equal((await query('select private.checkout_expire_due() n'))[0].n,0);
  const r=await api('report',{id:a.request_id,report});assert.equal(r.payment_reported,true);assert.equal(r.pay_closed,false);
 });
 await t.test('已回報：就算超過 24 小時也不釋出、不取消，保留到 Jacky 核對',async()=>{
  await shift(a.request_id,"now()-interval '3 days'");
  assert.equal((await query('select private.checkout_expire_due() n'))[0].n,0);assert.equal(await held(),1);
  const o=await api('lookup',{id:a.request_id});assert.equal(o.expired,false);assert.notEqual(o.status,'cancelled');
  const row=(await query('select updated_at from orders where id=$1',[a.request_id]))[0];await admin('cancel',{id:a.request_id,version:row.updated_at,reason:'查無款項'});assert.equal(await held(),0);
 });
 const email='late@example.com';
 await t.test('下單後 2 小時沒回報：自動取消、釋出；之後不能回報（請 LINE 聯繫）',async()=>{
  const b=order({email});await api('create',b);await shift(b.request_id,"now()-interval '61 minutes'");
  assert.equal((await query('select private.checkout_expire_due() n'))[0].n,1);assert.equal(await held(),0);
  const o=await api('lookup',{id:b.request_id});assert.equal(o.auto_cancelled,true);
  await assert.rejects(api('report',{id:b.request_id,report}),/expired or closed/);
 });
 await t.test('30 天內 2 筆逾時未付款：同 Email 不能再自助下單；別人照常',async()=>{
  const c=order({email});await api('create',c);await shift(c.request_id,"now()-interval '61 minutes'");await query('select private.checkout_expire_due()');
  await assert.rejects(api('create',order({email})),/Too many expired unpaid orders/);
  const ok=await api('create',order());assert.equal(ok.status,'pending_review');
 });
 await t.test('8591 不受寬限影響（沒有 report_until）',async()=>{
  await query('update inventory_balances set quantity_on_hand=5 where product_id=$1',[pid]);
  const p=await api('create',order({payment_method:'p8591',p8591_member:'555'}));assert.equal(p.report_until,null);assert.equal(p.pay_closed,false);
 });
 await t.test('舊訂單（沒有寬限欄位）照舊：期限一到就算過期',async()=>{
  const o=order();await api('create',o);
  await query(`update app_settings set value=(value-'report_grace_minutes')||jsonb_build_object('hold_until',(now()-interval '1 minute')::text) where key=$1`,['checkout_order:'+o.request_id]);
  const l=await api('lookup',{id:o.request_id});assert.equal(l.auto_cancelled,true);
 });
 await db.close();
});
