import test from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';import {PGlite} from '@electric-sql/pglite';
const read=f=>readFile(new URL('../'+f,import.meta.url),'utf8');
// 正式站套用的 line-id-optional.sql 套在「舊版」self-checkout 上，結果要跟新版 canonical 一模一樣；套在新版上則什麼都不改。
const OLD=[[" line_id text check(length(btrim(line_id)) between 1 and 100),"," line_id text not null check(length(btrim(line_id)) between 1 and 100),"],
 ["if length(btrim(coalesce(m->>'line_id','')))>100 or ","if length(btrim(coalesce(m->>'line_id',''))) not between 1 and 100 or "],
 ["values(new.id,nullif(btrim(coalesce(m->>'line_id','')),''),","values(new.id,btrim(m->>'line_id'),"],
 ["'LINE name and email are required'","'LINE ID, LINE name and email are required'"],
 ["if length(btrim(coalesce(p_payload->>'line_id','')))>100","if length(btrim(coalesce(p_payload->>'line_id',''))) not between 1 and 100"],
 ["'LINE ID: '||coalesce(nullif(btrim(p_payload->>'line_id'),''),'（未填）')||","'LINE ID: '||btrim(p_payload->>'line_id')||"],
 ["jsonb_build_object('line_id',nullif(btrim(coalesce(p_payload->>'line_id','')),''),","jsonb_build_object('line_id',btrim(p_payload->>'line_id'),"]];
async function build(selfCheckout){
 const fx=await read('tests/checkout-fixture.sql'),a=fx.indexOf('-- BEGIN SUPABASE STAND-INS'),b=fx.indexOf('\n',fx.indexOf('-- END SUPABASE STAND-INS'))+1;
 const db=new PGlite();await db.exec(fx.slice(a,b));await db.exec(await read('supabase/review/staging-base.sql'));await db.exec(selfCheckout);return db}
const defs=async db=>(await db.query(`select pg_get_functiondef('private.create_customer_account()'::regprocedure) a,pg_get_functiondef('private.self_checkout(text,jsonb,text)'::regprocedure) b,
 (select attnotnull from pg_attribute where attrelid='public.customer_accounts'::regclass and attname='line_id') nn`)).rows[0];
test('LINE ID 改選填：正式站修補檔套在舊版後與 canonical 相同，重跑不改任何東西',async()=>{
 const now=await read('supabase/review/self-checkout.sql'),patch=await read('supabase/review/line-id-optional.sql');let old=now;
 for(const [n,o] of OLD){assert.equal(old.split(n).length,2,n);old=old.replace(n,o)}
 const oldDb=await build(old);assert.equal((await defs(oldDb)).nn,true);await oldDb.exec(patch);
 const newDb=await build(now);const want=await defs(newDb);
 assert.deepEqual(await defs(oldDb),want);assert.equal(want.nn,false);
 await newDb.exec(patch);assert.deepEqual(await defs(newDb),want,'second run changes nothing');
});
