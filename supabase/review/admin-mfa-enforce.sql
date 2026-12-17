-- 後台雙重驗證強制（資安掃描 12/17，Jacky 同意）：管理員要用「密碼＋驗證碼」登入（aal2），資料庫才認是管理員。
-- 只有密碼的登入（aal1）看不到訂單、客人資料，也不能改任何東西；backup-files 也走這個檢查。
-- members Edge Function（重設會員密碼、停權）另外在 worker.mjs 擋：已設定驗證碼的帳號一定要 aal2。
--
-- ‼ 套用順序：先部署後台（有「雙重驗證」按鈕的版本）和 members Edge Function，兩位管理員都在後台設定完成，最後才套用這個檔案。
-- 還有管理員沒設定好驗證碼時，這個檔案會直接報錯、什麼都不改（避免把管理員鎖在外面）。
-- 可重跑。正式庫還沒套用。
-- 還原（緊急時）：create or replace function private.is_store_admin() returns boolean language sql stable security definer
--   set search_path='' as $$ select exists(select 1 from public.admin_profiles ap where ap.user_id=(select auth.uid())); $$;
do $patch$
begin
 if not exists(select 1 from public.admin_profiles) then raise exception 'admin-mfa-enforce: no store admins found';end if;
 if exists(select 1 from public.admin_profiles ap where not exists(
   select 1 from auth.mfa_factors f where f.user_id=ap.user_id and f.factor_type::text='totp' and f.status::text='verified')) then
  raise exception 'admin-mfa-enforce: every store admin must finish two-step verification (TOTP) in the admin page first; nothing changed';
 end if;
 execute $sql$create or replace function private.is_store_admin() returns boolean language sql stable security definer set search_path='' as $f$
  -- 管理員一定要輸入過驗證碼（aal2）。admin-mfa-enforce.sql
  select coalesce((select auth.jwt()->>'aal'),'')='aal2' and exists (
    select 1
    from public.admin_profiles ap
    where ap.user_id = (select auth.uid())
  );
$f$$sql$;
end $patch$;
