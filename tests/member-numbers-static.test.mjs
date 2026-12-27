// 會員中心 A／T／M 編號 SQL 草稿的靜態檢查（不執行任何 SQL）。第九階段禁止本機 SQL 時，用這個先擋住結構性錯誤。
import test from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';
const read=f=>readFile(new URL('../'+f,import.meta.url),'utf8');
const code=s=>s.split('\n').map(l=>l.replace(/--.*$/,'')).join('\n');

test('A／T／M：三軌獨立序號、前綴固定、預設順序 A→T→M、Jacky 排第一',async()=>{
 const s=code(await read('supabase/review/member-numbers.sql'));
 for(const x of ['a','t','m'])assert.match(s,new RegExp(`create sequence if not exists private\\.member_no_seq_${x} as bigint minvalue 1`));
 assert.match(s,/prefix text not null check\(prefix in\('A','T','M'\)\)/);
 assert.match(s,/primary key\(prefix,member_no\)/,'同一軌號碼唯一');
 assert.match(s,/create unique index if not exists member_numbers_active on private\.member_numbers\(user_id\) where retired_at is null/,'一個帳號同時只有一個有效號碼');
 assert.match(s,/when 'admin' then 'A' when 'test' then 'T' when 'customer' then 'M'/);
 assert.match(s,/unnest\(array\['A','T','M'\]\)/,'補號依 A→T→M');
 assert.match(s,/order by exists\(select 1 from private\.store_owner o where o\.user_id=pool\.user_id\) desc,joined,user_id/,'Jacky 排 A000001，其餘依註冊時間再依 UID');
 assert.match(s,/pg_advisory_xact_lock\(hashtextextended\('member_number:'/,'同一帳號配號加鎖');
 assert.match(s,/lpad\(p_no::text,greatest\(6,length\(p_no::text\)\),'0'\)/,'超過 999999 自動加長');
});

test('永久與不重用：守門 trigger、作廢原因只有 deleted／reclassified、刪帳號改 null 不刪號',async()=>{
 const s=code(await read('supabase/review/member-numbers.sql'));
 for(const m of ['member numbers are permanent','member number cannot change','member number cannot move to another account','retired member number cannot be reused'])assert.ok(s.includes(m),m);
 assert.match(s,/retired_reason in\('deleted','reclassified'\)/);
 assert.match(s,/user_id uuid references auth\.users\(id\) on delete set null/);
 assert.match(s,/retired_reason='reclassified'/,'換分類時舊號作廢、不刪');
 assert.doesNotMatch(s,/delete from private\.member_numbers/i,'草稿本身沒有刪號');
});

test('身分與權限分開：不寫入、不刪除 admin_profiles；不用前綴或 like 判斷測試帳號',async()=>{
 const s=code(await read('supabase/review/member-numbers.sql'));
 assert.doesNotMatch(s,/(insert into|delete from|update)\s+public\.admin_profiles/i,'不碰管理權限');
 assert.doesNotMatch(s,/\b(i?like)\b|~\*?\s*'\^?test|starts_with|left\([^)]*email/i,'不用 test 前綴或模糊比對');
 assert.match(s,/cur is distinct from lower\(btrim\(coalesce\(p_email,''\)\)\)/,'測試帳號要完整 Email 相符');
 assert.match(s,/The owner stays admin/);assert.match(s,/Account still has admin permission/);
 assert.match(s,/member_identity_on_admin after insert on public\.admin_profiles/);
 assert.doesNotMatch(s,/after (update or )?delete on public\.admin_profiles/i,'移除權限不會自動把分類改成客戶');
});

test('權限：所有新物件收回 anon／authenticated；只開 owner_members；owner_members 先驗 Jacky 本人',async()=>{
 const s=code(await read('supabase/review/member-numbers.sql'));
 for(const t of ['store_owner','member_identity','internal_account_emails','member_numbers','member_number_state','owner_audit'])
  assert.match(s,new RegExp(`revoke all on table private\\.${t} from public,anon,authenticated`),t);
 const grants=[...s.matchAll(/grant execute on function ([\w.]+)/g)].map(m=>m[1]);
 assert.deepEqual(grants,['private.owner_members','public.owner_members']);
 assert.match(s,/if not private\.is_store_owner\(\) then raise insufficient_privilege/);
 assert.match(s,/auth\.uid\(\) is not null and private\.is_store_admin\(\) and exists\(select 1 from private\.store_owner/);
});

test('公開 repo：草稿與回復檔不含真實 UID／Email；回復檔涵蓋所有新物件',async()=>{
 const src=await read('supabase/review/member-numbers.sql'),rb=await read('supabase/review/member-numbers-rollback.sql');
 for(const f of [src,rb]){
  assert.doesNotMatch(f,/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i);
  assert.doesNotMatch(f.replace(/<<[^>]*>>/g,''),/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[a-z]{2,}/);
 }
 const s=code(src),r=code(rb);
 const objs=[...s.matchAll(/create (?:or replace )?(function|table|sequence) (?:if not exists )?([\w.]+)/g)].map(m=>[m[1],m[2]]);
 assert.ok(objs.length>=20);
 for(const [k,n] of objs)assert.match(r,new RegExp(`drop ${k} if exists ${n.replace('.','\\.')}\\b`),`${k} ${n}`);
 for(const t of [...s.matchAll(/create trigger (\w+)/g)].map(m=>m[1]).filter(t=>t!=='member_numbers_guard'))
  assert.match(r,new RegExp(`drop trigger if exists ${t}\\b`),t);
 assert.match(code(await read('supabase/review/member-overview.sql')),/private\.member_code\(m\.prefix,m\.member_no\)/,'overview 跟著用新的 member_code');
});

test('Jacky 專用資料不經 audit_logs 外流：編號、分類、聯絡管道的紀錄只寫 private.owner_audit；後台備份不含這些表',async()=>{
 for(const f of ['member-numbers.sql','member-contacts.sql','member-overview.sql']){
  const s=code(await read('supabase/review/'+f));
  assert.doesNotMatch(s,/insert into public\.audit_logs/i,f+' 不寫 audit_logs（兩位管理員都讀得到，也會進備份）');
 }
 assert.match(code(await read('supabase/review/member-contacts.sql')),/insert into private\.owner_audit/);
 const bk=code(await read('supabase/production/backup-v2.sql'));
 const tables=bk.match(/foreach t in array array\[([^\]]+)\]/)[1];
 for(const t of ['member_numbers','member_identity','internal_account_emails','store_owner','owner_audit','member_contacts'])assert.ok(!tables.includes(`'${t}'`),t+' 不在後台備份資料裡');
 const io=await read('data-io-service.mjs');
 for(const t of ['member_numbers','member_identity','owner_audit','member_contacts'])assert.ok(!io.includes(t),t+' 不在匯出／匯入表清單');
});
