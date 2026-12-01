# 開放會員註冊前的權限檢查（authenticated）

2026-12-01。開放客人註冊後，任何人都能取得 `authenticated` 身分，所以凡是開放給 `authenticated` 的資料表與函式，都要確認只有管理員或本人能用。

## 正式專案（唯讀查詢，未做任何修改）

以 `pg_class`、`pg_policies`、`has_table_privilege`、`has_function_privilege` 查詢權限設定，不讀任何業務資料。

**資料表（22 張）**：全部開啟 RLS。除 `admin_profiles`（只能讀自己那一列）外，所有 policy 都是 `private.is_store_admin()`。一般會員查詢結果為 0 筆。

**`authenticated` 可執行的函式**

| 函式 | 結論 |
|---|---|
| `private.admin_*`、`private.app_backup_document`、`public.admin_analytics_report`、`public.admin_crm_import_threads`、`public.store_admin_status` | 函式內檢查 `is_store_admin()` |
| `public.admin_adjust_inventory`、`admin_background_catalog`、`admin_backup_document`、`admin_business_query`、`admin_complete_order_and_deduct_stock`、`admin_data_io`、`admin_job_control`、`admin_receive_purchase_batch`、`admin_record_order_stock_return`、`admin_save_catalog_product`、`admin_store_operation` | 一行轉呼叫對應的 `private.*`（已檢查管理員），本身不是 security definer |
| `storefront_catalog`、`background_catalog_overrides`、`private.background_catalog_public`、`track_store_event`、`track_background_event`、`backup_health` | 刻意公開（匿名也可用），只回公開欄位 |
| `private.check_customer_profile`、`default_first_stocked_at`、`record_first_product_publication` | 觸發器函式，無法直接呼叫 |

Storage：`app-backups` 只有管理員可讀。

**結論：沒有發現只檢查「有登入」卻沒檢查管理員的入口。**

## 這次新增的會員相關權限

| 物件 | 權限 |
|---|---|
| `public.customer_accounts` | 會員只能讀自己那一列，只能改 `line_id`、`line_name`、`fb_name`；`must_change_password` 與 `email` 改不到；不能新增；匿名完全不能讀 |
| `public.admin_members` | 管理員 |
| `public.self_checkout`、`public.member_password_mark` | 只給 `service_role`（Edge Function 驗證身分後才呼叫） |

## 後台頁面

非管理員在後台登入：顯示「此帳號尚未獲得管理員權限」並登出。重新整理時若恢復的是非管理員的登入，也會清空畫面並登出（本次補上）。

## 自動檢查

`tests/authenticated-audit.test.mjs`：repo 裡所有開放給 `authenticated` 的函式必須在已審查清單內；管理函式必須檢查管理員；後台頁面必須登出非管理員。上線前可再用 `supabase/review/self-checkout-rls-check.sql`（唯讀）在正式環境核對一次。
