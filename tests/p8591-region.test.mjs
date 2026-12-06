import test from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';import {PGlite} from '@electric-sql/pglite';
const read=f=>readFile(new URL('../'+f,import.meta.url),'utf8');
async function build(selfCheckout){
 const fx=await read('tests/checkout-fixture.sql'),a=fx.indexOf('-- BEGIN SUPABASE STAND-INS'),b=fx.indexOf('\n',fx.indexOf('-- END SUPABASE STAND-INS'))+1;
 const db=new PGlite();await db.exec(fx.slice(a,b));await db.exec(await read('supabase/review/staging-base.sql'));await db.exec(selfCheckout);return db}
const defs=async db=>(await db.query(`select pg_get_functiondef('private.self_checkout(text,jsonb,text)'::regprocedure)||pg_get_functiondef('private.checkout_notify(text,uuid)'::regprocedure) d`)).rows[0].d;
test('8591 區別：修補檔套在舊版後與 canonical 相同，重跑不改',async()=>{
 const now=await read('supabase/review/self-checkout.sql'),patch=await read('supabase/review/p8591-region.sql');
 const ADD1="\n  if p_payload->>'payment_method'='p8591' and coalesce(nullif(p_payload->>'p8591_region',''),'tw') not in('tw','hk') then raise sqlstate 'PT423' using message='8591 region must be tw or hk';end if;";
 const ADD2="'region',coalesce(nullif(p_payload->>'p8591_region',''),'tw'),",ADD3="'p8591_region',coalesce(m#>>'{p8591,region}','tw'),";
 for(const x of [ADD1,ADD2,ADD3])assert.equal(now.split(x).length,2,x);
 const old=now.replace(ADD1,'').replace(ADD2,'').replace(ADD3,'');
 const oldDb=await build(old);await oldDb.exec(patch);const newDb=await build(now);const want=await defs(newDb);
 assert.equal(await defs(oldDb),want);await newDb.exec(patch);assert.equal(await defs(newDb),want);
});
