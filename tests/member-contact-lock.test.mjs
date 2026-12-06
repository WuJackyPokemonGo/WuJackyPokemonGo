import test from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';import {PGlite} from '@electric-sql/pglite';
const read=f=>readFile(new URL('../'+f,import.meta.url),'utf8');
const ADD="\n  -- 伺服器端鎖定（member-contact-lock.sql，Jacky 12/06）：會員下單的聯絡資料一律用會員帳號，不採用網頁送來的。\n  if p_action='create' then p_payload:=p_payload||jsonb_build_object('line_id',coalesce(account.line_id,''),'line_name',account.line_name,'email',account.email,'fb_name',coalesce(account.fb_name,''));end if;";
async function build(selfCheckout){
 const fx=await read('tests/checkout-fixture.sql'),a=fx.indexOf('-- BEGIN SUPABASE STAND-INS'),b=fx.indexOf('\n',fx.indexOf('-- END SUPABASE STAND-INS'))+1;
 const db=new PGlite();await db.exec(fx.slice(a,b));await db.exec(await read('supabase/review/staging-base.sql'));await db.exec(selfCheckout);return db}
const def=async db=>(await db.query(`select pg_get_functiondef('private.self_checkout(text,jsonb,text)'::regprocedure) d`)).rows[0].d;
test('伺服器端鎖定：修補檔套在舊版後與 canonical 相同，重跑不改',async()=>{
 const now=await read('supabase/review/self-checkout.sql'),patch=await read('supabase/review/member-contact-lock.sql');
 assert.equal(now.split(ADD).length,2);const old=now.replace(ADD,'');
 const oldDb=await build(old);await oldDb.exec(patch);const newDb=await build(now);const want=await def(newDb);
 assert.equal(await def(oldDb),want);await newDb.exec(patch);assert.equal(await def(newDb),want);
});
test('伺服器端鎖定：會員下單時，網頁送來的聯絡資料被會員帳號資料取代，備註保留',async()=>{
 const fx=await read('tests/checkout-fixture.sql');const db=new PGlite();await db.exec(fx);await db.exec(await read('supabase/review/self-checkout.sql'));
 const q=async(s,a=[])=>(await db.query(s,a)).rows;const ADMIN='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
 const admin=async(action,payload={})=>{await db.exec(`select set_config('request.jwt.claim.sub','${ADMIN}',false)`);return (await q('select private.admin_checkout($1,$2::jsonb) data',[action,JSON.stringify(payload)]))[0].data};
 const pid='44444444-4444-4444-8444-444444444444';await q("insert into products(id,sku,name_zh) values($1,'M','會員測試商品')",[pid]);await q('insert into inventory_balances values($1,50,now())',[pid]);await q('insert into inventory_valuations values($1,10)',[pid]);
 const s=await admin('settings');
 await admin('save_settings',{version:s.version,config:{...s.config,enabled:true,turnstile_site_key:'test_public_key_12345',payment_methods:{...s.config.payment_methods,bank:{bank_name:'測試銀行',bank_code:'004',bank_account:'0000012345',account_name:'測試'}}}});
 const A=(await q("insert into auth.users(email,raw_user_meta_data) values('a@example.com',$1) returning id",[JSON.stringify({wj_member:'true',line_name:'會員A',fb_name:'FB A'})]))[0].id;
 const fake={request_id:crypto.randomUUID(),line_id:'fake-id',line_name:'亂填的名字',email:'nobody@example.com',fb_name:'fake fb',note:'週末交貨',payment_method:'bank',accepted_terms:true,terms_version:s.config.terms_version||'2026-12-01',items:[{id:pid,qty:1,expected_price:80}],member_user_id:A};
 await q("update products set public_price_twd=80 where id=$1",[pid]).catch(()=>{});
 const o=(await q('select private.self_checkout($1,$2::jsonb,$3) data',['create',JSON.stringify(fake),'1'.repeat(64)]))[0].data;
 const row=(await q('select customer_alias,customer_contact_private,customer_note from orders where id=$1',[o.id]))[0];
 assert.equal(row.customer_alias,'會員A');
 assert.equal(row.customer_contact_private,'LINE ID: （未填）｜LINE 名稱: 會員A｜Email: a@example.com｜FB: FB A');
 assert.equal(row.customer_note,'週末交貨');
 const contact=(await q("select value->'contact' c from app_settings where key=$1",['checkout_order:'+o.id]))[0].c;
 assert.deepEqual(contact,{line_id:null,line_name:'會員A',email:'a@example.com',fb_name:'FB A'});
 assert.doesNotMatch(JSON.stringify(row)+JSON.stringify(contact),/亂填|nobody|fake/);
});
