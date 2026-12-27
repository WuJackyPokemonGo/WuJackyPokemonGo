# 自助下單預覽站（測試專案）設定步驟

> 目的：把 `self-checkout/20261201` 分支放到一個**只連測試專案**的預覽網址，讓 Jacky 用 iPhone 從頭走一次。
> 這份文件只是說明。**Claude 不會自己發布、不會填任何金鑰、不會動正式 Supabase。**
> 預覽站要公開或分享給任何人之前，都要先經過 Jacky 同意。

## 0. 目前狀態（2026-12-01，Claude 已在測試專案完成）

| 項目 | 狀態 |
|---|---|
| 測試專案 `wujacky-staging`（`qhebuuydevjgpjhqeoxm`） | 額度已恢復，可以使用 |
| 資料庫 | **已套用**：`staging-base.sql` → `self-checkout.sql`（分 3 段）→ `staging-extra.sql` → `self-checkout-cron.sql` → `staging-discord.sql` → `staging-admin-orders.sql`。28 個函式內容與 repo 逐一比對相同 |
| Edge Functions | **已部署**：`self-checkout`、`members`、`store-maintenance`（`verify_jwt=false`，函式自己驗證呼叫者） |
| 假資料 | 3 件測試商品（NT$80／120／350）、假銀行資料（000／0000012345）、8591 已開（6%、最低 6 元）、LINE Pay 預設 pkft4567／威；另有 3 筆測試訂單 |
| 安全檢查 | Supabase 安全建議只剩「有開 RLS 但沒有規則」的提示（等於全部擋掉，是刻意的） |
| 網址切換 | `site-config.mjs`：只有 `wujackypokemongo.github.io` 連正式專案，`*.pages.dev`／`localhost` 都連測試專案 |

**正式專案完全沒動。** `maintenance.sql` 寫死正式網址，所以測試專案改用只處理 Discord 通知的 `staging-discord.sql`（同一套 store-maintenance 程式與 Vault 名稱）。

## 1. Jacky 要做的事（金鑰都自己填，不要貼到聊天）

### 1-1 Auth（Authentication → Sign In / Providers → Email）
- **Confirm email：關閉**。現在是開著的，不關的話註冊會卡在寄驗證信（Supabase 內建寄信只寄給團隊成員）。

### 1-2 測試管理員
1. Authentication → Users → Add user：用你自己的 Email（可用 Gmail 的 `+test` 別名），勾 Auto Confirm，密碼自己設。
2. SQL Editor 執行（把 Email 換成剛剛那個）：
```sql
insert into public.admin_profiles(user_id) select id from auth.users where email='你的測試管理員 Email';
```

### 1-3 Turnstile（Cloudflare → Turnstile → Add widget）
- 網域只填預覽站網域（例如 `wujacky-preview.pages.dev`），模式 Managed。
- **Site Key**：之後在預覽站後台「自助下單設定」填（公開值）。
- **Secret Key**：只填在 Supabase，見下一步。不要用 Cloudflare 官方測試金鑰。

### 1-4 Edge Function Secrets（Supabase → Edge Functions → Secrets）
| 名稱 | 要填的值 |
|---|---|
| `CHECKOUT_ALLOWED_ORIGINS` | 預覽站網址，例如 `https://wujacky-preview.pages.dev`（不要結尾斜線） |
| `CHECKOUT_TURNSTILE_SECRET` | Turnstile 的 Secret Key |
| `CHECKOUT_TURNSTILE_HOSTNAME` | 預覽站主機名稱，例如 `wujacky-preview.pages.dev` |

沒填 `CHECKOUT_ALLOWED_ORIGINS` 前，所有下單／會員函式呼叫都會回 403（已實測）。

**12/02 修正（ERR_FAILED）**：原本函式要求網址「一字不差」，多一個結尾斜線、空白或大寫就會被擋（瀏覽器顯示 `net::ERR_FAILED`，下單頁顯示暫停）。現在會自動忽略空白、結尾斜線與大小寫，也支援 `*.` 開頭代表「任何一層子網域」。
- 建議 `CHECKOUT_ALLOWED_ORIGINS` 填：`https://wujacky-preview.pages.dev,https://*.wujacky-preview.pages.dev`（後者讓每次提交的預覽網址，例如 `https://74a1215a.wujacky-preview.pages.dev`，也能用）。
- 建議 `CHECKOUT_TURNSTILE_HOSTNAME` 填：`wujacky-preview.pages.dev,*.wujacky-preview.pages.dev`。
- 目前填的值已能讓固定網址 `https://wujacky-preview.pages.dev` 使用；每次提交的網址要加上面的 `*.` 那一項才行。

### 1-5 Discord（要測再做）
SQL Editor 執行（網址只貼在 SQL Editor，不要貼到聊天）：
```sql
select vault.create_secret('你的 Discord webhook 網址','wj_discord_webhook');
update public.app_settings set value=jsonb_set(value,'{discord_enabled}','true') where key='jobs';
update public.app_settings set value=jsonb_set(value,'{discord_notify}','true') where key='self_checkout';
```
之後新訂單／付款回報／8591 待開提醒會在 5 分鐘內送到 Discord。測試專案後台的「費率與排程 → 自動備份與通知」表單用的是正式站才有的備份系統，在測試專案不能用，所以改用上面的 SQL。

## 2. 測試專案的限制（請先知道）

- 測試專案只有自助下單需要的資料表，沒有正式站後台其他功能（進貨、財務、備份、分析）。預覽站的 `admin.html` 會出現這些區塊的錯誤，屬正常。
- **後台「開啟訂單」詳情：已可用**（`staging-admin-orders.sql`，測試專用替身）。可做：看付款截圖（5 分鐘連結）、「已開專屬賣場」、變更狀態到「待付款」、「記錄一筆收款」、「已核對收款與成本，標記待人工交付」、「完成交付並扣庫存」、「取消」。其他按鈕（退款、更正費用、退回入庫、編輯品項、採購）在測試專案會顯示「Only the self-checkout order actions are available on the test project」，屬正常。

## 3. 店家設定（預覽站後台 → 分頁「費率與排程」→「自助下單設定」）

- 填 Turnstile Site Key 後按儲存。其他設定（假銀行資料、8591、LINE Pay）已預先填好，可以照需要改。

## 4. Cloudflare Pages

1. Cloudflare → Workers & Pages → Create → Pages → 連接 GitHub repo。
2. Production branch 設成 `self-checkout/20261201`。
3. Build command：**留空**。輸出目錄（Build output directory）：`/`。這是靜態網站，打包好的檔案已經在 repo 裡。
4. Settings → Builds → Preview deployments 設成 **None**，避免其他分支也被自動發布。
5. 部署完成後，記下 `*.pages.dev` 網址，回 1-3、1-4 用這個網域建 Turnstile 並填 `CHECKOUT_ALLOWED_ORIGINS`、`CHECKOUT_TURNSTILE_HOSTNAME`。
6. 要限制只有自己看得到，可以在 Pages 開 Cloudflare Access（免費額度內）。

正式站 GitHub Pages 完全不受影響：網址不同，連的也是不同專案。

## 5. iPhone 驗收清單

用 Safari 開預覽網址，螢幕寬度 390；另外用小螢幕或縮放各看一次 320 和 360。

1. **註冊**：`account.html` → 註冊，填 Email、密碼、LINE 名稱、LINE ID。應該直接登入，不用收信。
2. **下單**：商店加 2 樣商品到購物車 → 結帳 → 確認聯絡資料已經自動帶入 → 選台灣付款方式 → 打開「海外付款」區塊看看 → 勾選條款 → 完成驗證 → 下單。畫面要顯示 `WJ-MMDD-XXXX` 訂單編號和付款資訊。
3. **上傳截圖**：在同一頁填金額、末五碼、時間，按「現在」，選 1–3 張截圖（用 iPhone 相簿的照片；HEIC 會先自動轉檔）→ 送出。
4. **我的訂單**：`account.html` 要看得到這張訂單，狀態是「已回報付款，等待核對」。
5. **後台核對**：電腦或手機開預覽站的 `admin.html`，用測試管理員登入 → 分頁「訂單管理」→「自助下單訂單」→ 按「讀取自助訂單」→ 點開訂單 → 看得到截圖 → 標記已付款。
6. **回到手機**：「我的訂單」狀態要變成已付款。
7. **重設臨時密碼**：後台分頁「客人名單」→「網站會員」→ 按「讀取會員」→ 找到剛才的帳號 → 「重設臨時密碼」。臨時密碼只顯示一次，關掉就看不到。
8. **手機用臨時密碼登入**：應該被要求先改密碼，改完才看得到訂單。
9. **逾時取消**：再下一張單，不付款也不回報。下單滿 1 小時後不能再付款、仍可回報；滿 2 小時（最多再晚 5 分鐘）才自動取消，庫存要回補。
10. **A/B 隔離**：再註冊一個帳號 B，B 的「我的訂單」看不到 A 的訂單。
11. **320 px 寬度**：用最小寬度（iPhone SE 第一代，或 Safari 放大到同等寬度）看下單頁、會員頁、付款回報區：每個按鈕的文字要完整，不截字、不換成兩行擠在一起、不和旁邊按鈕重疊，畫面不能左右捲動。
12. **海外付款只能聯繫**：在下單頁打開「其他地區付款（需先聯繫）」區塊，點任一種海外付款方式：應該出現「請先聯繫我們」說明和綠色官方 LINE 按鈕，「送出訂單」按鈕變成不能按，訂單送不出去（伺服器也會拒收，已有自動測試）。
13. **8591**：後台「自助下單設定」勾「開放 8591」→ 下單選 8591，「No.」後面填英文或符號要被擋下，只填數字才送得出。送出後要看到「已收到訂單！Wu Jacky 會在 12 小時內…」，沒有銀行資料、沒有付款回報表；後台「待開賣場」有這張單和會員編號。按「已開專屬賣場」→ 跳出可複製的 LINE 訊息 →「我的訂單」變成「已開專屬賣場（保留至 MM/DD HH:mm）」。另外核對：商品小計 NT$ 350 時，8591 手續費 NT$ 22、8591 應付金額 NT$ 372；會員編號填 5 位數要跳「這個編號是 5 位數…」，按「確認無誤，送出」才送出，後台詳情顯示「編號位數異常，請核對」。
14. **LINE Pay**：選 LINE Pay 時要看到「LINE Pay 由朋友代收。請先加 LINE ID：pkft4567（名稱：威）…」；在後台改代收人後重新整理下單頁，文字要跟著變；不附截圖送不出回報。

每一步截圖保存。發現問題時，記下步驟編號和截圖再回報。

## 6. 收尾

- 測完後可以把 Pages 專案暫停或刪除，測試專案的假資料也可以留著下次用。
- 要上正式站是另一件事：要套 SQL 到正式專案、部署函式、填正式金鑰、改 Auth 設定，**每一步都要 Jacky 另外同意**。
