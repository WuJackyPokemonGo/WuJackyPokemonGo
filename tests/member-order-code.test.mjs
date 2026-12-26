// 會員中心用訂單編號找會員、動態列出單號：訂單由正式的自助下單函式建立，不手填單號。本機 PGlite 假資料。
import test from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';import {PGlite} from '@electric-sql/pglite';
import {isOrderCodeQuery} from '../member-roster.mjs';
const read=f=>readFile(new URL('../'+f,import.meta.url),'utf8'),OWNER='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
test('自助下單建立的訂單：搜尋單號找得到會員，動態和內部帳號清單都有單號',async()=>{
 const fx=await read('tests/checkout-fixture.sql'),a=fx.indexOf('-- BEGIN SUPABASE STAND-INS'),b=fx.indexOf('\n',fx.indexOf('-- END SUPABASE STAND-INS'))+1,db=new PGlite();
 await db.exec(fx.slice(a,b));await db.exec('alter table auth.users add column last_sign_in_at timestamptz');await db.exec(await read('supabase/review/staging-base.sql'));await db.exec('alter table public.audit_logs add column if not exists created_at timestamptz not null default now()');
 for(const f of ['self-checkout','member-numbers','member-contacts','member-overview'])await db.exec(await read(`supabase/review/${f}.sql`));
 const q=async(s,p=[])=>(await db.query(s,p)).rows,as=u=>q("select set_config('request.jwt.claim.sub',$1,false)",[u]),call=async(fn,action,p={})=>(await q(`select private.${fn}($1,$2::jsonb) r`,[action,JSON.stringify(p)]))[0].r;
 await q("insert into auth.users(id,email) values($1,'owner@test.invalid')",[OWNER]);await q('insert into admin_profiles values($1) on conflict do nothing',[OWNER]);await q('insert into private.store_owner(user_id) values($1)',[OWNER]);
 const member=(await q("insert into auth.users(email,raw_user_meta_data) values('m@test.invalid',jsonb_build_object('wj_member','true','line_name','假會員')) returning id"))[0].id,pid=crypto.randomUUID();
 await q("insert into products(id,sku,name_zh,public_price_twd) values($1,'T','測試',80)",[pid]);await q('insert into inventory_balances(product_id,quantity_on_hand) values($1,9)',[pid]);
 await as(OWNER);const s=await call('admin_checkout','settings');await call('admin_checkout','save_settings',{version:s.version,config:{...s.config,enabled:true,turnstile_site_key:'test_public_key_12345',payment_methods:{...s.config.payment_methods,bank:{bank_name:'測試',bank_code:'004',bank_account:'0000012345',account_name:'測試'}}}});
 await as(member);const id=crypto.randomUUID(),order=(await q('select private.self_checkout($1,$2::jsonb,$3) r',['create',JSON.stringify({request_id:id,member_user_id:member,line_id:'l',line_name:'買家',email:'m@test.invalid',fb_name:'',note:'',payment_method:'bank',accepted_terms:true,terms_version:s.config.terms_version,items:[{id:pid,qty:1,expected_price:80}]}),'a'.repeat(64)]))[0].r;
 assert.ok(isOrderCodeQuery(order.code),order.code);assert.equal((await q("select value->>'code' c from app_settings where key='checkout_order:'||$1::text",[id]))[0].c,null,'正式資料沒有這個欄位');
 await as(OWNER);
 assert.equal(await call('owner_roster','find_order',{code:` ${order.code.toLowerCase()} `}),member);assert.equal(await call('owner_roster','find_order',{code:'WJ-0000-ZZZZ'}),null);assert.equal(await call('owner_roster','find_order',{}),null);
 const created=(await call('owner_overview','activity',{types:['order_created']})).rows;assert.deepEqual(created.map(r=>[r.user_id,r.ref]),[[member,order.code]]);
 await q("update orders set status='completed',completed_at=now() where id=$1",[id]);assert.deepEqual((await call('owner_overview','activity',{types:['completed']})).rows.map(r=>r.ref),[order.code]);
 await q("select private.mark_test_account($1,'m@test.invalid','測試',null)",[member]);assert.deepEqual((await call('owner_members','internal')).paid_orders.map(o=>o.code),[order.code]);
});
