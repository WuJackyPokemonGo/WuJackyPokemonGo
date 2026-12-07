import test from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';import {PGlite} from '@electric-sql/pglite';
// storefront_snapshot_version 結果存 20 秒（supabase/review/snapshot-version-cache.sql）。
const read=f=>readFile(new URL('../'+f,import.meta.url),'utf8');
test('商品指紋快取：20 秒內回存好的答案，過期才重算，答案跟原本算法一樣',async()=>{
 const db=new PGlite();
 await db.exec(`create role anon;create role authenticated;create schema private;
  create table private.items(o int,x jsonb);insert into private.items select g,jsonb_build_object('id',g) from generate_series(1,250) g;
  create table private.calls(n int);insert into private.calls values(0);
  create function private.storefront_catalog(p_offset int,p_limit int) returns setof jsonb language plpgsql as $$begin update private.calls set n=n+1;return query select x from private.items order by o offset p_offset limit p_limit;end$$;
  create function public.background_catalog_overrides() returns jsonb language sql as $$select '{"a":1}'::jsonb$$;`);
 await db.exec(await read('supabase/review/storefront-snapshot-version.sql'));
 const original=(await db.query('select public.storefront_snapshot_version() v')).rows[0].v;
 await db.exec(await read('supabase/review/snapshot-version-cache.sql'));
 await db.exec(await read('supabase/review/snapshot-version-cache.sql'));// 重跑安全
 const calls=async()=>(await db.query('select n from private.calls')).rows[0].n;
 const v=async()=>(await db.query('select public.storefront_snapshot_version() v')).rows[0].v;
 assert.deepEqual(await v(),original,'same fingerprint as the old function');
 const c1=await calls();assert.deepEqual(await v(),original);assert.equal(await calls(),c1,'second call within 20 s reads the cache');
 await db.exec("update private.items set x=jsonb_build_object('id',o,'price',1) where o=3");
 assert.deepEqual(await v(),original,'still cached');
 await db.exec("update private.snapshot_version_cache set computed_at=now()-interval '21 seconds'");
 const fresh=await v();assert.notDeepEqual(fresh.catalog,original.catalog,'recomputed after 20 s');assert.equal(fresh.overrides,original.overrides);
 assert.ok(await calls()>c1);
 const def=(await db.query("select prosecdef,provolatile from pg_proc where proname='storefront_snapshot_version'")).rows[0];
 assert.deepEqual([def.prosecdef,def.provolatile],[true,'v']);
});
