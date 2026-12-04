import test from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';import {PGlite} from '@electric-sql/pglite';
import {seriesKey,autoOrder,groupsInOrder,moveItem,flatten,sortPayload,sortStorefrontBySeries} from '../product-sort-groups.mjs';

test('series keys put the same event together, else the same Pokémon',()=>{
 assert.equal(seriesKey('超夢-十週年紀念全球調查（XXL）'),seriesKey('超夢-十週年紀念全球調查（隨機球種）'));
 assert.equal(seriesKey('伊布（極巨化）*公-紫黑'),'紫黑極巨化');
 assert.equal(seriesKey('皮卡丘-公路之旅（7款一套）'),seriesKey('皮卡丘-公路之旅倫敦'));
 assert.equal(seriesKey('熊寶寶-女巫帽'),seriesKey('耿鬼-萬聖節'));
 assert.equal(seriesKey('卡拉卡拉-亡靈節花冠'),seriesKey('夜巡靈-墨西哥亡靈節'));
 assert.equal(seriesKey('洛托姆-LV.1'),seriesKey('洛托姆'));
 assert.notEqual(seriesKey('皮卡丘-寶可夢之夜倫敦'),seriesKey('皮卡丘-寶可夢之夜洛杉磯'));
});

const P=(sku,name,extra={})=>({id:sku,sku,name_zh:name,name,pokedex_number:150,status:'available',images:[{}],...extra});
test('automatic order: featured series first by best rank, sets first inside, then newest series',()=>{
 const list=[P('a','超夢-十週年紀念全球調查（XXL）',{first_published_at:'2026-12-04'}),P('b','皮卡丘-ESA世界太空週（英國）',{first_published_at:'2026-12-03'}),P('c','超夢-十週年紀念全球調查（大師球種）',{hot_rank:34}),P('d','皮卡丘-ESA世界太空週（太空裝・6國套組）',{first_published_at:'2026-10-23'}),P('e','平昌-2026平昌冬季慶典限定背景',{hot_rank:1})];
 assert.deepEqual(autoOrder(list).map(p=>p.sku),['e','c','a','d','b']);
});

test('admin moves: whole series or one item, never duplicates; save list rejects duplicates',()=>{
 let groups=groupsInOrder([P('a','超夢-十週年紀念全球調查（XXL）'),P('b','皮卡丘-ESA世界太空週（英國）'),P('c','超夢-十週年紀念全球調查（XXS）')]);
 assert.deepEqual(groups.map(g=>g.items.map(p=>p.sku)),[['a','c'],['b']]);
 groups=moveItem(groups,1,-1);assert.deepEqual(flatten(groups).map(p=>p.sku),['b','a','c']);
 groups=groups.map((g,i)=>i===1?{...g,items:moveItem(g.items,1,-1)}:g);assert.deepEqual(flatten(groups).map(p=>p.sku),['b','c','a']);
 assert.equal(moveItem(groups,0,-1),groups);
 assert.deepEqual(sortPayload(flatten(groups)),['b','c','a']);assert.throws(()=>sortPayload([P('a','x'),P('a','x')]),/重複/);
});

test('storefront 推薦排序 keeps a series together; sold-out and picture-less series and items go later',()=>{
 const list=[P('xxl','超夢-十週年紀念全球調查（XXL）'),P('ok','皮卡丘-公路之旅倫敦'),P('rand','超夢-十週年紀念全球調查（隨機球種）',{status:'sold_out',hot_rank:1}),P('noimg','皮卡丘-公路之旅科隆',{images:[]}),P('gone','卡比獸-牛仔帽',{status:'sold_out'}),P('xxs','超夢-十週年紀念全球調查（XXS）')];
 assert.deepEqual(sortStorefrontBySeries(list).map(p=>p.sku),['xxl','xxs','rand','ok','noimg','gone']);
});

test('admin_set_product_sort_order SQL: admin only, exact list, step 10, one audit row',async()=>{
 const db=new PGlite();await db.exec(await readFile(new URL('./checkout-fixture.sql',import.meta.url),'utf8'));
 const sql=await readFile(new URL('../supabase/review/product-sort-order.sql',import.meta.url),'utf8');await db.exec(sql);await db.exec(sql);
 const q=async(s,a=[])=>(await db.query(s,a)).rows;
 const has=(await q("select count(*)::int n from information_schema.columns where table_name='products' and column_name='manual_sort_order'"))[0].n;
 if(!has)await db.exec('alter table public.products add column manual_sort_order int not null default 0');
 if(!(await q("select to_regclass('public.audit_logs') t"))[0].t)await db.exec('create table public.audit_logs(id bigserial primary key,actor_user_id uuid,entity_type text,entity_id text,action text,reason text,before_data jsonb,after_data jsonb,created_at timestamptz default now())');
 const ids=(await q("insert into public.products(name_zh) values('甲'),('乙'),('丙') returning id")).map(r=>r.id);
 await db.exec('set role anon');await assert.rejects(q('select public.admin_set_product_sort_order($1::uuid[])',[ids]),/permission denied/);await db.exec('reset role');
 await db.exec("select set_config('request.jwt.claim.sub','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',false)");await db.exec('set role authenticated');
 await assert.rejects(q('select public.admin_set_product_sort_order($1::uuid[])',[ids]),/Administrator required/);await db.exec('reset role');
 const admin=(await q('select user_id from admin_profiles limit 1'))[0].user_id;await db.exec(`select set_config('request.jwt.claim.sub','${admin}',false)`);await db.exec('set role authenticated');
 await assert.rejects(q('select public.admin_set_product_sort_order($1::uuid[])',[[ids[0],ids[0]]]),/Duplicate/);
 await assert.rejects(q('select public.admin_set_product_sort_order($1::uuid[])',[[ids[0],'00000000-0000-4000-8000-000000000000']]),/Unknown/);
 const order=[ids[2],ids[0],ids[1]];const r=(await q('select public.admin_set_product_sort_order($1::uuid[]) r',[order]))[0].r;assert.deepEqual(r,{updated:3,count:3});
 await db.exec('reset role');
 assert.deepEqual((await q('select name_zh from public.products where id=any($1::uuid[]) order by manual_sort_order',[ids])).map(x=>x.name_zh),['丙','甲','乙']);
 assert.deepEqual((await q('select manual_sort_order m from public.products where id=any($1::uuid[]) order by 1',[ids])).map(x=>x.m),[10,20,30]);
 assert.equal((await q("select count(*)::int n from public.audit_logs where action='product_sort_saved'"))[0].n,1);
});
