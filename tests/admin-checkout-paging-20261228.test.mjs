// 後台自助訂單清單：沒列完要寫清楚；翻頁 SQL 草稿（本機 PGlite 假資料，不連任何資料庫）。
import test from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';import {PGlite} from '@electric-sql/pglite';
import {moreNote} from '../checkout-admin-ui.mjs';
const read=f=>readFile(new URL('../'+f,import.meta.url),'utf8'),ADMIN='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const patch=await read('supabase/review/admin-checkout-paging.sql'),back=await read('supabase/review/admin-checkout-paging-rollback.sql');
const uid=n=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
async function shop(){const db=new PGlite();await db.exec(await read('tests/checkout-fixture.sql'));await db.exec(await read('supabase/review/self-checkout.sql'));
 await db.exec(`select set_config('request.jwt.claim.sub','${ADMIN}',false);alter table orders disable trigger all`);const q=async(s,a=[])=>(await db.query(s,a)).rows;
 // 450 筆待付款，每 3 筆同一時間成立；另有 5 筆已完成
 await q("insert into orders(id,status,customer_alias,public_subtotal_twd,public_code,created_at) select ('00000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,case when n>450 then 'completed' else 'pending_review' end::public.order_status,'客'||n,350,'WJ-'||n,timestamptz '2026-12-01 00:00:00.123456+00'-(n/3)*interval '1 minute' from generate_series(1,455) n");
 await q(`insert into app_settings(key,value) select 'checkout_order:'||id::text,jsonb_build_object('payment_method','bank','contact',jsonb_build_object('line_name',case when public_code like '%7' then '小七' else customer_alias end),'hold_until','infinity') from orders`);
 const list=async p=>(await q("select private.admin_checkout('list',$1::jsonb) d",[JSON.stringify(p)]))[0].d,def=async()=>(await q("select pg_get_functiondef('private.admin_checkout(text,jsonb)'::regprocedure) d"))[0].d;return {db,q,list,def}}
const ids=d=>d.orders.map(o=>o.id);
test('清單說明：沒超過就不顯示；舊資料庫寫已列出幾筆；新資料庫看下一頁',()=>{
 const old=(state,n)=>({counts:{[state]:n}});
 assert.equal(moreNote(old('all',500),200,{state:'all',query:''}),'已列出 200／500，其餘請用搜尋');
 for(const n of [0,3,200])assert.equal(moreNote(old('reported',n),n,{state:'reported',query:''}),'');
 assert.equal(moreNote({counts:{}},0,{state:'reported',query:''}),'');
 assert.equal(moreNote(old('all',500),3,{state:'all',query:'客'}),'','搜尋時分頁件數不是搜尋結果的總數，不能拿來比');
 assert.match(moreNote(old('all',500),200,{state:'all',query:'客'}),/只列出最新 200 筆，可能還有/);
 assert.equal(moreNote({...old('all',500),matched:450,next:{at:'x',id:'y'}},400,{state:'all',query:'客'}),'已列出 400／450');
 assert.equal(moreNote({...old('all',500),matched:450,next:null},450,{state:'all',query:'客'}),'');
});
test('翻頁 SQL：舊後台的呼叫結果不變；逐頁讀完不漏不重複；搜尋和分頁都能翻；可重跑、可完整退回',async()=>{
 const {db,q,list,def}=await shop(),was=await def(),calls=[{state:'all'},{state:'awaiting'},{state:'completed'},{state:'all',q:'小七'},{state:'all',q:'wj-12'},{}],before=[];for(const p of calls)before.push(await list(p));
 assert.equal(before[0].orders.length,200);assert.equal('next' in before[0],false);
 // 還沒套用：新後台多帶 before 也不會出錯，只是照樣回第一頁
 assert.equal((await list({state:'all',before:{at:new Date().toISOString(),id:uid(1)}})).orders.length,200);
 await db.exec(patch);const once=await def();await db.exec(patch);assert.equal(await def(),once,'可重跑');
 for(const [i,p] of calls.entries()){const {matched,next,...d}=await list(p),b=before[i],time=o=>o.created_at;assert.deepEqual(d.counts,b.counts);assert.deepEqual(d.orders.map(time),b.orders.map(time));if(b.orders.length<200){assert.deepEqual(new Set(ids(d)),new Set(ids(b)));assert.equal(next,null);assert.equal(matched,b.orders.length)}
  const same=new Map(b.orders.map(o=>[o.id,o]));for(const o of d.orders)if(same.has(o.id))assert.deepEqual(o,same.get(o.id))}
 const walk=async p=>{const all=[],sizes=[];let next,matched;do{const d=await list(next?{...p,before:next}:p);all.push(...ids(d));sizes.push(d.orders.length);next=d.next;matched=d.matched}while(next);return {all,sizes,matched}};
 const a=await walk({state:'all'});assert.deepEqual(a.sizes,[200,200,55]);assert.equal(new Set(a.all).size,455);assert.equal(a.matched,455);
 const w=await walk({state:'awaiting'});assert.deepEqual(w.sizes,[200,200,50]);assert.equal(new Set(w.all).size,450);assert.ok(!w.all.includes(uid(451)));
 await q("update app_settings set value=jsonb_set(value,'{contact,line_name}','\"小七\"') where key like 'checkout_order:%'");const s=await walk({state:'all',q:'小七'});assert.equal(new Set(s.all).size,455);
 // 翻頁途中有新訂單：下一頁不重複、不漏
 const first=await list({state:'all'});await q("insert into orders(id,status,customer_alias,public_subtotal_twd,public_code,created_at) values($1,'pending_review','新',350,'WJ-900',now())",[uid(900)]);await q("insert into app_settings(key,value) values($1,$2)",['checkout_order:'+uid(900),JSON.stringify({payment_method:'bank',contact:{line_name:'新'},hold_until:'infinity'})]);
 const second=await list({state:'all',before:first.next});assert.equal(ids(second).some(i=>ids(first).includes(i)),false);assert.equal(first.orders.length+second.orders.length,400);
 // 剛好 200 筆：沒有下一頁
 await q("delete from orders where id>$1",[uid(200)]);const e=await list({state:'all'});assert.equal(e.orders.length,200);assert.equal(e.next,null);
 await db.exec("select set_config('request.jwt.claim.sub','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',false)");await assert.rejects(()=>list({state:'all'}),/insufficient_privilege|permission/i);
 await db.exec(back);assert.equal(await def(),was,'退回後和原本逐字相同');await db.exec(back);assert.equal(await def(),was);await db.close()});
