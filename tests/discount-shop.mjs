// 折扣相關資料庫測試共用的假商店：本機 PGlite，套用結帳、收款、報表和折扣 SQL。不連任何資料庫。
import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';import {PGlite} from '@electric-sql/pglite';
import {ORDER} from './review-sql-order.mjs';
export const read=f=>readFile(new URL('../'+f,import.meta.url),'utf8'),R='supabase/review/',sql=f=>read(R+f+'.sql');
export const OWNER='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',HELPER='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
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
 const give=async(user,kind,value,over={})=>{const id=crypto.randomUUID(),seen=(await q('select id from private.member_discounts where user_id=$1',[user])).map(d=>d.id);await disco('issue',{id,user_id:user,kind,value,expires_at:null,reason:'老客人',seen,...over});return id};
 const sale=async(percent,over={})=>{const st=await disco('status');return disco('save_site',{version:st.version,enabled:true,percent,starts_at:new Date(Date.now()-60000).toISOString(),ends_at:new Date(Date.now()+3600000).toISOString(),text:'週年慶',...over})};
 const states=async u=>(await disco('list',{user_id:u})).map(d=>d.state);
 const version=async id=>(await q("select to_jsonb(updated_at)#>>'{}' v from orders where id=$1",[id]))[0].v;
 const paid=async(id,received)=>admin('confirm_payment',{id,version:await version(id),...(received?{received}:{})});
 return {db,q,as,admin,disco,api,op,product,member,buy,give,sale,states,version,paid}}
