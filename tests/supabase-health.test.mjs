import test from 'node:test';
import assert from 'node:assert/strict';
import {classify,probe} from '../scripts/supabase-health.mjs';
const reply=(status,body='')=>async()=>new Response(body,{status});
test('a 2xx catalog answer is healthy',async()=>{assert.equal((await probe(reply(200,'[]'))).state,'ok')});
test('quota restriction is recognised from 402 or the error code and names the quota',async()=>{const r=await probe(reply(402,'{"code":"exceed_cached_egress_quota"}'));assert.equal(r.state,'quota');assert.match(r.summary,/exceed_cached_egress_quota/);assert.equal(classify(429,'exceed_egress_quota').state,'quota')});
test('server errors and network failures are reported as down, never as healthy',async()=>{assert.equal((await probe(reply(503))).state,'down');assert.equal((await probe(async()=>{throw Error('offline')})).state,'down')});
test('the probe asks for a single catalog row to keep its own traffic negligible',async()=>{let body;await probe(async(_,o)=>{body=JSON.parse(o.body);return new Response('[]',{status:200})});assert.deepEqual(body,{p_offset:0,p_limit:1})});
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {classifyBackup,probeBackup} from '../scripts/supabase-health.mjs';
test('backup health is ok when the last success is today or yesterday and failing after that',()=>{
 const base={enabled:true,today:'2026-11-28',latest_day:'2026-11-28',latest_state:'pending',latest_error:null};
 assert.equal(classifyBackup({...base,last_success_day:'2026-11-28'}).state,'ok');
 assert.equal(classifyBackup({...base,last_success_day:'2026-11-27'}).state,'ok');
 const late=classifyBackup({...base,last_success_day:'2026-11-26',latest_state:'failed',latest_error:'REFERENCED_IMAGE_MISSING'});assert.equal(late.state,'failing');assert.match(late.summary,/2 天/);assert.match(late.summary,/REFERENCED_IMAGE_MISSING/);
 assert.equal(classifyBackup({...base,last_success_day:null}).state,'failing');
 assert.equal(classifyBackup({...base,enabled:false,last_success_day:null}).state,'ok');
});
test('a missing backup_health function or outage never raises a backup alert',async()=>{
 assert.equal((await probeBackup(async()=>new Response('{"code":"PGRST202"}',{status:404}))).state,'unknown');
 assert.equal((await probeBackup(async()=>{throw Error('offline')})).state,'unknown');
});
test('backup_health SQL exposes only summary fields and is callable by anon',async()=>{
 const db=new PGlite(),read=f=>readFile(new URL(f,import.meta.url),'utf8');
 await db.exec(await read('./checkout-fixture.sql'));
 await db.exec(`create schema if not exists private;create table if not exists private.backup_runs(id uuid primary key default gen_random_uuid(),day date not null unique,state text not null,error_code text,document jsonb);insert into public.app_settings(key,value)values('jobs','{"backup_enabled":true}')on conflict(key)do update set value=excluded.value;insert into private.backup_runs(day,state,error_code,document)values('2026-11-25','completed',null,'{"secret":"x"}'),('2026-11-27','failed','REFERENCED_IMAGE_MISSING','{"secret":"x"}');`);
 await db.exec(await read('../supabase/production/backup-health.sql'));
 await db.exec('set role anon');
 const h=(await db.query('select public.backup_health() h')).rows[0].h;
 assert.deepEqual(Object.keys(h).sort(),['enabled','last_success_day','latest_day','latest_error','latest_state','today']);
 assert.equal(h.last_success_day,'2026-11-25');assert.equal(h.latest_error,'REFERENCED_IMAGE_MISSING');assert.ok(!JSON.stringify(h).includes('secret'));
});
