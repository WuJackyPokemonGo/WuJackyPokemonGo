// 把 canonical self-checkout.sql 退回較舊的版本，模擬正式站套用修補檔之前的樣子（給修補檔測試用）。
import assert from 'node:assert/strict';
const cut=(src,start,end,keepEnd=true)=>{const s=src.indexOf(start),e=src.indexOf(end,s+start.length);assert.ok(s>=0&&e>s,start.slice(0,40));assert.equal(src.split(start).length,2);return src.slice(0,s)+src.slice(keepEnd?e:e+end.length)};
// 退回 member-profile-changes.sql 之前（客人改資料提醒）。
export function withoutChanges(now){let old=now;
 old=cut(old,'-- 客人自己改資料的提醒（member-profile-changes.sql','for each row execute function private.member_profile_track();\n',false);
 old=cut(old,"   'unseen_changes',(select","\n",false);
 old=cut(old," -- 客人改資料紀錄（member-profile-changes.sql"," -- 後台編輯會員（member-admin-edit.sql");
 return old}
// 退回 member-admin-edit.sql 之前（後台編輯會員）。要先退掉之後的版本。
export function withoutEdit(now){let old=withoutChanges(now);
 old=cut(old,'-- 後台備註名／備註（member-admin-edit.sql，Jacky 12/11）：客人看不到','revoke all on table private.member_admin_notes from public,anon,authenticated;\n',false);
 old=cut(old,"   'admin_nickname',n.nickname","\n",false);
 old=cut(old,"  -- 後台備註名／備註（member-admin-edit.sql，Jacky 12/11）：只有後台看得到","left join private.member_admin_notes n on n.user_id=a.user_id\n",false);
 old=old.replace("\n   or a.fb_name ilike '%'||(p_payload->>'q')||'%' or n.nickname ilike '%'||(p_payload->>'q')||'%' or n.note ilike '%'||(p_payload->>'q')||'%';",";");
 old=cut(old," -- 後台編輯會員（member-admin-edit.sql"," raise invalid_parameter_value using message='Unknown member action';");
 return old}
