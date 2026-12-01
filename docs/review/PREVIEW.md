# 自助下單預覽站（測試專案）設定步驟

> 目的：把 `self-checkout/20261201` 分支放到一個**只連測試專案**的預覽網址，讓 Jacky 用 iPhone 從頭走一次。
> 這份文件只是說明。**Claude 不會自己發布、不會填任何金鑰、不會動正式 Supabase。**
> 預覽站要公開或分享給任何人之前，都要先經過 Jacky 同意。

## 0. 先決條件

| 項目 | 狀態 | 備註 |
|---|---|---|
| 測試專案 `wujacky-staging`（`qhebuuydevjgpjhqeoxm`） | 已建立 | 和正式站在同一個組織，**流量額度（egress）用完時兩個專案會一起被擋**，要等額度重置 |
| 只用假資料 | 必須 | 不要從正式專案複製任何資料、金鑰或客人資料 |
| 網址自動切換 | 已完成（`site-config.mjs`） | 只有 `wujackypokemongo.github.io` 會連正式專案；其他網域（`*.pages.dev`、`localhost` 等）都連測試專案 |

網址切換已用瀏覽器實測：同一份檔案放在 `wujackypokemongo.github.io` 只呼叫正式專案，放在 `wujacky-preview.pages.dev` 只呼叫測試專案。

## 1. 測試專案資料庫（Supabase 管理介面 → SQL Editor，依序執行）

1. `supabase/review/staging-base.sql`：建立和正式站相同結構的空表，以及假商品。
2. `supabase/review/self-checkout.sql`：自助下單、會員、付款截圖、Discord 通知。
3. `supabase/review/self-checkout-cron.sql`：每 5 分鐘取消逾時未付款的訂單（顧客查詢時也會即時檢查）。
4. `supabase/review/self-checkout-rls-check.sql`：只讀檢查，結果應該全部是空的或符合預期。

`staging-base.sql` 第 6 行有一筆假的管理員 id。請改成步驟 2 建立的**你自己的測試管理員帳號 id**，或執行完以後再補一筆：

```sql
insert into public.admin_profiles(user_id) values('<測試管理員的 user id>');
```

## 2. 測試專案 Auth 設定（Authentication → Providers / Sign In）

- Email 登入：開啟。
- **Confirm email：關閉**（照決定，不寄驗證信）。
- 建一個測試管理員帳號（Authentication → Users → Add user），密碼你自己設，不要貼到對話裡。

## 3. Edge Functions（部署到測試專案）

需要部署 `self-checkout` 和 `members`。要測 Discord 通知時，再加 `store-maintenance`。

Secrets（Edge Functions → Secrets）**由 Jacky 自己填**：

| 名稱 | 值 |
|---|---|
| `CHECKOUT_ALLOWED_ORIGINS` | 預覽網址，例如 `https://wujacky-preview.pages.dev`（不要加結尾斜線；多個用逗號分隔） |
| `CHECKOUT_TURNSTILE_SECRET` | Turnstile 的 Secret Key |
| `CHECKOUT_TURNSTILE_HOSTNAME` | 預覽網址的主機名稱，例如 `wujacky-preview.pages.dev` |

`SUPABASE_URL`、`SUPABASE_SERVICE_ROLE_KEY`、`SUPABASE_ANON_KEY` 平台會自動提供，不用自己填。

### Turnstile 金鑰怎麼選

- **建議**：在 Cloudflare 免費建一個 Turnstile 小工具，網域只填預覽網域，拿它的 Site Key 和 Secret Key。
- Cloudflare 官方的「永遠通過」測試金鑰**不確定能不能用**。程式會檢查驗證結果裡的 `hostname` 和 `action`，而測試金鑰回傳的值可能對不上，結果會一直顯示「驗證失敗」。要用的話，先看一次函式記錄，確認回傳值。

## 4. 店家設定（預覽站後台 → 分頁「費率與排程」→「自助下單設定」）

- 填 Turnstile Site Key（這個是公開值）。
- 付款方式只填**假資料**，例如銀行代碼 `000`、帳號 `1234567890`、戶名「測試用」。
- Discord 通知預設關閉，要測再開。需要開**兩個**開關：
  1. 後台分頁「費率與排程」→「自動備份與通知」：在「Discord Webhook」欄位由你自己貼上網址（存進 Vault 的 `wj_discord_webhook`，之後不會再顯示），勾「啟用 Discord 日報與營運提醒」。
  2. 同一分頁往下「自助下單設定」→ 按「讀取自助下單設定」→「開關」：勾「自助下單 Discord 通知」。
- 程式只從 Vault 的 `wj_discord_webhook` 讀 webhook，repo 裡沒有任何真實網址。
- 最後按「開放自助下單」。

## 5. Cloudflare Pages

1. Cloudflare → Workers & Pages → Create → Pages → 連接 GitHub repo。
2. Production branch 設成 `self-checkout/20261201`。
3. Build command：**留空**。輸出目錄（Build output directory）：`/`。這是靜態網站，打包好的檔案已經在 repo 裡。
4. Settings → Builds → Preview deployments 設成 **None**，避免其他分支也被自動發布。
5. 部署完成後，記下 `*.pages.dev` 網址，回第 3 步填 `CHECKOUT_ALLOWED_ORIGINS` 和 `CHECKOUT_TURNSTILE_HOSTNAME`。
6. 要限制只有自己看得到，可以在 Pages 開 Cloudflare Access（免費額度內）。

正式站 GitHub Pages 完全不受影響：網址不同，連的也是不同專案。

## 6. iPhone 驗收清單

用 Safari 開預覽網址，螢幕寬度 390；另外用小螢幕或縮放各看一次 320 和 360。

1. **註冊**：`account.html` → 註冊，填 Email、密碼、LINE 名稱、LINE ID。應該直接登入，不用收信。
2. **下單**：商店加 2 樣商品到購物車 → 結帳 → 確認聯絡資料已經自動帶入 → 選台灣付款方式 → 打開「海外付款」區塊看看 → 勾選條款 → 完成驗證 → 下單。畫面要顯示 `WJ-MMDD-XXXX` 訂單編號和付款資訊。
3. **上傳截圖**：在同一頁填金額、末五碼、時間，按「現在」，選 1–3 張截圖（用 iPhone 相簿的照片；HEIC 會先自動轉檔）→ 送出。
4. **我的訂單**：`account.html` 要看得到這張訂單，狀態是「已回報付款，等待核對」。
5. **後台核對**：電腦或手機開預覽站的 `admin.html`，用測試管理員登入 → 分頁「訂單管理」→「自助下單訂單」→ 按「讀取自助訂單」→ 點開訂單 → 看得到截圖 → 標記已付款。
6. **回到手機**：「我的訂單」狀態要變成已付款。
7. **重設臨時密碼**：後台分頁「客人名單」→「網站會員」→ 按「讀取會員」→ 找到剛才的帳號 → 「重設臨時密碼」。臨時密碼只顯示一次，關掉就看不到。
8. **手機用臨時密碼登入**：應該被要求先改密碼，改完才看得到訂單。
9. **逾時取消**：再下一張單不付款，60 分鐘後（最多再晚 5 分鐘）應該自動取消，庫存要回補。
10. **A/B 隔離**：再註冊一個帳號 B，B 的「我的訂單」看不到 A 的訂單。
11. **320 px 寬度**：用最小寬度（iPhone SE 第一代，或 Safari 放大到同等寬度）看下單頁、會員頁、付款回報區：每個按鈕的文字要完整，不截字、不換成兩行擠在一起、不和旁邊按鈕重疊，畫面不能左右捲動。
12. **海外付款只能聯繫**：在下單頁打開「其他地區付款（需先聯繫）」區塊，點任一種海外付款方式：應該出現「請先聯繫我們」說明和綠色官方 LINE 按鈕，「送出訂單」按鈕變成不能按，訂單送不出去（伺服器也會拒收，已有自動測試）。
13. **8591**：後台「自助下單設定」勾「開放 8591」→ 下單選 8591，「No.」後面填英文或符號要被擋下，只填數字才送得出。送出後要看到「已收到訂單！Wu Jacky 會在 12 小時內…」，沒有銀行資料、沒有付款回報表；後台「待開賣場」有這張單和會員編號。按「已開專屬賣場」→ 跳出可複製的 LINE 訊息 →「我的訂單」變成「已開專屬賣場（保留至 MM/DD HH:mm）」。另外核對：商品小計 NT$ 350 時，8591 手續費 NT$ 22、8591 應付金額 NT$ 372；會員編號填 5 位數要跳「這個編號是 5 位數…」，按「確認無誤，送出」才送出，後台詳情顯示「編號位數異常，請核對」。
14. **LINE Pay**：選 LINE Pay 時要看到「LINE Pay 由朋友代收。請先加 LINE ID：pkft4567（名稱：威）…」；在後台改代收人後重新整理下單頁，文字要跟著變；不附截圖送不出回報。

每一步截圖保存。發現問題時，記下步驟編號和截圖再回報。

## 7. 收尾

- 測完後可以把 Pages 專案暫停或刪除，測試專案的假資料也可以留著下次用。
- 要上正式站是另一件事：要套 SQL 到正式專案、部署函式、填正式金鑰、改 Auth 設定，**每一步都要 Jacky 另外同意**。
