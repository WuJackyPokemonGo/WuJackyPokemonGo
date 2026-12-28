# 後台「正在結帳」「正在逛」上線步驟（草稿，2026-12-29）

狀態：未執行。每一步都要 Jacky 同意後才做。先完成 #251 首頁加速，再做這裡的步驟。

先套 SQL，再上網站。順序顛倒也不會影響結帳：SQL 還沒套用時，後台不顯示這兩塊，結帳照常。

## 上線

每一步都看到「要看到」的結果才做下一步；不符就停，把結果拿回來比對。SQL 在 Supabase 的 SQL Editor 執行。

1. 跑 `supabase/review/active-checkout-precheck.sql`（只讀）。要看到：每一列 ok 都是 true。
2. 執行 `supabase/review/active-checkout.sql`。要看到：沒有錯誤。再跑下面這句，三欄都要是 true：

```sql
select to_regclass('private.active_checkout') is not null as "表", to_regprocedure('public.checkout_presence(text,uuid)') is not null as "回報", to_regprocedure('public.admin_active_checkout()') is not null as "清單";
```

3. 跑 `supabase/review/active-visitors-precheck.sql`（只讀）。要看到：每一列 ok 都是 true，統計函式的原文寫「出現 1 次」。
4. 執行 `supabase/review/active-visitors.sql`。要看到：沒有錯誤。再跑下面這句，次數要是 1，表要是 true：

```sql
select (length(d)-length(replace(d,'touch_active_visitor','')))/length('touch_active_visitor') as "次數", to_regclass('private.active_visitors') is not null as "表" from (select pg_get_functiondef('private.track_store_event(text,uuid,uuid,uuid,text)'::regprocedure) d) x;
```

5. 確認匿名統計還在記。開首頁後跑下面這句，隔幾分鐘有人瀏覽後再跑一次，數字要增加：

```sql
select coalesce(sum(count),0) as "今天的統計事件" from private.analytics_counts where day=(now() at time zone 'Asia/Taipei')::date;
```

6. 合併 PR，等網站部署完成。
7. 實際確認：
   - 用會員帳號打開結帳頁（不用下單），後台今日總覽按「重新整理」，要看到那位會員和「看購物車」。
   - 離開結帳頁再按「重新整理」，那位會員要消失；直接關掉分頁的話最多等 5 分鐘。
   - 「正在逛」要顯示「最近 5 分鐘有動作：約 N 人」。
   - 後台開啟商品編輯、改售價但不儲存：有人在結帳或有未付款訂單時，要看到提醒。關掉視窗，不要儲存。
   - 訪客打開商店和結帳頁，照常能用。

有 pg_cron 的話，會多兩個每 15 分鐘的清除排程。確認：

```sql
select jobname, schedule from cron.job where jobname like 'wj-active-%' order by 1;
```

## 退回

只有網站有問題：退回網站的 PR 就好，SQL 可以留著，不影響舊網站。

SQL 也要退回時，和套用的順序相反：

1. 執行 `supabase/review/active-visitors-rollback.sql`。確認統計函式已改回原樣，次數要是 0：

```sql
select (length(d)-length(replace(d,'touch_active_visitor','')))/length('touch_active_visitor') as "次數" from (select pg_get_functiondef('private.track_store_event(text,uuid,uuid,uuid,text)'::regprocedure) d) x;
```

2. 執行 `supabase/review/active-checkout-rollback.sql`。確認兩張表都不在了，兩欄都要是 true：

```sql
select to_regclass('private.active_visitors') is null as "正在逛已移除", to_regclass('private.active_checkout') is null as "正在結帳已移除";
```

3. 再跑上線第 5 步那句，確認統計仍在增加。

網站不用一起退：後台會自己收起這兩塊，結帳頁問一次沒有這個功能就停。訂單、折扣、統計數字都不受影響；移除的只有最近幾分鐘的暫時紀錄。

## 之後要注意

- 重跑 `supabase/production/analytics.sql` 會蓋掉「正在逛」加的那一句，之後要再執行一次 `active-visitors.sql`，否則人數會一直是約 0 人。

## 隱私說明草稿（還沒放進網站，文字要 Jacky 確認）

接在首頁頁尾現有的「隱私說明」後面：

> 登入會員打開結帳頁時，我們會暫時記錄你的結帳步驟和最後動作時間，方便店家避免在你結帳時更改價格或收款資料；離開或完成下單就移除，沒有收到離開通知時，約 5 分鐘後不再顯示，並於之後自動刪除，不保留歷史紀錄。
>
> 我們也會用匿名統計估算最近 5 分鐘約有多少人在逛，不會知道是誰，停用匿名統計後就不會計入。
