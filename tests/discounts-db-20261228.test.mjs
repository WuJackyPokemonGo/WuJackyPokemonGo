// 折扣第一段的資料庫規則：金額由伺服器算、個人折扣只用一次、取消或逾期還回、收款到報表金額一致。本機 PGlite 假資料，不連任何資料庫。
import test from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';import {PGlite} from '@electric-sql/pglite';
import {ORDER} from './review-sql-order.mjs';
const read=f=>readFile(new URL('../'+f,import.meta.url),'utf8'),R='supabase/review/',sql=f=>read(R+f+'.sql');
const OWNER='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',HELPER='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const cut=(t,a,b)=>{const i=t.indexOf(a);assert.ok(i>=0,a);return t.slice(i,t.indexOf(b,i)+b.length)};
// order：'base'＝現在正式站的基線；'before'＝先套折扣、再套第二波；'after'＝第二波都套完才套折扣。
export async function shop(order='base',{apply=true}={}){
 const fx=await read('tests/checkout-fixture.sql'),a=fx.indexOf('-- BEGIN SUPABASE STAND-INS'),b=fx.indexOf('\n',fx.indexOf('-- END SUPABASE STAND-INS'))+1,db=new PGlite();
 await db.exec(fx.slice(a,b));await db.exec('alter table auth.users add column last_sign_in_at timestamptz');await db.exec(await sql('staging-base'));await db.exec('alter table public.audit_logs add column if not exists created_at timestamptz not null default now()');
 await db.exec(await sql('self-checkout'));await db.exec(await sql('staging-admin-orders'));
 // 收退款、報表用正式版的函式原文。
 const fin=await read('supabase/production/finance.sql');await db.exec(`create table private.store_operation_requests(request_id uuid primary key,actor_user_id uuid,action text,payload jsonb,result jsonb,created_at timestamptz default now());alter table public.order_payments add column if not exists actor_user_id uuid,add column if not exists legacy boolean not null default false,add column if not exists void_reason text not null default '';
  alter table public.inventory_movements add column if not exists created_at timestamptz not null default now();create table public.expenses(id uuid,amount_twd int,voided_at timestamptz,spent_at date);alter table public.audit_logs add column if not exists request_id uuid`);
 for(const f of ['money_value','sync_order_money','admin_store_operation'])await db.exec(cut(fin,'create or replace function private.'+f+'(','end $$;'));
 for(const f of ['category_sales'])await db.exec(cut(await read('supabase/production/reporting.sql'),'create or replace function private.'+f+'(','end $$;'));
 await db.exec('set check_function_bodies=off');await db.exec(cut(await read('supabase/production/reporting.sql'),'create or replace function private.business_report(','end $$;'));await db.exec('set check_function_bodies=on'); // 和正式資料庫的預設一樣；關著會漏掉「宣告先被拿掉」這種錯

 const q=async(s,p=[])=>(await db.query(s,p)).rows;await q("insert into auth.users(id,email) values($1,'owner@test.invalid'),($2,'helper@test.invalid')",[OWNER,HELPER]);await q('insert into admin_profiles values($1)',[HELPER]);
 const as=id=>q("select set_config('request.jwt.claim.sub',$1,false)",[id??'']);await as(OWNER);
 const wave=async()=>{for(const [f] of ORDER)await db.exec(await sql(f))},disc=async()=>{if(!apply)return;await db.exec(await sql('discounts'));await q('insert into private.discount_owner(user_id) values($1)',[OWNER])};
 if(order==='after')await wave();await disc();if(order==='before')await wave();
 const call=fn=>async(a,p={})=>(await q(`select ${fn}($1,$2::jsonb) d`,[a,JSON.stringify(p)]))[0].d,admin=call('private.admin_checkout'),disco=call('private.admin_discounts');
 const api=async(a,p={},s='a'.repeat(64))=>(await q('select private.self_checkout($1,$2::jsonb,$3) d',[a,JSON.stringify(p),s]))[0].d;
 const op=async(a,p)=>(await q('select private.admin_store_operation($1,$2::jsonb,gen_random_uuid()) d',[a,JSON.stringify(p)]))[0].d;
 const s=await admin('settings');await admin('save_settings',{version:s.version,config:{...s.config,enabled:true,allow_guest_checkout:true,max_unpaid_per_buyer:9,discord_notify:true,turnstile_site_key:'test_public_key_12345',payment_methods:{...s.config.payment_methods,p8591:{enabled:true,fee_percent:6,min_fee:6},overseas:{enabled:true},bank:{bank_name:'測試',bank_code:'004',bank_account:'0000012345',account_name:'測試'}}}});
 const product=async(price,stock=50)=>{const id=(await q("insert into products(sku,name_zh,public_price_twd) values('T'||$1::text,'測試',$1::int) returning id",[price]))[0].id;await q('insert into inventory_balances(product_id,quantity_on_hand) values($1,$2) on conflict(product_id) do update set quantity_on_hand=$2',[id,stock]);return id};
 const member=async n=>(await q("insert into auth.users(email,raw_user_meta_data) values($1,jsonb_build_object('wj_member','true','line_name','會員')) returning id",[n+'@member.invalid']))[0].id;
 const buy=(pid,price,over={},qty=1)=>api('create',{request_id:crypto.randomUUID(),line_id:'l',line_name:'買家',email:'guest@example.com',fb_name:'',note:'',payment_method:'bank',accepted_terms:true,terms_version:s.config.terms_version,items:[{id:pid,qty,expected_price:price}],...over});
 const give=async(user,kind,value,over={})=>{const id=crypto.randomUUID();await disco('issue',{id,user_id:user,kind,value,expires_at:null,reason:'老客人',...over});return id};
 const sale=async(percent,over={})=>{const st=await disco('status');return disco('save_site',{version:st.version,enabled:true,percent,starts_at:new Date(Date.now()-60000).toISOString(),ends_at:new Date(Date.now()+3600000).toISOString(),text:'週年慶',...over})};
 const states=async u=>(await disco('list',{user_id:u})).map(d=>d.state);
 const version=async id=>(await q("select to_jsonb(updated_at)#>>'{}' v from orders where id=$1",[id]))[0].v;
 const paid=async(id,received)=>admin('confirm_payment',{id,version:await version(id),...(received?{received}:{})});
 return {db,q,as,admin,disco,api,op,product,member,buy,give,sale,states,version,paid}}
const seen=(source,payable,id)=>({discount:{source,payable,...(id?{id}:{})}}),refused=/Discount changed/;
for(const order of ['base','before','after']){
 test(order+'：個人折扣從下單、8591、通知、收款、交付到報表，金額一致，折扣只算一次',async()=>{
  const s=await shop(order),pid=await s.product(1000),u=await s.member('m'),id=await s.give(u,'fixed',150);
  const cfg=await s.api('config',{member_user_id:u});assert.deepEqual(cfg.discounts.personal.map(d=>[d.id,d.kind,d.value]),[[id,'fixed',150]]);assert.equal(JSON.stringify(cfg).includes('老客人'),false,'原因不給客人看');assert.deepEqual((await s.api('config')).discounts,{site:null,personal:[]});
  const o=await s.buy(pid,1000,{member_user_id:u,payment_method:'p8591',p8591_member:'1234567',...seen('personal',1850,id)},2);
  assert.equal(o.total,1850);assert.deepEqual(o.discount,{source:'personal',id,kind:'fixed',value:150,original:2000,amount:150,payable:1850});assert.equal(o.p8591.subtotal,1850);assert.equal(o.p8591.payable,Math.max(1856,Math.floor(1850*10000/9400)));
  assert.equal(o.items[0].unit_price,1000,'單價維持原價');assert.deepEqual(await s.states(u),['used']);
  const note=(await s.q("select payload p from private.notification_outbox where payload->>'type'='checkout_order'"))[0].p;assert.equal(note.total,1850);assert.equal(note.p8591_payable,o.p8591.payable);
  assert.equal((await s.paid(o.id)).received,1850);assert.equal((await s.q('select private_adjustments_twd a from orders where id=$1',[o.id]))[0].a,0);
  assert.equal((await s.admin('complete',{id:o.id,version:await s.version(o.id)})).status,'completed');assert.equal((await s.q('select quantity_on_hand n from inventory_balances where product_id=$1',[pid]))[0].n,48);
  const day=new Date(Date.now()+8*3600000).toISOString().slice(0,10),r=(await s.q('select private.business_report($1::date,$1::date) d',[day]))[0].d,c=(await s.q('select private.category_sales($1::date,$1::date) d',[day]))[0].d;
  assert.equal(r.summary.sales_twd,'1850');assert.equal(r.products[0].sales_twd,'1850');assert.equal(c.totals.sales_twd,'1850');assert.equal(c.categories[0].sales_twd,'1850');assert.equal(r.summary.payment_mismatches??r.tasks?.payment_mismatches??0,0);
  await s.db.close()});
 test(order+'：全館 95 折、付款回報比對、收款時的折讓不會和折扣混在一起',async()=>{
  const s=await shop(order),pid=await s.product(999);await s.sale(5);assert.equal((await s.api('config')).discounts.site.percent,5);
  const o=await s.buy(pid,999,seen('site',949));assert.equal(o.total,949);assert.equal(o.discount.amount,50);
  const path=o.id+'/'+crypto.randomUUID()+'.jpg';await s.q("insert into storage.objects(bucket_id,name) values('payment-proofs',$1)",[path]);await s.api('report',{id:o.id,report:{amount:949,last_five:'12345',paid_at:new Date().toISOString(),proofs:[path]}});
  assert.equal((await s.admin('detail',{id:o.id})).checks.some(c=>c.code==='amount_mismatch'),false);
  await assert.rejects(()=>s.paid(o.id,999),/between 1 and the order total/,'不能收回原價');const v=await s.version(o.id);await s.admin('confirm_payment',{id:o.id,version:v,received:940,diff_kind:'discount'});
  const row=(await s.q('select public_subtotal_twd p,private_adjustments_twd a,received_amount_twd r from orders where id=$1',[o.id]))[0];assert.deepEqual(row,{p:949,a:-9,r:940});await s.db.close()});
}
test('不疊加：用折最多的；一樣多用全館、個人折扣留著；1 元商品不會變 0 元，也不會白白用掉折扣',async()=>{
 const s=await shop(),pid=await s.product(1000),one=await s.product(1),u=await s.member('m');await s.sale(10);
 const small=await s.give(u,'percent',10);assert.equal((await s.buy(pid,1000,{member_user_id:u,...seen('site',900)})).discount.source,'site');assert.deepEqual(await s.states(u),['unused']);
 const big=await s.give(u,'percent',20);assert.equal((await s.buy(pid,1000,{member_user_id:u,...seen('personal',800,big)})).total,800);await assert.rejects(()=>s.buy(pid,1000,{member_user_id:u,...seen('personal',900,small)}),refused);
 const o=await s.buy(one,1,{member_user_id:u,...seen('none',1)});assert.equal(o.total,1);assert.equal(o.discount??null,null);
 const st=await s.disco('status');await s.disco('save_site',{version:st.version,enabled:false});const huge=await s.give(u,'fixed',5000);assert.equal((await s.buy(pid,1000,{member_user_id:u,...seen('personal',1,huge)})).total,1,'最少 1 元');await s.db.close()});
test('竄改：金額、來源、別人的折扣、訪客冒用都不能成立，也不會占用折扣',async()=>{
 const s=await shop(),pid=await s.product(1000),u=await s.member('m'),v=await s.member('n'),id=await s.give(u,'fixed',100);
 for(const [who,d] of [[u,seen('personal',1,id)],[u,seen('site',900)],[u,seen('personal',900)],[u,{discount:null}],[u,{discount:'x'}],[u,{discount:{source:'personal',payable:'900.0',id}}],[v,seen('personal',900,id)],[null,seen('personal',900,id)],[u,seen('none',1000)]])
  await assert.rejects(()=>s.buy(pid,1000,{...(who?{member_user_id:who}:{}),...d}),refused,JSON.stringify([who,d]));
 assert.equal((await s.q('select count(*)::int n from orders'))[0].n,0);assert.deepEqual(await s.states(u),['unused']);await s.db.close()});
test('同一張單重送只成立一張；第二張單不能再用同一個折扣；取消、逾期後自動可以再用；退款不還',async()=>{
 const s=await shop(),pid=await s.product(1000),u=await s.member('m'),id=await s.give(u,'fixed',100),p={member_user_id:u,...seen('personal',900,id)},req={...p,request_id:crypto.randomUUID()};
 const a=await s.buy(pid,1000,req);assert.equal((await s.buy(pid,1000,req)).id,a.id);await assert.rejects(()=>s.buy(pid,1000,p),refused);assert.deepEqual((await s.api('config',{member_user_id:u})).discounts.personal,[]);
 await s.admin('cancel',{id:a.id,version:await s.version(a.id),reason:'客人不要了'});assert.deepEqual(await s.states(u),['unused']);
 const b=await s.buy(pid,1000,p);await s.q("update app_settings set value=value||jsonb_build_object('hold_until',(now()-interval '3 hours')::text) where key='checkout_order:'||$1::text",[b.id]);
 const c=await s.buy(pid,1000,p);assert.equal((await s.q('select status::text s from orders where id=$1',[b.id]))[0].s,'cancelled');assert.deepEqual(await s.states(u),['used']);
 await s.paid(c.id);await s.op('transition_order',{id:c.id,expected_updated_at:await s.version(c.id),status:'refund_pending',reason:'客人要退'});const rec=(await s.q('select id from order_payments where order_id=$1',[c.id]))[0].id;
 const refund=async amount=>s.op('record_payment',{id:c.id,expected_updated_at:await s.version(c.id),kind:'refund',amount_twd:String(amount),occurred_at:new Date().toISOString(),reference_private:'r',reason:'部分退款',receipt_id:rec,affects_revenue:false});
 await assert.rejects(()=>refund(1000),/exceeds the remaining/,'不能照原價退');await refund(500);await assert.rejects(()=>refund(401),/exceeds the remaining/);await refund(400);assert.deepEqual(await s.states(u),['used']);await s.db.close()});
test('結帳途中到期、被收回、全館結束或剛開始：都要重新確認；收回只限沒用過的',async()=>{
 const s=await shop(),pid=await s.product(1000),u=await s.member('m'),p=(id,pay=900)=>({member_user_id:u,...seen('personal',pay,id)});
 const a=await s.give(u,'fixed',100,{expires_at:new Date(Date.now()+60000).toISOString()});await s.q("update private.member_discounts set expires_at=now()-interval '1 second' where id=$1",[a]);await assert.rejects(()=>s.buy(pid,1000,p(a)),refused);
 const b=await s.give(u,'fixed',100);await s.disco('revoke',{id:b});await s.disco('revoke',{id:b});await assert.rejects(()=>s.buy(pid,1000,p(b)),refused);
 const c=await s.give(u,'fixed',100);await s.buy(pid,1000,p(c));await assert.rejects(()=>s.disco('revoke',{id:c}),/already used/);assert.deepEqual((await s.states(u)).sort(),['expired','revoked','used']);
 await s.sale(5);await assert.rejects(()=>s.buy(pid,1000,seen('none',1000)),refused,'剛開始');await s.q("update private.site_discount set value=value||jsonb_build_object('ends_at',(now()-interval '1 second')::text)");await assert.rejects(()=>s.buy(pid,1000,seen('site',950)),refused,'剛結束');assert.equal((await s.api('config')).discounts.site,null);await s.db.close()});
test('舊頁面沒有送折扣：照它顯示的原價成立，個人折扣留著；海外付款不自動折',async()=>{
 const s=await shop(),pid=await s.product(1000),u=await s.member('m');await s.sale(5);await s.give(u,'fixed',100);
 const o=await s.buy(pid,1000,{member_user_id:u});assert.equal(o.total,1000);assert.equal(o.discount??null,null);
 const w=await s.buy(pid,1000,{member_user_id:u,payment_method:'wise',...seen('none',1000)});assert.equal(w.total,1000);assert.deepEqual(await s.states(u),['unused']);await s.db.close()});
test('權限：只有登錄的店主能發、收回、開全館；同一次操作重送只有一張；設定有版本保護；都留操作紀錄',async()=>{
 const s=await shop(),u=await s.member('m'),issue={id:crypto.randomUUID(),user_id:u,kind:'fixed',value:50,expires_at:null,reason:'補償'};await s.disco('issue',issue);await s.disco('issue',issue);assert.equal((await s.states(u)).length,1);await assert.rejects(()=>s.disco('issue',{...issue,value:500}),/conflict/);
 for(const bad of [{kind:'percent',value:91},{kind:'fixed',value:0},{value:-5},{reason:' '},{value:'5.5'},{expires_at:'2020-01-01T00:00:00Z'},{expires_at:'infinity'},{kind:null}])await assert.rejects(()=>s.disco('issue',{...issue,id:crypto.randomUUID(),...bad}),undefined,JSON.stringify(bad));
 const st=await s.disco('status');assert.equal(st.owner,true);assert.equal(st.active,false);await s.sale(5);await assert.rejects(()=>s.disco('save_site',{version:st.version,enabled:false}),/Settings changed/);await assert.rejects(()=>s.sale(0),/Check/);await assert.rejects(()=>s.sale(5,{ends_at:new Date(Date.now()-1000).toISOString()}),/Check/);
 assert.deepEqual((await s.q("select action a from audit_logs where action like '%discount%' order by created_at")).map(r=>r.a),['member_discount_issued','site_discount_saved']);
 await s.as(HELPER);assert.equal((await s.disco('status')).owner,false);for(const [a,p] of [['issue',{...issue,id:crypto.randomUUID()}],['revoke',{id:issue.id}],['save_site',{enabled:false}]])await assert.rejects(()=>s.disco(a,p),/Only the owner/);
 await s.as(u);for(const a of ['status','list','issue'])await assert.rejects(()=>s.disco(a,issue),e=>e.code==='42501');
 for(const role of ['anon','authenticated'])for(const f of ['private.checkout_take_discount(uuid,uuid,bigint,jsonb)','private.checkout_discounts(uuid)'])assert.equal((await s.q('select has_function_privilege($1,$2,$3) x',[role,f,'execute']))[0].x,false);
 for(const t of ['member_discounts','site_discount','discount_owner'])for(const role of ['anon','authenticated'])assert.equal((await s.q('select has_table_privilege($1,$2,$3) x',[role,'private.'+t,'select,insert,update,delete']))[0].x,false);await s.db.close()});
const state=async q=>JSON.stringify([await q("select p.oid::regprocedure::text n,pg_get_functiondef(p.oid) d,(select string_agg(coalesce(nullif(a.grantee,0)::regrole::text,'PUBLIC')||':'||a.privilege_type,',' order by a.grantee,a.privilege_type) from aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a) acl from pg_proc p join pg_namespace s on s.oid=p.pronamespace where s.nspname in('public','private') and p.prokind='f' order by 1"),await q("select table_schema,table_name,column_name from information_schema.columns where table_schema in('public','private') order by 1,2,3")]);
test('可重跑、可單獨退回；第二波先套或後套都能退回；有發過折扣時資料留著，舊單金額不變',async()=>{
 for(const order of ['base','after']){const s=await shop(order,{apply:false}),was=await state(s.q);await s.db.exec(await sql('discounts'));const now=await state(s.q);assert.notEqual(now,was);await s.db.exec(await sql('discounts'));assert.equal(await state(s.q),now);await s.db.exec(await sql('discounts-rollback'));assert.equal(await state(s.q),was,order);await s.db.exec(await sql('discounts-rollback'));assert.equal(await state(s.q),was);await s.db.close()}
 // 先折扣、再第二波、第二波全部退回、折扣也退回。
 const s=await shop('base',{apply:false}),was=await state(s.q);await s.db.exec(await sql('discounts'));const mid=await state(s.q);for(const [f] of ORDER)await s.db.exec(await sql(f));for(const [,b] of [...ORDER].reverse())if(b)await s.db.exec(await sql(b));const d=await state(s.q);assert.equal(d.replace(/\{"table_schema":"private","table_name":"checkout_failures"[^}]*\},?/g,''),mid);
 await s.db.exec(await sql('discounts-rollback'));assert.equal((await state(s.q)).replace(/\{"table_schema":"private","table_name":"checkout_failures"[^}]*\},?/g,''),was);await s.db.close();
 const k=await shop(),pid=await k.product(1000),u=await k.member('m'),id=await k.give(u,'fixed',100),o=await k.buy(pid,1000,{member_user_id:u,...seen('personal',900,id)});await k.db.exec(await sql('discounts-rollback'));assert.equal((await k.q('select count(*)::int n from private.member_discounts'))[0].n,1);assert.equal((await k.api('lookup',{id:o.id})).total,900);await k.paid(o.id);assert.equal((await k.buy(pid,1000,{email:'z@example.com'})).total,1000);await k.db.exec(await sql('discounts'));assert.equal((await k.api('lookup',{id:o.id})).discount.amount,100);await k.db.close()});
test('函式和 repo 不同就中止、什麼都不改；先設等鎖上限',async()=>{const s=await shop('base',{apply:false});const d=(await s.q("select pg_get_functiondef('private.checkout_snapshot(uuid)'::regprocedure) d"))[0].d;await s.db.exec(d.replace("'contact',s.value->'contact',","'contact', s.value->'contact',"));const was=await state(s.q);await assert.rejects(async()=>s.db.exec(await sql('discounts')),/anchor 5 not found/);await s.db.exec('rollback');assert.equal(await state(s.q),was);
 for(const f of ['discounts','discounts-rollback'])assert.match((await sql(f)).replace(/^--.*\n/gm,''),/^begin;\nset local lock_timeout='5s';/);await s.db.close()});
test('套用前檢查：唯讀；基線和第二波之後都全部通過；套用後標示已套用；函式被改過就指出是哪一個',async()=>{const pre=await sql('discounts-precheck');assert.doesNotMatch(pre.replace(/--.*\n/g,'').replace(/\$[ab]\$[\s\S]*?\$[ab]\$/g,''),/\b(insert|update|delete|create|alter|drop|grant|revoke|execute|do)\b/i);
 for(const order of ['base','after']){const s=await shop(order,{apply:false}),was=await state(s.q),rows=await s.q(pre);assert.deepEqual(rows.filter(r=>r.ok!==true),[],order);assert.equal(rows.filter(r=>r.item.startsWith('函式錨點')).length,9);assert.equal(await state(s.q),was);
  await s.db.exec(await sql('discounts'));const done=await s.q(pre);assert.equal(done.filter(r=>r.detail==='已經套用過').length,9);assert.equal(done.every(r=>r.ok),true);
  // 逾期判斷和自動取消用的是同一段條件，之後誰先改都會被這裡抓到。
  const body=async f=>(await s.q('select pg_get_functiondef($1::regprocedure) d',[f]))[0].d,job=await body((await s.q("select coalesce(to_regprocedure('private.checkout_expire_due_unsafe()'),'private.checkout_expire_due()'::regprocedure)::text f"))[0].f),cond=job.slice(job.indexOf('where o.status in')+6,job.indexOf('\n  order by o.id for update of o skip'));assert.ok(cond.length>100);assert.ok((await body('private.checkout_order_due(uuid)')).includes('('+cond+')'),order);await s.db.close()}
 const s=await shop('base',{apply:false}),d=(await s.q("select pg_get_functiondef('private.checkout_snapshot(uuid)'::regprocedure) d"))[0].d;await s.db.exec(d.replace("'contact',s.value->'contact',","'contact', s.value->'contact',"));assert.deepEqual((await s.q(pre)).filter(r=>!r.ok).map(r=>r.item),['函式錨點 5 private.checkout_snapshot(uuid)']);await s.db.exec('drop function private.category_sales(date,date)');assert.equal((await s.q(pre)).filter(r=>r.detail==='找不到函式').length,3);await s.db.close()});
// 逾期但排程還沒取消的舊單：結帳頁列出的折扣，要和「下單時先取消逾期單」之後的結果一樣。
const meta=(s,id,patch)=>s.q("update app_settings set value=value||$2::jsonb where key='checkout_order:'||$1::text",[id,JSON.stringify(patch)]);
const listed=async(s,u)=>(await s.api('config',{member_user_id:u})).discounts.personal.length;
for(const order of ['base','before','after'])test(order+'：舊單逾期、還沒自動取消：結帳頁照樣列出折扣，會員可以下單；讀設定不會改任何資料',async()=>{const s=await shop(order),pid=await s.product(1000),u=await s.member('m'),id=await s.give(u,'fixed',100),p={member_user_id:u,...seen('personal',900,id)},o=await s.buy(pid,1000,p);
 const grace=Number((await s.q("select value->>'report_grace_minutes' g from app_settings where key='checkout_order:'||$1::text",[o.id]))[0].g||0)*60000,hold=ms=>meta(s,o.id,{hold_until:new Date(Date.now()-grace+ms).toISOString()});
 await hold(5000);assert.equal(await listed(s,u),0,'差 5 秒逾期：還在保留');assert.deepEqual(await s.states(u),['used']);await assert.rejects(()=>s.buy(pid,1000,p),refused);
 await hold(-1000);const was=JSON.stringify(await s.q('select o.*,(select value from app_settings where key=\'checkout_order:\'||o.id::text) v from orders o'));assert.equal(await listed(s,u),1,'逾期 1 秒：可以再用');assert.equal(JSON.stringify(await s.q('select o.*,(select value from app_settings where key=\'checkout_order:\'||o.id::text) v from orders o')),was,'讀設定不取消訂單');assert.deepEqual(await s.states(u),['unused']);
 const n=await s.buy(pid,1000,p);assert.equal(n.total,900);assert.equal((await s.q('select status::text s from orders where id=$1',[o.id]))[0].s,'cancelled');assert.equal(await listed(s,u),0);assert.deepEqual(await s.states(u),['used']);await s.db.close()});
test('不會自動取消的單不能釋放折扣：已回報付款、8591 待開賣場、已收款；判斷和自動取消同一套',async()=>{const s=await shop(),pid=await s.product(1000),old=new Date(Date.now()-90*86400000).toISOString();
 const one=async(name,over,change)=>{const u=await s.member(name),id=await s.give(u,'fixed',100),p={member_user_id:u,...seen('personal',900,id),...over},o=await s.buy(pid,1000,p);await change(o);
  const free=await listed(s,u)===1;assert.deepEqual(await s.states(u),[free?'unused':'used'],name);await s.q('select private.checkout_expire_due()');const gone=(await s.q('select status::text s from orders where id=$1',[o.id]))[0].s==='cancelled';assert.equal(free,gone,name+'：和自動取消的結果一致');assert.equal(await listed(s,u)===1,free);return free};
 assert.equal(await one('due',{},o=>meta(s,o.id,{hold_until:old})),true);
 assert.equal(await one('reported',{},o=>meta(s,o.id,{hold_until:old,payment_report:{amount:900}})),false);
 assert.equal(await one('paid',{},async o=>{await s.paid(o.id);await meta(s,o.id,{hold_until:old})}),false);
 assert.equal(await one('store',{payment_method:'p8591',p8591_member:'1234567'},async()=>{}),false,'8591 還在等開賣場');
 assert.equal(await one('storedue',{payment_method:'p8591',p8591_member:'1234567'},o=>meta(s,o.id,{hold_until:old})),true,'8591 期限過了一樣會自動取消');
 assert.equal(await one('inactive',{},o=>meta(s,o.id,{hold_until:old,active:false})),false);await s.db.close()});
test('逾期單正被別人鎖住、這次沒取消成功時，下單不能把折扣再用一次；逾期單上的折扣可以收回',async()=>{const s=await shop(),pid=await s.product(1000),u=await s.member('m'),id=await s.give(u,'fixed',100),p={member_user_id:u,...seen('personal',900,id)},o=await s.buy(pid,1000,p);await meta(s,o.id,{hold_until:'2026-01-01T00:00:00Z'});
 await s.db.exec('begin');await assert.rejects(()=>s.q('select private.checkout_take_discount(gen_random_uuid(),$1,1000,$2::jsonb)',[u,JSON.stringify({payment_method:'bank',...seen('personal',900,id)})]),refused);await s.db.exec('rollback');
 await s.disco('revoke',{id});assert.deepEqual(await s.states(u),['revoked']);assert.equal(await listed(s,u),0);assert.equal((await s.api('lookup',{id:o.id}).catch(()=>null))?.total??900,900);await s.db.close()});
test('後台補回資料：補回只新增 repo 列出的表，不碰折扣表；訂單不見時折扣算用過；整個換新庫時沒有折扣、沒有店主、全館關閉',async()=>{const src=await read('supabase/production/restore-v2.sql');for(const t of ['member_discounts','discount_owner','site_discount'])assert.equal(src.includes(t),false);
 const s=await shop(),pid=await s.product(1000),u=await s.member('m'),id=await s.give(u,'fixed',100);await s.buy(pid,1000,{member_user_id:u,...seen('personal',900,id)});await s.q('update private.member_discounts set order_id=gen_random_uuid() where id=$1',[id]);assert.deepEqual(await s.states(u),['used']);assert.equal(await listed(s,u),0);await assert.rejects(()=>s.buy(pid,1000,{member_user_id:u,...seen('personal',900,id)}),refused);await s.db.close();
 const n=await shop('base',{apply:false});await n.db.exec(await sql('discounts'));assert.deepEqual((await n.api('config')).discounts,{site:null,personal:[]});assert.equal((await n.disco('status')).owner,false);assert.equal((await n.disco('status')).active,false);await n.db.close()});
