# CRM 上線清單（PR #57）

整理日期：2026-12-02。**等 Jacky 說「上線」才開始。** 這次上線不用部署 Edge Function，也不用改 Auth 或 Secrets。

## 正式專案現況（2026-12-02 只讀確認）
- 已有：`customer_profiles`、`customer_history_purchases`、`crm_identities`、`crm_inquiries`、`crm_followups`、`crm_tags`、`crm_import_batches`（現在後台「客人名單」與 C4、C5 在用）。
- 還沒有：`crm_cases`、`crm_deals`、`crm_stock_waits`、`crm_settings`、`crm_customer_meta`、`crm_tasks`，以及匯入函式 `admin_crm_import_suggestions`、`admin_crm_import_tasks`。

## 上線順序

### 1. 備份
後台 →「客人名單」→「備份客人資料」，存到私人雲端。客人資料不在每日系統備份裡。

### 2. 套用 SQL（正式專案 → SQL Editor）
- 檔案：`supabase/review/crm-features.sql`。
- 檔案本身沒有 `begin;`／`commit;`。貼上時請在最前面加一行 `begin;`、最後加一行 `commit;`，中途出錯就整份不生效。
- 內容：新增上面 6 張表與 2 個匯入函式；全部開啟 RLS，只有管理員（`private.is_store_admin()`）能讀寫；`anon` 一律沒有權限。可重複套用。
- 不會改到現有的客人、詢價、訂單、庫存資料。

### 3. 套用後檢查（只讀）
```sql
select c.relname, c.relrowsecurity
from pg_class c join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public'
  and c.relname in ('crm_cases','crm_deals','crm_stock_waits','crm_settings','crm_customer_meta','crm_tasks')
order by 1;
```
6 列，第二欄都要是 true。

### 4. 合併 PR #57
合併後 GitHub Pages 自動部署，後台「客人名單」下方出現 CRM 區塊。

### 5. 匯入 Threads ZIP（Jacky 在電腦上操作）
1. Threads／Instagram 下載你的資料（JSON 格式），得到 .zip。
2. 後台 →「客人名單」→ CRM 區 →「匯入 Threads 匯出檔（.zip）」，選檔案。
3. 先看預覽數字再按確認。本機試跑參考值：A 層 119 位、案件約 234 筆、成交建議約 154 筆（其中約 40 筆沒抓到金額）。
4. 再匯入一次同一個檔案，應該是新增 0、更新 0（不會重複）。

成交建議要你按「接受」才計入熟客與累計金額；沒按之前熟客人數是 0 屬正常。

### 6. 實際資料匯出檢查
1. CRM 區「更多篩選與設定」→「匯出 CRM（目前篩選，CSV）」。
2. 客人名單「匯出目前名單」。
3. 兩份 CSV 都打開檢查：
   - 聯絡管道只有平台名稱，沒有帳號。
   - 摘要、備註裡的帳號、密碼、電話、Email、LINE ID、長數字都被遮蔽。
   - 預設不含勿發廣告的客人。
4. 有任何一筆漏遮，先不要分享檔案，截圖（把敏感部分塗掉）給 Claude 修。

## 出問題時
- 新表都是獨立的，不影響現有客人名單。要撤回的話，可以把 PR #57 的合併 revert 掉，資料表留著不會有影響。
