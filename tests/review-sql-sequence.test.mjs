// 整合分支的草稿 SQL 依序全部套用，再逆序全部退回。每退一步，都要和套用那一步之前完全相同。本機 PGlite 假資料，不連任何資料庫。
import test from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';import {PGlite} from '@electric-sql/pglite';
const read=f=>readFile(new URL('../'+f,import.meta.url),'utf8'),R='supabase/review/';
// [檔案, 回復檔]。payment-grace 沒有回復檔：self-checkout.sql 已含寬限，重跑不改任何東西。
export const ORDER=[['checkout-notify-isolation','checkout-notify-isolation-rollback'],['checkout-safety-f1-f3-f4-f5','checkout-safety-f1-f3-f4-f5-rollback'],['checkout-report-version','checkout-report-version-rollback'],['payment-grace',null],['order-wait-reminders','order-wait-reminders-rollback'],['order-rules-and-timing','order-rules-and-timing-rollback'],['member-numbers','member-numbers-rollback'],['member-contacts','member-contacts-rollback'],['member-overview','member-overview-rollback'],['admin-checkout-paging','admin-checkout-paging-rollback']];
const OWNER='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
async function setup(){
 const fx=await read('tests/checkout-fixture.sql'),a=fx.indexOf('-- BEGIN SUPABASE STAND-INS'),b=fx.indexOf('\n',fx.indexOf('-- END SUPABASE STAND-INS'))+1;
 const db=new PGlite();await db.exec(fx.slice(a,b));await db.exec('alter table auth.users add column last_sign_in_at timestamptz');await db.exec(await read(R+'staging-base.sql'));
 await db.exec('alter table public.audit_logs add column if not exists created_at timestamptz not null default now();alter table public.orders add column if not exists received_at timestamptz');await db.exec(await read(R+'self-checkout.sql'));
 const q=async(s,p=[])=>(await db.query(s,p)).rows;
 await q("insert into auth.users(id,email) values($1,'owner@test.invalid')",[OWNER]);await db.exec(`select set_config('request.jwt.claim.sub','${OWNER}',false)`);return {db,q};
}
const state=async q=>({
 functions:await q("select p.oid::regprocedure::text n,pg_get_functiondef(p.oid) d,pg_get_userbyid(p.proowner) o,(select string_agg(coalesce(nullif(a.grantee,0)::regrole::text,'PUBLIC')||':'||a.privilege_type,',' order by a.grantee,a.privilege_type) from aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a) acl from pg_proc p join pg_namespace s on s.oid=p.pronamespace where s.nspname in('public','private') and p.prokind='f' order by 1"),
 triggers:await q("select tgrelid::regclass::text t,pg_get_triggerdef(oid) d from pg_trigger where not tgisinternal order by 1,2"),
 tables:await q("select table_schema s,table_name t,column_name c,data_type y from information_schema.columns where table_schema in('public','private') order by 1,2,3"),
 indexes:await q("select schemaname||'.'||indexname n from pg_indexes where schemaname in('public','private') order by 1"),
 policies:await q('select schemaname,tablename,policyname from pg_policies order by 1,2,3')});
const diffNames=(a,b)=>Object.keys(a).flatMap(k=>{const x=new Set(a[k].map(r=>JSON.stringify(r))),y=new Set(b[k].map(r=>JSON.stringify(r)));return [...a[k].filter(r=>!y.has(JSON.stringify(r))),...b[k].filter(r=>!x.has(JSON.stringify(r)))].map(r=>k+':'+(r.n??r.t??r.policyname))});
// 唯一例外：通知隔離的錯誤紀錄表，回復檔寫明保留（只是紀錄，不影響功能）。
const same=(a,b,msg)=>{const d=diffNames(a,b).filter(n=>!/^(tables:checkout_failures|indexes:private\.checkout_failures_pkey)$/.test(n));assert.deepEqual([...new Set(d)],[],msg)};
test('十支依序套用、再逆序退回：每一步都回到套用前的樣子，訂單和設定不受影響',async()=>{
 const {db,q}=await setup(),before=[],iso=async()=>(await q("select count(*)::int n from private.checkout_isolation_status() where state='ok'"))[0].n;
 const pid=(await q("insert into products(sku,name_zh) values('T','測試') returning id"))[0].id;await q("insert into orders(status,public_subtotal_twd,public_code) values('pending_review',80,'WJ-1226-AB2C')");
 const data=async()=>[await q('select id,status::text,public_subtotal_twd,public_code from orders'),await q('select key,value from app_settings order by 1'),await q('select id from products')],data0=await data();assert.ok(pid);
 for(const [f] of ORDER){before.push(await state(q));await db.exec(await read(R+f+'.sql'));if(f!=='checkout-notify-isolation')await q('select private.checkout_isolation_assert()')}
 assert.ok(await iso()>=5,'通知隔離仍完整');
 for(const role of ['anon','authenticated'])for(const fn of ['private.checkout_wait_reminders(timestamptz)','private.checkout_expire_due()'])assert.equal((await q('select has_function_privilege($1,$2,$3) x',[role,fn,'execute']))[0].x,false,role+' '+fn);
 for(const f of ['admin_checkout_timing(text,jsonb)','owner_members(text,jsonb)','owner_roster(text,jsonb)','owner_overview(text,jsonb)'])assert.equal((await q('select to_regprocedure($1) is not null x',['public.'+f]))[0].x,true,f);
 const all=await state(q);for(const [f,back] of ORDER.slice(0,1).concat(ORDER.slice(2)))if(back!==undefined&&f!=='checkout-safety-f1-f3-f4-f5'){await db.exec(await read(R+f+'.sql'));same(all,await state(q),f+' 重跑')}
 for(let i=ORDER.length-1;i>=0;i--){const back=ORDER[i][1];if(back){await db.exec(await read(R+back+'.sql'));same(before[i],await state(q),back);await db.exec(await read(R+back+'.sql'));same(before[i],await state(q),back+' 重跑')}else same(before[i],await state(q),ORDER[i][0])}
 assert.deepEqual(await data(),data0);
});
test('全部套用後，下單、回報、等候提醒、付款時間、訂單編號找會員都能用',async()=>{
 const {db,q}=await setup();for(const [f] of ORDER)await db.exec(await read(R+f+'.sql'));await q('insert into private.store_owner(user_id) values($1)',[OWNER]);
 const pid=(await q("insert into products(sku,name_zh) values('T','測試') returning id"))[0].id;await q('insert into inventory_balances(product_id,quantity_on_hand) values($1,9) on conflict(product_id) do update set quantity_on_hand=9',[pid]);
 const admin=async(a,p={})=>(await q('select private.admin_checkout($1,$2::jsonb) d',[a,JSON.stringify(p)]))[0].d,api=async(a,p={})=>(await q('select private.self_checkout($1,$2::jsonb,$3) d',[a,JSON.stringify(p),'a'.repeat(64)]))[0].d;
 const s=await admin('settings');await admin('save_settings',{version:s.version,config:{...s.config,enabled:true,allow_guest_checkout:true,discord_notify:true,turnstile_site_key:'test_public_key_12345',payment_methods:{...s.config.payment_methods,bank:{bank_name:'測試',bank_code:'004',bank_account:'0000012345',account_name:'測試'}}}});
 assert.equal((await api('config')).max_unpaid_per_buyer,1,'公開設定帶上限');
 const id=crypto.randomUUID();await api('create',{request_id:id,line_id:'l',line_name:'買家',email:'t@example.com',fb_name:'',note:'',payment_method:'bank',accepted_terms:true,terms_version:s.config.terms_version,items:[{id:pid,qty:1,expected_price:80}]});
 const path=id+'/'+crypto.randomUUID()+'.jpg';await q("insert into storage.objects(bucket_id,name) values('payment-proofs',$1)",[path]);await api('report',{id,report:{amount:80,last_five:'12345',paid_at:new Date().toISOString(),proofs:[path]}});
 assert.equal((await q("select public.admin_checkout_timing('get',$1::jsonb) d",[JSON.stringify({id})]))[0].d.timing.report,'in_time');
 await q("update app_settings set value=value||jsonb_build_object('reported_at',(now()-interval '30 hours')::text) where key='checkout_order:'||$1::text",[id]);
 const at=(await q("select ((now() at time zone 'Asia/Taipei')::date+1+time '11:00') at time zone 'Asia/Taipei' t"))[0].t;await q('select private.checkout_wait_reminders($1)',[at]);await q('select private.checkout_wait_reminders($1)',[at]);
 assert.equal((await q("select count(*)::int n from private.notification_outbox where payload->>'type'='checkout_report_waiting'"))[0].n,1);
 const user=(await q("insert into auth.users(email,raw_user_meta_data) values('m@test.invalid',jsonb_build_object('wj_member','true','line_name','會員')) returning id"))[0].id,code=(await q('select public_code c from orders where id=$1',[id]))[0].c;await q("update app_settings set value=value||jsonb_build_object('user_id',$2::text) where key='checkout_order:'||$1::text",[id,user]);
 assert.equal((await q("select public.owner_roster('find_order',$1::jsonb) d",[JSON.stringify({code:' '+code.toLowerCase()+' '})]))[0].d,user);
});
test('回報後版本時間會更新：舊畫面不能取消或確認收款，重看後兩個都可以',async()=>{
 const {db,q}=await setup();await db.exec(await read(R+'staging-admin-orders.sql'));const fin=await read('supabase/production/finance.sql'),at=fin.indexOf('create or replace function private.sync_order_money');await db.exec(fin.slice(at,fin.indexOf('$$;',at)+3));for(const [f] of ORDER)await db.exec(await read(R+f+'.sql'));
 const pid=(await q("insert into products(sku,name_zh) values('T','測試') returning id"))[0].id;await q('insert into inventory_balances(product_id,quantity_on_hand) values($1,9) on conflict(product_id) do update set quantity_on_hand=9',[pid]);
 const admin=async(a,p={})=>(await q('select private.admin_checkout($1,$2::jsonb) d',[a,JSON.stringify(p)]))[0].d,api=async(a,p={})=>(await q('select private.self_checkout($1,$2::jsonb,$3) d',[a,JSON.stringify(p),'a'.repeat(64)]))[0].d;
 const s=await admin('settings');await admin('save_settings',{version:s.version,config:{...s.config,enabled:true,allow_guest_checkout:true,turnstile_site_key:'test_public_key_12345',payment_methods:{...s.config.payment_methods,bank:{bank_name:'測試',bank_code:'004',bank_account:'0000012345',account_name:'測試'}}}});
 for(const [n,action,more,end] of [[1,'cancel',{reason:'客人不要了'},'cancelled'],[2,'confirm_payment',{},'arrived_for_check']]){
  const id=crypto.randomUUID(),version=async()=>(await q("select to_jsonb(updated_at)#>>'{}' v from orders where id=$1",[id]))[0].v;await api('create',{request_id:id,line_id:'l',line_name:'買家',email:`t${n}@example.com`,fb_name:'',note:'',payment_method:'bank',accepted_terms:true,terms_version:s.config.terms_version,items:[{id:pid,qty:1,expected_price:80}]});
  const seen=await version(),path=id+'/'+crypto.randomUUID()+'.jpg';await q("insert into storage.objects(bucket_id,name) values('payment-proofs',$1)",[path]);await api('report',{id,report:{amount:80,last_five:'12345',paid_at:new Date().toISOString(),proofs:[path]}});
  await assert.rejects(()=>admin(action,{id,version:seen,...more}),/Order changed/);assert.equal((await admin(action,{id,version:await version(),...more})).status,end)}
});
test('第二波每一支 SQL 和退回檔：動任何東西之前先設等鎖上限，逾時整份退回',async()=>{
 for(const f of ['checkout-notify-isolation','checkout-safety-f1-f3-f4-f5','checkout-report-version','order-wait-reminders','order-rules-and-timing','member-numbers','member-contacts','member-overview','admin-checkout-paging'].flatMap(f=>[f,f+'-rollback'])){const lines=(await read(R+f+'.sql')).split('\n').filter(l=>l.trim()&&!l.startsWith('--'));assert.equal(lines[0],'begin;',f);assert.equal(lines[1],"set local lock_timeout='5s';",f)}
});
