// 英文條款上限 4000 → 8000（Jacky 2026-12-12）：16 條新條款英文約 6,300 字元。中文仍 4000。
// 2027-01-01：第 18、19 條會讓英文超過 8000，canonical 再放到 12000（terms-en-limit-12000.sql）。
import test from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';import {PGlite} from '@electric-sql/pglite';
const read=f=>readFile(new URL('../'+f,import.meta.url),'utf8');
const fixture=await read('tests/checkout-fixture.sql'),sql=await read('supabase/review/self-checkout.sql'),patch=await read('supabase/review/terms-en-limit.sql'),patch12=await read('supabase/review/terms-en-limit-12000.sql');
const N="length(coalesce(cfg->>'terms_en','')) not between 1 and 8000",O="length(coalesce(cfg->>'terms_en','')) not between 1 and 4000",T="length(coalesce(cfg->>'terms_en','')) not between 1 and 12000";
const def=async db=>(await db.query("select pg_get_functiondef('private.admin_checkout(text,jsonb)'::regprocedure) d")).rows[0].d;
test('terms-en-limit: patch on the old admin_checkout equals canonical, and re-running changes nothing',async()=>{
 assert.equal(sql.split(T).length,2);
 const oldDb=new PGlite();await oldDb.exec(fixture);await oldDb.exec(sql.replace(T,O));assert.ok((await def(oldDb)).includes(O));
 await oldDb.exec(patch);await oldDb.exec(patch12);const newDb=new PGlite();await newDb.exec(fixture);await newDb.exec(sql);
 assert.equal(await def(oldDb),await def(newDb));await oldDb.exec(patch);await oldDb.exec(patch12);assert.equal(await def(oldDb),await def(newDb));
});
test('terms-en-limit: English terms up to 12000 characters save; longer English or Chinese over 4000 are refused',async()=>{
 const db=new PGlite();await db.exec(fixture);await db.exec(sql);
 await db.exec("select set_config('request.jwt.claim.sub','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',false)");
 const admin=async(action,payload={})=>(await db.query('select private.admin_checkout($1,$2::jsonb) data',[action,JSON.stringify(payload)])).rows[0].data;
 let s=await admin('settings');
 const en=Array.from({length:16},(_,i)=>`${i+1}. `+'x'.repeat(740)).join('\n');assert.ok(en.length>8000&&en.length<=12000);
 s=await admin('save_settings',{version:s.version,config:{...s.config,terms_version:'2026-12-12',terms_en:en}});
 assert.equal(s.config.terms_en,en);
 await assert.rejects(admin('save_settings',{version:s.version,config:{...s.config,terms_en:'x'.repeat(12001)}}));
 await assert.rejects(admin('save_settings',{version:s.version,config:{...s.config,terms_zh:'字'.repeat(4001)}}));
});
test('admin settings field allows 12000 characters of English terms',async()=>{
 const ui=await read('checkout-admin-ui.mjs');
 assert.match(ui,/area\('英文條款（一行一點）','terms_en',c\.terms_en,12000\)/);assert.match(ui,/area\('中文條款（一行一點）','terms_zh',c\.terms_zh,4000\)/);
});
