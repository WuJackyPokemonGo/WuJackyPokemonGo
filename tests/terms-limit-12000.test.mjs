// 條款上限：中文 4000 → 6000、英文 8000 → 12000（Jacky 2026-12-15 授權準備草稿）：12/15 修訂後英文約 9,000 字元。
import test from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';import {PGlite} from '@electric-sql/pglite';
const read=f=>readFile(new URL('../'+f,import.meta.url),'utf8');
const fixture=await read('tests/checkout-fixture.sql'),sql=await read('supabase/review/self-checkout.sql'),patch=await read('supabase/review/terms-limit-12000.sql');
const NZ="length(coalesce(cfg->>'terms_zh','')) not between 1 and 6000",NE="length(coalesce(cfg->>'terms_en','')) not between 1 and 12000";
const OZ="length(coalesce(cfg->>'terms_zh','')) not between 1 and 4000",OE="length(coalesce(cfg->>'terms_en','')) not between 1 and 8000";
const def=async db=>(await db.query("select pg_get_functiondef('private.admin_checkout(text,jsonb)'::regprocedure) d")).rows[0].d;
test('terms-limit-12000: patch on the 8000 admin_checkout equals canonical, and re-running changes nothing',async()=>{
 assert.equal(sql.split(NZ).length,2);assert.equal(sql.split(NE).length,2);
 const oldDb=new PGlite();await oldDb.exec(fixture);await oldDb.exec(sql.replace(NZ,OZ).replace(NE,OE));const before=await def(oldDb);assert.ok(before.includes(OZ)&&before.includes(OE));
 await oldDb.exec(patch);const newDb=new PGlite();await newDb.exec(fixture);await newDb.exec(sql);
 assert.equal(await def(oldDb),await def(newDb));await oldDb.exec(patch);assert.equal(await def(oldDb),await def(newDb));
});
test('terms-limit-12000: stops without changes when the expected sentence is missing',async()=>{
 const db=new PGlite();await db.exec(fixture);await db.exec(sql.replace(NZ+' or '+NE,OZ+' or '+"length(coalesce(cfg->>'terms_en','')) not between 1 and 9000"));
 const before=await def(db);await assert.rejects(db.exec(patch),/anchor not found/);assert.equal(await def(db),before);
});
test('terms-limit-12000: Chinese up to 6000 and English up to 12000 save; longer is refused',async()=>{
 const db=new PGlite();await db.exec(fixture);await db.exec(sql);
 await db.exec("select set_config('request.jwt.claim.sub','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',false)");
 const admin=async(action,payload={})=>(await db.query('select private.admin_checkout($1,$2::jsonb) data',[action,JSON.stringify(payload)])).rows[0].data;
 let s=await admin('settings');
 const en=Array.from({length:16},(_,i)=>`${i+1}. `+'x'.repeat(740)).join('\n'),zh=Array.from({length:16},(_,i)=>`${i+1}. `+'字'.repeat(370)).join('\n');
 assert.ok(en.length>8000&&en.length<=12000&&zh.length>4000&&zh.length<=6000);
 s=await admin('save_settings',{version:s.version,config:{...s.config,terms_version:'2026-12-15',terms_zh:zh,terms_en:en}});
 assert.equal(s.config.terms_en,en);assert.equal(s.config.terms_zh,zh);
 await assert.rejects(admin('save_settings',{version:s.version,config:{...s.config,terms_en:'x'.repeat(12001)}}));
 await assert.rejects(admin('save_settings',{version:s.version,config:{...s.config,terms_zh:'字'.repeat(6001)}}));
});
test('admin settings fields allow 6000 Chinese and 12000 English characters',async()=>{
 const ui=await read('checkout-admin-ui.mjs');
 assert.match(ui,/area\('英文條款（一行一點）','terms_en',c\.terms_en,12000\)/);assert.match(ui,/area\('中文條款（一行一點）','terms_zh',c\.terms_zh,6000\)/);
});
