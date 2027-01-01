// 英文條款上限 8000 → 12000：加上第 18、19 條後英文會超過 8000。中文仍 4000。
import test from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';import {PGlite} from '@electric-sql/pglite';
const read=f=>readFile(new URL('../'+f,import.meta.url),'utf8');
const fixture=await read('tests/checkout-fixture.sql'),sql=await read('supabase/review/self-checkout.sql'),patch=await read('supabase/review/terms-en-limit-12000.sql');
const N="length(coalesce(cfg->>'terms_en','')) not between 1 and 12000",O="length(coalesce(cfg->>'terms_en','')) not between 1 and 8000";
const def=async db=>(await db.query("select pg_get_functiondef('private.admin_checkout(text,jsonb)'::regprocedure) d")).rows[0].d;
test('terms-en-limit-12000: patch on the 8000 admin_checkout equals canonical, and re-running changes nothing',async()=>{
 assert.equal(sql.split(N).length,2);
 const oldDb=new PGlite();await oldDb.exec(fixture);await oldDb.exec(sql.replace(N,O));assert.ok((await def(oldDb)).includes(O));
 await oldDb.exec(patch);const newDb=new PGlite();await newDb.exec(fixture);await newDb.exec(sql);
 assert.equal(await def(oldDb),await def(newDb));await oldDb.exec(patch);assert.equal(await def(oldDb),await def(newDb));
});
test('terms-en-limit-12000: stops without changes when the expected sentence is missing',async()=>{
 const db=new PGlite();await db.exec(fixture);await db.exec(sql.replace(N,"length(coalesce(cfg->>'terms_en','')) not between 1 and 9000"));
 const before=await def(db);await assert.rejects(db.exec(patch),/anchor not found/);assert.equal(await def(db),before);
});
