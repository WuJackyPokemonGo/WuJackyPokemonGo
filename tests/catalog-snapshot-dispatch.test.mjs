import test from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';import {spawnSync} from 'node:child_process';import {fileURLToPath} from 'node:url';
import {PGlite} from '@electric-sql/pglite';
// Reliable catalog snapshot refresh: Supabase pg_cron asks GitHub to run the snapshot workflow after catalog
// changes (supabase/review/catalog-snapshot-dispatch.sql), failures turn the Actions run red, and the daily
// share sync refreshes the snapshot too. Vault, pg_net and pg_cron are replaced by small stand-ins.
const read=f=>readFile(new URL(f,import.meta.url),'utf8');
const STANDINS=`
create role anon;create role authenticated;
create schema private;create schema vault;create schema net;create schema cron;create schema storage;
create table vault.decrypted_secrets(name text,decrypted_secret text);
create table net.calls(id bigserial primary key,url text,headers jsonb,body jsonb);
create table net._http_response(id bigint,status_code int);
create function net.http_post(url text,headers jsonb,body jsonb,timeout_milliseconds int) returns bigint language sql as $$insert into net.calls(url,headers,body) values(url,headers,body) returning id$$;
create table cron.jobs(name text,schedule text,command text);
create function cron.schedule(n text,s text,c text) returns bigint language sql as $$insert into cron.jobs values(n,s,c);select 1::bigint$$;
create table storage.objects(bucket_id text,name text,created_at timestamptz);
create table public.products(id int,updated_at timestamptz);create table public.inventory_balances(updated_at timestamptz);create table public.inventory_movements(created_at timestamptz);
create table public.product_images(created_at timestamptz);create table public.product_categories(created_at timestamptz,updated_at timestamptz);
create table public.app_settings(key text,updated_at timestamptz);create table public.orders(created_at timestamptz,updated_at timestamptz);`;
const T=m=>new Date(Date.parse('2026-12-02T10:00:00Z')+m*60000).toISOString();
async function setup(){const db=new PGlite();await db.exec(STANDINS);await db.exec(await read('../supabase/review/catalog-snapshot-dispatch.sql'));
 const q=async(s,a=[])=>(await db.query(s,a)).rows;const run=async m=>(await q('select private.dispatch_catalog_snapshot($1::timestamptz) r',[T(m)]))[0].r;return {db,q,run}}

test('pg_cron dispatch: waits for edits to settle, asks GitHub once, then only after a new change; at most every 10 minutes',async()=>{
 const {db,q,run}=await setup();
 assert.deepEqual(await q('select name,schedule from cron.jobs'),[{name:'wu-jacky-catalog-snapshot',schedule:'*/5 * * * *'}]);
 await q("insert into vault.decrypted_secrets values('wj_github_actions_token','gh-test-token')");
 assert.equal(await run(0),'unchanged','nothing in the catalogue yet');
 await q('insert into public.products values(1,$1)',[T(0)]);
 assert.equal(await run(1),'settling','an admin may still be editing');
 assert.equal(await run(3),'dispatched');
 const [call]=await q('select url,headers,body from net.calls');
 assert.equal(call.url,'https://api.github.com/repos/WuJackyPokemonGo/WuJackyPokemonGo/actions/workflows/catalog-snapshot.yml/dispatches');
 assert.deepEqual(call.body,{ref:'main'});assert.equal(call.headers.Authorization,'Bearer gh-test-token');assert.equal(call.headers.Accept,'application/vnd.github+json');
 await q('insert into net._http_response values(1,204)');
 assert.equal(await run(8),'unchanged','no new change: no second request');
 await q('insert into public.inventory_movements values($1)',[T(9)]);
 assert.equal(await run(12),'too_soon','last request was under 10 minutes ago');
 assert.equal(await run(13),'dispatched');assert.equal((await q('select count(*)::int n from net.calls'))[0].n,2);
 for(const [sql,at] of [["insert into storage.objects values('storefront-thumbnails','x',$1)",30],["insert into public.app_settings values('background_catalog_overrides',$1)",50],['insert into public.product_categories values($1,$1)',70]]){
  await q(sql,[T(at)]);assert.equal(await run(at+3),'dispatched',sql)}
 await db.close();
});
// 2026-12-10: a pending checkout order holds stock, so the public stock figure (and the fingerprint) changes,
// but orders were not counted as catalogue changes: the snapshot stayed behind and every visitor downloaded
// the full catalogue from Supabase until the hold ended.
test('pg_cron dispatch: checkout orders (new, reported, cancelled) also refresh the snapshot; other settings do not',async()=>{
 const {db,q,run}=await setup();
 await q("insert into vault.decrypted_secrets values('wj_github_actions_token','gh-test-token')");
 await q('insert into public.orders values($1,$1)',[T(0)]);
 assert.equal(await run(3),'dispatched','new order holds stock');
 await q('insert into net._http_response values(1,204)');
 await q("insert into public.app_settings values('checkout_order:abc',$1)",[T(20)]);
 assert.equal(await run(23),'dispatched','payment reported or hold released');
 await q('insert into net._http_response values(2,204)');
 await q('update public.orders set updated_at=$1',[T(40)]);
 assert.equal(await run(43),'dispatched','order cancelled or confirmed');
 await q('insert into net._http_response values(3,204)');
 await q("insert into public.app_settings values('self_checkout',$1)",[T(60)]);
 assert.equal(await run(63),'unchanged','shop settings are not catalogue changes');
 await db.close();
});
test('production patch for orders matches the canonical catalog_last_change',async()=>{
 const fn=s=>s.slice(s.indexOf('create or replace function private.catalog_last_change()'),s.indexOf('revoke all on function private.catalog_last_change()'));
 const canon=fn(await read('../supabase/review/catalog-snapshot-dispatch.sql')),patch=fn(await read('../supabase/review/catalog-snapshot-orders.sql'));
 assert.ok(canon.includes('from public.orders'));assert.equal(patch,canon);
});
test('pg_cron dispatch: no token sends nothing; a request GitHub did not accept is retried',async()=>{
 const {db,q,run}=await setup();
 await q('insert into public.products values(1,$1)',[T(0)]);
 assert.equal(await run(5),'no_token');assert.equal((await q('select count(*)::int n from net.calls'))[0].n,0);
 await q("insert into vault.decrypted_secrets values('wj_github_actions_token','gh-test-token')");
 assert.equal(await run(6),'dispatched');
 await q('insert into net._http_response values(1,401)');
 assert.equal(await run(20),'dispatched','not accepted (401): sent again');
 assert.equal((await q('select count(*)::int n from net.calls'))[0].n,2);
 await db.close();
});
test('pg_cron dispatch: only the database itself can run it; the token never leaves the server',async()=>{
 const sql=await read('../supabase/review/catalog-snapshot-dispatch.sql');
 assert.match(sql,/revoke all on function private\.dispatch_catalog_snapshot\(timestamptz\) from public,anon,authenticated/);
 assert.match(sql,/revoke all on table private\.catalog_dispatch_state from public,anon,authenticated/);
 assert.match(sql,/security definer set search_path=''/);assert.doesNotMatch(sql,/gh[pousr]_[A-Za-z0-9]{20,}|github_pat_/,'no real token in the repo');
});
test('snapshot workflow: keeps the schedule, can be started from Supabase, and deploy failures turn the run red',async()=>{
 const y=await read('../.github/workflows/catalog-snapshot.yml');
 assert.match(y,/schedule:\s*\n\s*- cron: '13,43 \* \* \* \*'/);assert.match(y,/^\s*workflow_dispatch:/m);
 assert.match(y,/gh workflow run deploy-pages\.yml --ref main \|\| \{ echo "::error::[^"]+"; exit 1; \}/);
 assert.doesNotMatch(y,/deploy-pages\.yml --ref main \|\| echo "::warning/);
 const share=await read('../.github/workflows/product-shares-sync.yml');assert.match(share,/node scripts\/snapshot-catalog\.mjs/,'daily share sync refreshes the snapshot too');
});
test('snapshot script: when Supabase cannot be read it keeps the published files and exits with an error (red run)',async()=>{
 const before=[await read('../data/catalog-snapshot.json'),await read('../data/background-overrides-snapshot.json')];
 const script=fileURLToPath(new URL('../scripts/snapshot-catalog.mjs',import.meta.url));
 const r=spawnSync(process.execPath,['--import','data:text/javascript,globalThis.fetch=async()=>{throw new Error("offline (test)")}',script],{encoding:'utf8',timeout:60000});
 assert.equal(r.status,1,r.stdout+r.stderr);assert.match(r.stdout,/::error::catalog snapshot could not be refreshed/);assert.match(r.stdout,/::error::background overrides snapshot could not be refreshed/);
 assert.deepEqual([await read('../data/catalog-snapshot.json'),await read('../data/background-overrides-snapshot.json')],before,'previous snapshot kept');
});

// 2026-12-03: the share sync queued behind a snapshot refresh, then checked out the commit it was triggered on
// and hit a rebase conflict on data/catalog-snapshot.json. Every workflow that pushes to main waits in the
// same queue and must start from the latest main.
test('workflows that push to main share one queue and check out the latest main',async()=>{
 for(const name of ['product-shares-sync','catalog-snapshot','supabase-usage-report']){
  const y=await read(`../.github/workflows/${name}.yml`);
  assert.match(y,/concurrency:\s*\n(?:\s*#.*\n)?\s*group: main-data-writer\s*\n\s*cancel-in-progress: false/,name+' queue');
  assert.match(y,/- uses: actions\/checkout@v4\n\s+with:\n\s+ref: main\n/,name+' checks out main');
  assert.match(y,/git pull --rebase origin main\n\s+git push origin HEAD:main/,name+' rebases before pushing');
 }
});
