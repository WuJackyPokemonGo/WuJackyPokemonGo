-- 客人回報付款後，後台的舊畫面不能直接取消（2026-12-27 草稿，尚未在測試或正式環境執行；需 Jacky 授權）。
-- 問題：客人回報付款時沒有更新訂單的版本時間（orders.updated_at）。店主開著回報前的畫面按「取消訂單」，
--   版本時間看起來沒變，取消會成功，訂單變成「已取消」而且「已回報付款」。
-- 做法：回報成立時一併更新 orders.updated_at。後台所有動作本來就會比對版本時間，舊畫面送來的會收到 PT409（資料已被修改）；
--   店主重新打開訂單、看過回報後，版本時間是新的，仍然可以取消或確認收款。
--   只在 self_checkout 的回報段落加一行。admin_checkout、權限、通知、庫存保留、期限都不變；重複送同一份回報不會再更新。
-- 新舊後台都能用：舊後台收到 PT409 會顯示「資料已被其他裝置修改，請關閉視窗並重新載入」；新後台會直接帶到最新的付款回報。
-- 副作用：店主開著回報前的畫面按「確認收款」也會被擋一次，重新打開就能按。
-- 順序：放在 checkout-notify-isolation.sql、checkout-safety-f1-f3-f4-f5.sql 之後。和其他草稿先後不影響。可重跑。
-- 回復：supabase/review/checkout-report-version-rollback.sql。
begin;
set local lock_timeout='5s';
do $patch$
declare src text;
 a text:=$a$  perform private.checkout_notify('checkout_payment_report',oid);$a$;
 b text:=$b$  update public.orders set updated_at=clock_timestamp() where id=oid; -- checkout-report-version：回報算一次修改，舊畫面不能直接取消
$b$;
begin
 src:=pg_get_functiondef('private.self_checkout(text,jsonb,text)'::regprocedure);
 if position('-- checkout-report-version' in src)=0 then
  if (length(src)-length(replace(src,a,'')))/length(a)<>1 then raise exception 'checkout-report-version: report anchor not found in self_checkout';end if;
  execute replace(src,a,b||a);
 end if;
end $patch$;
commit;
