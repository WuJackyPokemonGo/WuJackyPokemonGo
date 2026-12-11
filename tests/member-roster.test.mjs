import test from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';import {PGlite} from '@electric-sql/pglite';
import {memberSummary,sortMembers,memberCard} from '../member-roster.mjs';
const read=f=>readFile(new URL('../'+f,import.meta.url),'utf8');
const NOW=Date.parse('2026-12-10T04:00:00Z');
test('會員卡：一行名字＋金額、一句話；沒成交、沒下單、停權各自顯示',()=>{
 assert.deepEqual(memberCard({line_name:'小明',orders:3,paid_orders:2,paid_total:1520,last_paid_at:'2026-12-09T02:00:00Z'},NOW),{name:'小明',original:'',amount:'NT$1,520',line:'2 次・最後 12/9（昨天）',tags:[]});
 assert.equal(memberCard({line_name:'a',paid_orders:1,paid_total:1,last_paid_at:'2026-12-10T01:00:00Z'},NOW).line,'1 次・最後 12/10（今天）');
 assert.equal(memberCard({line_name:'b',orders:2,paid_orders:0},NOW).line,'未成交・2 張單');
 assert.equal(memberCard({line_name:'c',orders:0,created_at:'2026-11-26T05:00:00Z'},NOW).line,'還沒下單・11/26 註冊');
 assert.deepEqual(memberCard({line_name:'d',suspended_at:'x',must_change_password:true},NOW).tags,['停權','待改密碼']);
 assert.equal(memberCard({email:'e@x'},NOW).name,'e@x');
 // 舊版函式沒有 paid_* 欄位：退回訂單數，不報錯
 assert.equal(memberCard({line_name:'f',orders:1},NOW).line,'未成交・1 張單');
});
test('摘要與排序（不算管理員）',()=>{
 const rows=[{line_name:'a',paid_orders:2,paid_total:300,last_paid_at:'2026-12-01',created_at:'2026-11-01'},{line_name:'b',paid_orders:1,paid_total:900,last_paid_at:'2026-12-09',created_at:'2026-11-02'},{line_name:'c',paid_orders:0,created_at:'2026-12-05'},{line_name:'adm',is_admin:true,paid_orders:9}];
 assert.equal(memberSummary(rows),'3 位會員・成交過 2 位・回購 1 位');
 assert.deepEqual(sortMembers(rows.slice(0,3),'recent').map(r=>r.line_name),['b','a','c']);
 assert.deepEqual(sortMembers(rows.slice(0,3),'total').map(r=>r.line_name),['b','a','c']);
 assert.deepEqual(sortMembers(rows.slice(0,3),'joined').map(r=>r.line_name),['c','b','a']);
});
async function build(sc){const fx=await read('tests/checkout-fixture.sql'),a=fx.indexOf('-- BEGIN SUPABASE STAND-INS'),b=fx.indexOf('\n',fx.indexOf('-- END SUPABASE STAND-INS'))+1;
 const db=new PGlite();await db.exec(fx.slice(a,b));await db.exec(await read('supabase/review/staging-base.sql'));await db.exec(sc);return db}
const def=async db=>(await db.query(`select pg_get_functiondef('private.admin_members(text,jsonb)'::regprocedure) d`)).rows[0].d;
test('會員消費統計：修補檔套在舊版後與 canonical 相同、重跑不改；只算已收款以上',async()=>{
 const now=await read('supabase/review/self-checkout.sql'),patch=await read('supabase/review/member-stats.sql');
 const m=patch.match(/a text:=\$a\$([\s\S]*?)\$a\$;\n b text:=\$b\$([\s\S]*?)\$b\$;/);assert.ok(m);assert.equal(now.split(m[2]).length,2);
 const oldDb=await build(now.replace(m[2],m[1]));await oldDb.exec(patch);const newDb=await build(now);const want=await def(newDb);
 assert.equal(await def(oldDb),want);await newDb.exec(patch);assert.equal(await def(newDb),want);
 const q=async(s,a=[])=>(await newDb.query(s,a)).rows;const ADMIN='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
 await q(`insert into auth.users(id,email) values($1,'owner@test.invalid')`,[ADMIN]);
 const M=(await q(`insert into auth.users(email,raw_user_meta_data) values('m@test.invalid','{"wj_member":"true","line_name":"小明"}') returning id`))[0].id;
 for(const [st,amt,adj] of [['completed',700,0],['paid_awaiting_purchase',500,-50],['cancelled',999,0],['pending_review',300,0]]){
  const o=(await q(`insert into orders(status,public_subtotal_twd,private_adjustments_twd) values($1::order_status,$2,$3) returning id`,[st,amt,adj]))[0].id;
  await q(`insert into app_settings(key,value) values('checkout_order:'||$1,jsonb_build_object('user_id',$2::text))`,[o,M])}
 await newDb.exec(`select set_config('request.jwt.claim.sub','${ADMIN}',false)`);await newDb.exec('set role authenticated');
 const r=(await q(`select public.admin_members('list','{}') r`))[0].r;await newDb.exec('reset role');
 const me=r.find(x=>x.user_id===M);assert.equal(me.orders,4);assert.equal(me.paid_orders,2);assert.equal(Number(me.paid_total),1150);assert.ok(me.last_paid_at);
});
