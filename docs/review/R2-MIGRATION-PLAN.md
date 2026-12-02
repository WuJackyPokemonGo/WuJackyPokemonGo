# 圖片搬到 Cloudflare R2：調查結果與計畫（草案，未動正式站）

> 2026-12-01。調查只讀：看 repo 程式＋對正式專案做唯讀查詢（storage.objects 的數量與大小）。沒有改任何資料、設定或部署。
> 每一步上正式都要 Jacky 另外同意。金鑰由 Jacky 自己貼到網站設定，不要貼到聊天。

## 一、現在 Supabase 貨架上有什麼（正式專案，共約 0.56 GB／1 GB）

| 資料夾 | 檔案 | 大小 | 公開？ | 誰寫入 | 誰讀取 |
|---|---|---|---|---|---|
| `product-images` | 346（平均 741 KB） | 250 MB | 否 | 後台上架（`catalog-service.mjs`） | 後台看原圖（5 分鐘臨時網址）、每日備份 |
| `storefront-thumbnails` | 170（平均 381 KB） | 63 MB | 是 | 後台上架時一起寫 | 商店「新上架、還沒同步」時的備用；`scripts/sync-thumbnails.py` 每天把它轉成 720px WebP 放到 GitHub Pages（`assets/products/opt`），商店平常讀這份 |
| `app-backups` | 351 | 260 MB | 否 | `store-maintenance`（每 15 分鐘的 Supabase 排程） | 後台「從雲端備份還原」（`data-io-service.mjs`） |
| `payment-proofs`（自助下單，尚未上正式） | — | — | 否 | `self-checkout` Edge Function | 後台訂單詳情（5 分鐘臨時網址） |

查到的重點：

1. **app-backups 就是商品圖的完整第二份**：`media/` 346 個檔、250 MB（依內容去重後，商品原圖＋兩種縮圖都在裡面），另有每日清單 `daily/`（保留 29 天，約 10 MB）和索引。它和正本放在同一個 Supabase，Supabase 出事時兩份一起讀不到。
2. **沒有孤兒檔**：product-images、storefront-thumbnails 每個檔都還被商品資料使用，沒有可以直接刪的垃圾。
3. **備份有天花板**：`store-maintenance` 在來源圖片超過 512 MB 時會直接失敗（`BACKUP_STORAGE_LIMIT`）。現在 313 MB，照 11 月的上架速度，約 2～3 個月後每日備份會開始失敗。
4. **商店縮圖已經主要走 GitHub Pages**：客人逛商店幾乎不用 Supabase 流量（12/01 Cached Egress 只有 0.008 GB）。
5. 縮圖平均 381 KB，以「縮圖」來說偏大（GitHub 上的 720px WebP 版小很多）。

## 二、計畫：分三階段，每階段可單獨停下

### 第 0 步：Jacky 準備（我不能代做）
1. Cloudflare → R2 → 開通。**先確認是否要綁信用卡、免費額度目前是多少**（我記得是約 10 GB 空間、讀取不收流量費，但要以官網為準）。
2. 建兩個「不公開」的 bucket：`wujacky-backups`、`wujacky-media`。
3. 建一組**只限這兩個 bucket**的 R2 API 權杖，由 Jacky 自己存進 Supabase Edge Function secrets（之後告訴我名稱即可，不要貼值）。

### 第 1 階段：備份搬到 R2（效果最大、客人感覺不到）
- 改 `store-maintenance`：每日備份的圖片和清單改寫到 R2 `wujacky-backups`，增量、去重、29 天保留的規則不變。
- 改後台「從雲端備份還原」：瀏覽器不能拿 R2 金鑰，改由 Edge Function 發 5 分鐘臨時下載網址，只限管理員。
- 順便把 512 MB 天花板調高（R2 空間大）。
- 驗收順序：測試專案先跑 → 正式「同時寫兩邊」3 天，每天核對檔案數、大小、雜湊一致 → 實際用 R2 備份在測試專案還原一次 → **Jacky 同意後**才刪 Supabase 的 app-backups。
- 結果：Supabase 貨架 **56% → 約 30%**。

#### 第 1 階段：程式已寫好（PR #54，未部署）
- `supabase/functions/_shared/r2-store.mjs`：R2 讀寫（AWS SigV4 簽名，已用 AWS 文件範例驗證）。
- `store-maintenance`：四個 R2 secrets 都設了就寫 R2，沒設就照舊寫 Supabase；只設一半時備份失敗並記錄 `BACKUP_STORE_INVALID`，通知照常。換到 R2 時如果當天備份做到一半，會先把前半段補進 R2 才標完成；完成前逐一確認每個檔案都在 R2。
- 新 Edge Function `backup-files`：後台還原時讀 R2（只限管理員、只能讀該份備份清單或 `media/<雜湊>`，不能寫）。
- 後台還原：先找 Supabase，找不到再經 `backup-files` 讀 R2。
- 舊的 Supabase app-backups **完全不會被動到**，直到 Jacky 同意刪除。

#### 第 1 階段：上線步驟
1. **Jacky**：Cloudflare → R2 開通；建兩個不公開的 bucket：`wujacky-backups`（正式）、`wujacky-backups-staging`（測試）。
2. **Jacky**：R2 → Manage API tokens → 建權杖：權限 **Object Read & Write**，只套用到上面兩個 bucket。記下 Account ID、Access Key ID、Secret Access Key（只顯示一次，不要貼到聊天）。
3. **Jacky**：Supabase **測試專案** → Edge Functions → Secrets 新增：`R2_ACCOUNT_ID`、`R2_ACCESS_KEY_ID`、`R2_SECRET_ACCESS_KEY`、`R2_BACKUP_BUCKET`＝`wujacky-backups-staging`。
4. **Claude**：部署 store-maintenance、backup-files 到測試專案，跑一次備份，核對 R2 檔案，在測試專案做一次還原。
   - `backup-files` 只接受 Edge Function secret `CHECKOUT_ALLOWED_ORIGINS` 列出的網址呼叫（和自助下單共用）；後台網址要在裡面，後台的「從雲端備份還原」才讀得到 R2。
5. **Jacky 同意後**：Claude 部署到正式；Jacky 在正式專案設同樣 4 個 secrets（bucket 填 `wujacky-backups`）。第一次完整備份要從 Supabase 下載全部圖片一次（約 313 MB，約佔本月一般流量 6%），每 15 分鐘 25 張，約 5～6 小時完成。
6. 正式跑滿 7 天、每天核對都正常後，**Jacky 同意**才刪 Supabase 的 app-backups（Storage → app-backups → 全選刪除，約 260 MB）。Storage 56% → 約 30%。

### 第 2 階段：付款截圖直接放 R2（自助下單上正式前做最省事）
- `self-checkout` 上傳截圖改寫到 R2 `wujacky-media/proofs/`；後台看截圖改由 Edge Function 發 5 分鐘臨時網址（只限管理員）。
- 截圖壓小：最大 2000px → 1280px、畫質 0.85 → 0.75（轉帳文字仍可讀，每張約 0.15 MB）。
- 截圖保存天數（例如訂單完成後 60 天自動刪）：**要 Jacky 決定**；之前的決定是永久保存。
- 因為還沒上正式，不需要搬舊資料（測試專案只有 2 張測試圖）。
- 結果：每月 1,500 筆訂單也不會再占 Supabase 空間。

### 第 3 階段：商品原圖和縮圖搬到 R2（工程最大，可晚點做）
- 後台上架改成：Edge Function 發「臨時上傳網址」，瀏覽器直接傳到 R2；後台看原圖同樣用臨時網址。
- 商店新品備用縮圖改讀 R2（需要 R2 的公開網址或經 Worker 轉發），GitHub Pages 每日同步改從 R2 讀。
- 搬 346＋170 個舊檔：逐檔核對大小與雜湊，Supabase 舊檔保留 7 天確認沒破圖，**Jacky 同意後**才刪。
- 結果：Supabase 貨架接近 0%，只剩資料。

## 三、整體效果（估算）

| 做到哪裡 | Supabase 儲存空間 | 每月 1,500 筆訂單時 |
|---|---|---|
| 現在 | 56% | 約 1～2 個月會爆 |
| 第 1 階段 | 約 30% | 截圖仍放 Supabase 的話，約 1 個月滿 |
| 第 1＋2 階段 | 約 30%，幾乎不再增加（只剩上架新商品） | 不會因訂單爆 |
| 第 1＋2＋3 階段 | 接近 0% | 不會爆 |

## 四、風險與退路

- **多一個服務**：R2 出問題時，後台看原圖和截圖、還原備份會暫時不能用；商店縮圖仍由 GitHub Pages 提供，客人逛商店不受影響。
- **金鑰**：R2 權杖只限兩個 bucket、只放在 Supabase secrets，不放程式、不放前端。
- **退路**：每階段在刪除 Supabase 舊檔之前都可以直接改回去；刪除前一定完成逐檔核對，並由 Jacky 同意。
- **不確定**：R2 目前免費額度與開通條件、Supabase Edge Function 對 R2 簽名請求的效能，都要在第 0 步與測試專案實測確認。

## 五、需要 Jacky 決定

1. 要不要開 R2（看完開通條件後）。
2. 先做第 1 階段，還是第 1＋2 一起做（建議一起：自助下單上線前把截圖路徑定好）。
3. 付款截圖保存幾天（建議訂單完成後 60 天）。
4. 第 3 階段要不要做、什麼時候做。
