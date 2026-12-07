import test from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';import {execFileSync} from 'node:child_process';import {PGlite} from '@electric-sql/pglite';
// 每日摘要／報表的低庫存只算「可供貨／庫存偏低且庫存>0」（supabase/review/low-stock-count.sql）。
const read=f=>readFile(new URL('../'+f,import.meta.url),'utf8');
const fnOf=(s,name)=>{const a=s.indexOf('create or replace function '+name);return s.slice(a,s.indexOf('end $$;',a)+7)};
const FN=[['supabase/production/reporting.sql','private.business_report','private.business_report(date,date)'],['supabase/production/maintenance.sql','private.prepare_daily_jobs','private.prepare_daily_jobs()']];
async function load(get){const db=new PGlite();await db.exec('create schema private');for(const[f,n]of FN)await db.exec("set check_function_bodies=off;"+fnOf(await get(f),n));return db}
const defs=async db=>{const out=[];for(const[,,sig]of FN)out.push((await db.query(`select pg_get_functiondef('${sig}'::regprocedure) d`)).rows[0].d);return out};
test('低庫存修補檔：套在舊版後與 canonical 相同，重跑不改',async()=>{
 const root=new URL('..',import.meta.url).pathname;let base;
 try{base=execFileSync('git',['merge-base','HEAD','origin/main'],{encoding:'utf8',cwd:root}).trim();execFileSync('git',['show',base+':supabase/production/reporting.sql'],{cwd:root,stdio:'ignore'})}catch{return}
 const patch=await read('supabase/review/low-stock-count.sql');
 const oldDb=await load(async f=>{const s=execFileSync('git',['show',base+':'+f],{encoding:'utf8',cwd:root});return s.includes("quantity_on_hand>0 and p.supply_status in('available','low_stock')")?s.replaceAll(" and b.quantity_on_hand>0 and p.supply_status in('available','low_stock')",''):s});
 const newDb=await load(read),want=await defs(newDb);
 await oldDb.exec(patch);assert.deepEqual(await defs(oldDb),want);
 await oldDb.exec(patch);assert.deepEqual(await defs(oldDb),want,'second run is a no-op');
 for(const d of want)assert.equal(d.split("b.quantity_on_hand>0 and p.supply_status in('available','low_stock')").length,2);
});
test('低庫存條件：不算詢問品、售罄、庫存 0',async()=>{
 const db=new PGlite();await db.exec(`create table p(id int,publication_status text,supply_status text,low_stock_threshold int);create table b(product_id int,quantity_on_hand int);
  insert into p values(1,'published','available',3),(2,'published','low_stock',3),(3,'published','inquiry_only',3),(4,'published','sold_out',3),(5,'published','available',3),(6,'archived','available',3),(7,'published','available',3);
  insert into b values(1,2),(2,1),(3,0),(4,0),(5,0),(6,1),(7,9);`);
 const canon=await read('supabase/production/reporting.sql'),m=canon.match(/'low_stock',\(select count\(\*\)from public\.products p join public\.inventory_balances b on b\.product_id=p\.id where (.*?)\)\);/);
 assert.ok(m,'low_stock expression found');
 const r=(await db.query(`select count(*)::int n from p join b on b.product_id=p.id where ${m[1].replaceAll('public.','')}`)).rows[0].n;
 assert.equal(r,2,'only products 1 and 2');
});
