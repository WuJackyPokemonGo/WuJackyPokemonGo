// 會員中心 P2：聯絡管道、LINE 對應（supabase/review/member-contacts.sql 草稿＋後台純函式）。本機 PGlite＋假資料。
import test from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';import {PGlite} from '@electric-sql/pglite';
import {contactNote,prependNote,lineFriendName,withRoster,filterMembers,sortMembersOwner,lastAction,isOrderCodeQuery,channelLabel} from '../member-roster.mjs';
const read=f=>readFile(new URL('../'+f,import.meta.url),'utf8');
const OWNER='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',ADMIN2='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
async function setup(){
 const fx=await read('tests/checkout-fixture.sql'),a=fx.indexOf('-- BEGIN SUPABASE STAND-INS'),b=fx.indexOf('\n',fx.indexOf('-- END SUPABASE STAND-INS'))+1;
 const db=new PGlite();await db.exec(fx.slice(a,b));await db.exec('alter table auth.users add column last_sign_in_at timestamptz');
 await db.exec(await read('supabase/review/staging-base.sql'));await db.exec(await read('supabase/review/self-checkout.sql'));
 await db.exec(await read('supabase/review/member-numbers.sql'));await db.exec(await read('supabase/review/member-contacts.sql'));
 const q=async(s,p=[])=>(await db.query(s,p)).rows;
 await q(`insert into auth.users(id,email) values($1,'owner@test.invalid'),($2,'helper@test.invalid')`,[OWNER,ADMIN2]);await q('insert into admin_profiles values($1)',[ADMIN2]);await q('insert into private.store_owner(user_id) values($1)',[OWNER]);
 const signup=async(email,line='假會員')=>(await q(`insert into auth.users(email,raw_user_meta_data) values($1,jsonb_build_object('wj_member','true','line_name',$2::text)) returning id`,[email,line]))[0].id;
 const as=async(u,fn)=>{await db.exec(`select set_config('request.jwt.claim.sub','${u??''}',false)`);await db.exec(u?'set role authenticated':'set role anon');try{return await fn()}finally{await db.exec('reset role')}};
 const call=(u,fn,action,p={})=>as(u,async()=>(await q(`select public.${fn}($1,$2::jsonb) r`,[action,JSON.stringify(p)]))[0].r);
 return {db,q,signup,as,call};
}
test('權限：只有 Jacky 本人；另一位管理員、會員、訪客被資料庫拒絕；表直接讀也不行',async()=>{
 const {q,signup,as,call}=await setup();const m=await signup('a@test.invalid');
 assert.equal((await call(OWNER,'owner_roster','list')).length,1);
 for(const u of [ADMIN2,m])await assert.rejects(call(u,'owner_roster','list'),/insufficient|privilege/i);
 await assert.rejects(call(null,'owner_roster','list'),/permission denied/i);
 for(const u of [ADMIN2,m])await assert.rejects(as(u,()=>q('select * from private.member_contacts')),/permission denied/i);
});
test('聯絡管道：只改有給的欄位；人工核對要明確勾選；正式綁定一律否；留紀錄；預設尚未確認',async()=>{
 const {q,signup,call}=await setup();const m=await signup('a@test.invalid','小明');
 await q(`update auth.users set last_sign_in_at='2026-12-17T01:00:00Z' where id=$1`,[m]);
 let row=(await call(OWNER,'owner_roster','list'))[0];
 assert.deepEqual([row.primary_channel,row.verify_status,row.line_bound,row.last_sign_in_at],['unconfirmed','unverified',false,'2026-12-17T01:00:00+00:00']);
 const saved=await call(OWNER,'owner_roster','save_contact',{user_id:m,primary_channel:'official_line',line_original_name:' 小明🐱 ',line_custom_name:'M000001｜小明'});
 assert.deepEqual([saved.primary_channel,saved.line_original_name,saved.verify_status,saved.verified_at],['official_line','小明🐱','unverified',null]);
 const v=await call(OWNER,'owner_roster','save_contact',{user_id:m,verified:true});
 assert.equal(v.verify_status,'manual_verified');assert.ok(v.verified_at);assert.equal(v.line_original_name,'小明🐱','沒給的欄位不動');
 await assert.rejects(call(OWNER,'owner_roster','save_contact',{user_id:m,primary_channel:'whatsapp'}),/check|violat/i);
 await assert.rejects(q(`update private.member_contacts set line_bound=true`),/check|violat/i,'本輪不做正式綁定');
 const un=await call(OWNER,'owner_roster','save_contact',{user_id:m,verified:false});assert.deepEqual([un.verify_status,un.verified_at],['unverified',null]);
 assert.equal((await q(`select count(*)::int n from private.owner_audit where action='member_contact_saved'`))[0].n,3);
 assert.equal((await q(`select count(*)::int n from audit_logs where action='member_contact_saved'`))[0].n,0,'不寫進兩位管理員都讀得到、會進備份的 audit_logs');
 await assert.rejects(call(OWNER,'owner_roster','save_contact',{user_id:'00000000-0000-4000-8000-000000000000',primary_channel:'email'}),/not found/i);
 // 客戶備註不在這裡改
 assert.equal((await q('select count(*)::int n from private.member_admin_notes'))[0].n,0);
});
test('訂單編號找會員；最近一張單時間；刪除會員連帶刪聯絡資料',async()=>{
 const {q,signup,call}=await setup();const m=await signup('a@test.invalid');
 const o=(await q(`insert into orders(status,created_at,public_code) values('awaiting_payment','2026-12-10T00:00:00Z','WJ-1210-ABCD') returning id`))[0].id;
 await q(`insert into app_settings(key,value) values('checkout_order:'||$1,jsonb_build_object('user_id',$2::text))`,[o,m]); // 正式格式：單號只在 orders.public_code
 assert.equal(await call(OWNER,'owner_roster','find_order',{code:' wj-1210-abcd '}),m);
 assert.equal(await call(OWNER,'owner_roster','find_order',{code:'WJ-0000-ZZZZ'}),null);
 assert.equal((await call(OWNER,'owner_roster','list'))[0].last_order_at,'2026-12-10T00:00:00+00:00');
 await call(OWNER,'owner_roster','save_contact',{user_id:m,primary_channel:'email'});
 await q('delete from auth.users where id=$1',[m]);assert.equal((await q('select count(*)::int n from private.member_contacts'))[0].n,0);
});
test('回復：完全移除，不影響會員編號',async()=>{
 const {db,q,signup}=await setup();await signup('a@test.invalid');await q('select private.member_numbers_backfill()');
 // A／T／M 之後管理員也有 A 號，所以比對回復前後完全相同，而不是寫死筆數
 const nums=async()=>(await q(`select prefix||member_no::text||coalesce(retired_reason,'') k from private.member_numbers order by 1`)).map(r=>r.k);
 const before=await nums();assert.ok(before.includes('M1'),'正式會員拿到 M000001');
 await db.exec(await read('supabase/review/member-contacts-rollback.sql'));
 assert.equal((await q(`select count(*)::int n from pg_proc where proname='owner_roster'`))[0].n,0);
 assert.deepEqual(await nums(),before,'回復聯絡管道不動任何會員編號');
 const src=await read('supabase/review/member-contacts.sql');assert.doesNotMatch(src,/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i);
});
test('客戶備註格式：Official LINE／Email 等；不覆蓋、不重複、超過 500 字不加',()=>{
 assert.equal(contactNote('official_line','小明'),'✨ Contact via Official LINE ✨\nLINE：小明');
 assert.equal(contactNote('facebook','Ming Chen'),'✨ Contact via Facebook ✨\nFB：Ming Chen');
 assert.equal(contactNote('p8591','12345'),'✨ Contact via 8591 ✨\n8591：12345');
 assert.equal(contactNote('unconfirmed','x'),null);assert.equal(contactNote('email',' '),null);
 const b=contactNote('official_line','小明');
 assert.equal(prependNote('老客人，喜歡色違',b),b+'\n老客人，喜歡色違');
 assert.equal(prependNote(b+'\n老客人',b),b+'\n老客人','不重複加');
 assert.equal(prependNote('',b),b);assert.equal(prependNote(null,b),b);
 assert.throws(()=>prependNote('字'.repeat(480),b),/超過 500 字/);
 assert.equal(channelLabel('instagram'),'Instagram');assert.equal(channelLabel('???'),'尚未確認');
});
test('LINE 自訂名稱建議、篩選、排序、訂單編號判斷',()=>{
 assert.equal(lineFriendName('M000001',{line_original_name:'小明🐱',line_name:'Ming'}),'M000001｜小明🐱');
 assert.equal(lineFriendName('M000002',{line_name:'阿華',admin_nickname:'華哥'}),'M000002｜華哥');
 assert.equal(lineFriendName(null,{line_name:'x'}),'');
 const rows=withRoster([{user_id:'a',paid_orders:2,created_at:'2026-01-01'},{user_id:'b',paid_orders:0,created_at:'2026-02-01'},{user_id:'c',paid_orders:1,created_at:'2026-03-01'}],
  [{user_id:'a',primary_channel:'official_line',verify_status:'manual_verified',last_sign_in_at:'2026-12-01'},{user_id:'b',primary_channel:'unconfirmed',last_sign_in_at:'2026-12-10'},{user_id:'c',primary_channel:'official_line',verify_status:'unverified',last_order_at:'2026-12-15'}]);
 const ids=x=>x.map(r=>r.user_id).join('');
 assert.equal(ids(filterMembers(rows,'bought')),'ac');assert.equal(ids(filterMembers(rows,'unbought')),'b');assert.equal(ids(filterMembers(rows,'repeat')),'a');
 assert.equal(ids(filterMembers(rows,'line_verified')),'a');assert.equal(ids(filterMembers(rows,'unconfirmed')),'b');assert.equal(ids(filterMembers(rows,'all')),'abc');
 assert.equal(ids(sortMembersOwner(rows,'login')),'bac');assert.equal(ids(sortMembersOwner(rows,'action')),'cba');assert.equal(ids(sortMembersOwner(rows,'count')),'acb');
 assert.equal(ids(sortMembersOwner(rows,'joined')),'cba','原本的排序照舊');
 assert.equal(lastAction({created_at:'2026-01-01',last_sign_in_at:null,last_order_at:'2026-02-01'}),Date.parse('2026-02-01'));
 assert.ok(isOrderCodeQuery('WJ-1217-AB2C'));assert.ok(isOrderCodeQuery(' wj-1217-ab2c '));assert.ok(!isOrderCodeQuery('WJ-1217'));assert.ok(!isOrderCodeQuery('M000001'));
 assert.deepEqual(withRoster([{user_id:'a'}],null),[{user_id:'a'}]);
});
import {memberMatches} from '../member-roster.mjs';
test('Jacky 本人的搜尋：LINE 原始／自訂名稱、備註、M 編號都找得到；不分大小寫',()=>{
 const m={line_name:'Amy',email:'amy@x.test',line_original_name:'Bobby原名',line_custom_name:'M000002｜阿伯',admin_note:'喜歡色違',member_code:'M000002'};
 for(const q of ['bobby原名','阿伯','色違','AMY@X','m2','M000002',''])assert.ok(memberMatches(m,q),q);
 for(const q of ['M3','不存在'])assert.ok(!memberMatches(m,q),q);
});

test('LINE ID 長得像會員編號（a1234、m18）也搜得到；編號比對照舊',()=>{
 const m={member_code:'M000002',line_id:'a1234'};for(const q of ['a1234','A1234','M2'])assert.ok(memberMatches(m,q),q);for(const q of ['a12345','M3'])assert.ok(!memberMatches(m,q),q);
 assert.ok(memberMatches({member_code:'M000005',line_id:'m18amy'},'m18'));
});
