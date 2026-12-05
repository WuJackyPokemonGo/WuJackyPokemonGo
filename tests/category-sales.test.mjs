import test from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';import {PGlite} from '@electric-sql/pglite';
import {categoryRows} from '../finance-ui.mjs';
const read=f=>readFile(new URL('../'+f,import.meta.url),'utf8');
const fnOf=s=>{const a=s.indexOf('create or replace function private.category_sales');return s.slice(a,s.indexOf('end $$;',a)+7)};
test('category sales: per category, multi-category counted in each, uncategorised bucket, admin only',async()=>{
 const fx=await read('tests/checkout-fixture.sql'),a=fx.indexOf('-- BEGIN SUPABASE STAND-INS'),b=fx.indexOf('\n',fx.indexOf('-- END SUPABASE STAND-INS'))+1;
 const db=new PGlite();await db.exec(fx.slice(a,b));await db.exec(await read('supabase/review/staging-base.sql'));
 await db.exec(fnOf(await read('supabase/review/category-sales.sql')));
 const q=async(s,args=[])=>(await db.query(s,args)).rows;
 const ADMIN='ad000000-0000-4000-8000-000000000001';await q('insert into public.admin_profiles values($1)',[ADMIN]);
 const P=['a','b','c'].map((x,i)=>`7${i}000000-0000-4000-8000-000000000001`);
 for(const id of P)await q('insert into products(id,sku,name_zh) values($1,$2,$2)',[id,id]);
 const SHINY='c1000000-0000-4000-8000-000000000001',BG='c2000000-0000-4000-8000-000000000001';
 await q(`insert into product_categories values($1,'色違',1),($2,'背景',2)`,[SHINY,BG]);
 await q('insert into category_assignments values($1,$2),($1,$3),($4,$3)',[P[0],SHINY,BG,P[1]]);
 const mk=async(when,items)=>{const o=(await q('insert into orders(fulfilled_at,status) values($1,$2) returning id',[when,when?'completed':'pending_review']))[0].id;for(const[p,qty,price]of items)await q('insert into order_items(order_id,product_id,quantity,sale_unit_price_twd) values($1,$2,$3,$4)',[o,p,qty,price])};
 await mk('2026-12-03T10:00:00+08',[[P[0],2,100],[P[2],1,50]]);
 await mk('2026-12-04T23:30:00+08',[[P[1],1,80],[null,1,null]]);
 await mk('2026-12-06T00:10:00+08',[[P[0],9,100]]);// outside the period (Taipei date 12-06)
 await mk(null,[[P[0],9,100]]);// not delivered yet
 const run=async uid=>{await db.exec(`select set_config('request.jwt.claim.sub','${uid}',false)`);return (await q("select private.category_sales('2026-12-01','2026-12-05') r"))[0].r};
 await assert.rejects(run('0e000000-0000-4000-8000-000000000002'),/permission|privilege/);
 const r=await run(ADMIN);
 assert.deepEqual(r.totals,{orders:2,quantity:5,sales_twd:'330',unpriced_rows:1});
 const by=Object.fromEntries(r.categories.map(c=>[c.name,c]));
 assert.deepEqual([by['色違'].orders,by['色違'].quantity,by['色違'].sales_twd],[1,2,'200']);
 assert.deepEqual([by['背景'].orders,by['背景'].quantity,by['背景'].sales_twd],[2,3,'280'],'a product in two categories counts in both');
 assert.deepEqual([by['未分類'].orders,by['未分類'].quantity,by['未分類'].sales_twd],[2,2,'50']);
 assert.equal(r.categories[0].name,'背景','sorted by sales');
 await assert.rejects(q("select private.category_sales('2026-12-05','2026-12-01')"),/period/);
 const rows=categoryRows(r);assert.equal(rows[0][0],'背景');assert.equal(rows[0][3],'85%');
});
test('production patch and reporting.sql carry the same category_sales body',async()=>{
 const patch=await read('supabase/review/category-sales.sql'),canon=await read('supabase/production/reporting.sql');
 assert.equal(fnOf(patch),fnOf(canon));
 assert.match(canon,/elsif p_action='category_report' then return private\.category_sales/);
 assert.match(patch,/elsif p_action=''category_report'' then return private\.category_sales/);
});
