-- 會員下單聯絡資料「伺服器端鎖定」（Jacky 12/06）。正式套用：migration member_contact_lock_20261206。canonical 在 supabase/review/self-checkout.sql。
-- 結帳頁已把會員的聯絡欄位設成唯讀（#111），但伺服器原本照網頁送來的 line_id／line_name／email／fb_name 存訂單，繞過畫面就能改。
-- 這裡改成：會員下單（create）時，聯絡資料一律以 customer_accounts 為準，網頁送來的不採用；備註照舊用客人填的。舊訂單不動。
do $patch$
declare src text;
 g text:=$g$  if account.suspended_at is not null and p_action not in('config','throttle') then raise sqlstate 'PT403' using message='Account suspended';end if;$g$;
begin
 src:=pg_get_functiondef('private.self_checkout(text,jsonb,text)'::regprocedure);
 if position('member-contact-lock.sql' in src)=0 then
  if position(g in src)=0 then raise exception 'self_checkout anchor not found';end if;
  src:=replace(src,g,g||$a$
  -- 伺服器端鎖定（member-contact-lock.sql，Jacky 12/06）：會員下單的聯絡資料一律用會員帳號，不採用網頁送來的。
  if p_action='create' then p_payload:=p_payload||jsonb_build_object('line_id',coalesce(account.line_id,''),'line_name',account.line_name,'email',account.email,'fb_name',coalesce(account.fb_name,''));end if;$a$);
  execute src;
 end if;
end $patch$;
