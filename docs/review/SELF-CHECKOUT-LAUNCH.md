# 自助下單上線清單（PR #54）

整理日期：2026-12-02。**等 Jacky 說「上線」才開始；每一步做完核對再做下一步。**

## 正式專案現況（2026-12-02 只讀確認）
- 正式 Supabase（wlrwlqchlxehlvkyesnj）**還沒有任何自助下單的東西**：沒有 `self_checkout` 設定、會員資料表 `customer_accounts`、自助下單函式與 `payment-proofs` 儲存桶。原本的後台訂單系統（`orders` 等）已存在，自助下單建在它上面。
- Edge Function 只有 `store-maintenance`（第 4 版）。
- 排程只有 `wu-jacky-maintenance`。Discord 通知用的 `private.notification_outbox` 已存在（由 `supabase/production/maintenance.sql` 建立）。

## 上線順序

### 0. 上線前
1. 預覽站驗收：Jacky 已用 iPhone 通過付款回報（紅字、金額提醒、送出）。還沒在真手機跑完的：註冊、下單、查詢與取消、Discord 通知。
2. 選一個不忙的時段，先在後台按「加密備份與還原」下載一份完整備份。

### 1. Cloudflare Turnstile（正式網域）
- Cloudflare → Turnstile → Add widget，網域填 `wujackypokemongo.github.io`，模式 Managed。
- 記下 Site Key（公開的，之後填在後台）和 Secret Key（只存在 Supabase，不要貼到聊天）。

### 2. Supabase Edge Function Secrets（正式專案 → Edge Functions → Secrets）
| 名稱 | 值 |
|---|---|
| `CHECKOUT_ALLOWED_ORIGINS` | `https://wujackypokemongo.github.io` |
| `CHECKOUT_TURNSTILE_HOSTNAME` | `wujackypokemongo.github.io` |
| `CHECKOUT_TURNSTILE_SECRET` | 第 1 步的 Secret Key |

`SUPABASE_URL`、`SUPABASE_ANON_KEY`、`SUPABASE_SERVICE_ROLE_KEY` 平台自動提供，不用填。

### 3. Supabase Auth 設定
- Authentication → Providers → Email：關閉「Confirm email」（註冊不用收信）。
- 密碼最短長度設 8（網站也擋 8 個字元以下）。
- Site URL／Redirect URLs 加 `https://wujackypokemongo.github.io/WuJackyPokemonGo/`。

### 4. 套用 SQL（正式專案 → SQL Editor，依序）
1. `supabase/review/self-checkout.sql`：一次貼上執行，單一交易。建立訂單、會員、付款回報、截圖儲存桶、權限與 RLS。開關預設 `enabled=false`，套完網站還不會開放下單。
2. `supabase/review/self-checkout-cron.sql`：每 5 分鐘檢查一次，取消下單滿 2 小時仍未回報付款的訂單（1 小時內付清、2 小時內回報）。
3. `supabase/review/self-checkout-rls-check.sql`：只讀，列出 RLS、政策與權限；確認每張表 `rls_enabled` 都是 true，結果截圖給 Claude 核對。

**不要在正式專案跑** `staging-*.sql`（測試專案專用：假資料與替身）。

### 5. 部署 Edge Functions（`verify_jwt=false`，函式自己驗證呼叫者）
- `self-checkout`（新）
- `members`（新：會員註冊、後台重設臨時密碼）
- `store-maintenance`（更新：自助下單的 Discord 通知文字）
- **不要部署 `backup-files`**：它是 R2 備份用的，R2 搬遷已取消。

### 6. 合併 PR #54
合併後 GitHub Pages 自動部署。開關還是關著，客人看到的是「自助下單尚未開放」。

### 7. 後台設定（Jacky 自己填，不經過聊天）
後台 → 費率與排程 → 自助下單：
- 填 Turnstile Site Key。
- 填台幣轉帳、無卡存款的銀行資料；確認 8591 費率（6%、最低 NT$6）與 LINE Pay 資料。
- 看「上線前檢查清單」全部打勾。
- 想收 Discord 通知就勾 `discord_notify`（用現有的 Discord webhook）。

### 8. 開放前自測
1. 開關打開前，先用自己的帳號在正式站走一次：註冊 → 下單 → 付款回報（上傳截圖）→ 後台看到訂單與截圖 → 取消。
2. 沒問題再打開 `enabled`。

## 出問題時
- 先把後台自助下單開關關掉（`enabled=false`），客人會改成看到用 LINE 聯絡。
- 網站讀不到 Supabase 時本來就會自動暫停下單、改顯示 LINE。
