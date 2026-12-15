# Supabase 每日額度 Discord 通知：設定步驟

> 每天台北時間 09:00（GitHub 排程可能晚幾分鐘到半小時）：**先巡查新商品圖、補輕量版**（GitHub Pages 上的 WebP，800px 以內、約 100 KB 以下），**再送 4 行**到 Discord：
>
> ```
> ✅ 用量正常（或 ⚠️ 偏高：圖片流量）
> 圖片流量（估）：本月約 X GB / 5 GB（Y%）
> 今天補輕量版：N 張
> ```
>
> - 圖片流量估算＝昨日公開圖片請求次數 × 平均圖片大小（預設 389 KB；圖片瘦身完成後在 GitHub Variables 設 `USAGE_AVG_IMAGE_KB`＝40）× 本月天數。
> - 不顯示 Storage、不需要 Database：Read（12/01 Jacky 決定）。Storage 請每週看 Supabase → Usage。
> - 80% 以上才在該項後面加 ⚠️。其他項目不放。讀不到的原因只寫在 GitHub 執行紀錄。
> - 補輕量版只寫 GitHub（有新圖才提交並部署），不寫 Supabase。
> - 程式：`scripts/supabase-usage-report.mjs`、`scripts/sync-thumbnails.py`；排程：`.github/workflows/supabase-usage-report.yml`。
> - **金鑰、權杖、webhook 都由 Jacky 自己貼在網站設定裡，不要貼到聊天。**

## 先知道的限制

- Supabase **沒有公開的「用量頁」API**，所以這是估算；正式數字以 Supabase → Organization → Usage 的 Cached Egress 為準。資料庫、儲存空間、一般流量請每週看 Usage 頁。
- 記錄只算經過 Supabase 的公開圖片請求；瀏覽器或 CDN 快取命中、GitHub Pages 上的縮圖不會算進去。
- 免費方案的記錄只保留約 1 天，所以每天只看「昨天」，用昨天推估整個月。
- GitHub 的排程只會在 **main 分支**上執行：PR #54 合併前不會自動跑。

## Jacky 要做的事

### 1. 建立 Supabase 唯讀權杖
1. 打開 Supabase 網站 → 右上角頭像 → **Account preferences** → **Access Tokens**（網址：supabase.com/dashboard/account/tokens）。
2. 按 **Generate new token**，名稱填 `github-usage-report`。
3. **如果畫面有「選擇權限」**（Scoped token，Supabase 公開測試中）：
   - 範圍：正式（ref `wlrwlqchlxehlvkyesnj`）和測試 `wujacky-staging`（另可含已暫停的舊專案，不影響）。
   - 權限：**Logs → Read**、**Usage analytics → Read**、**Disk Config → Read**，其他全部不勾（12/01 已照此重建）。
   - 到期日：選一年內，並記在行事曆提前更換。
4. **如果畫面沒有「選擇權限」**：建出來的會是「完整權限」權杖，能改你所有專案。**先不要建**，回報給 Claude，再一起決定（見文末「需要決定」）。
5. 權杖只會顯示一次：直接複製去下一步，不要存在別處、不要貼到聊天。

### 2. 建立 Discord webhook
1. Discord → 你的伺服器 → 頻道旁齒輪「編輯頻道」→ **整合（Integrations）** → **Webhook** → **新 Webhook**。
2. 名稱填 `Supabase 額度`，頻道選要收通知的頻道（建議另開一個，例如 `#supabase-額度`）。
3. 按 **複製 Webhook 網址**。

### 3. 把兩個值存進 GitHub Secrets
1. GitHub → 專案 `WuJackyPokemonGo` → **Settings** → **Secrets and variables** → **Actions** → **New repository secret**。
2. 新增兩個（名稱要一字不差）：

| Name | Secret（貼上的值） |
|---|---|
| `SUPABASE_USAGE_TOKEN` | 第 1 步的 Supabase 權杖 |
| `DISCORD_USAGE_WEBHOOK` | 第 2 步的 Discord webhook 網址 |

3. （選填）同一頁的 **Variables** 分頁可新增 `USAGE_PROJECTS`，值是要檢查的專案 ref，用逗號分隔；不設就檢查正式、測試和已暫停的舊專案。

### 4. 合併後試跑一次（要等 PR #54 合併到 main，合併由 Jacky 決定）
1. GitHub → **Actions** → 左邊 **Supabase usage report** → **Run workflow**。
2. 看 Discord 有沒有收到訊息；沒收到就打開這次執行的紀錄，摘要會顯示同一份內容和原因（例如「尚未設定 DISCORD_USAGE_WEBHOOK」）。

## 需要決定

- 若帳號沒有 Scoped token：完整權限權杖放在 GitHub Secrets 風險較高（外洩就能改所有專案）。替代做法：不用權杖，只靠現有每小時健康檢查（被擋時開 GitHub issue）＋ Jacky 每週看一次 Usage 頁。

## Logs 查詢開關 ENABLE_USAGE_LOG_QUERY（12/14 額度管控，草稿）

這份每日報表會用 Supabase Logs 查詢估算圖片流量。這個開關可以只關掉 Logs 查詢，其他步驟照常進行。

| GitHub 變數 ENABLE_USAGE_LOG_QUERY | 行為 |
|---|---|
| 未設定或空白 | 照舊查詢 Logs（合併後不會有變化） |
| `true`／`1`／`on`／`yes` | 查詢 Logs |
| `false`／`0`／`off`／`no` | 完全不呼叫 Logs API。Discord 照常發送，內容是「⏸️ 圖片流量暫停估算（Logs 查詢已關閉）／圖片流量（估）：未查詢，不代表 0／今天補輕量版：N 張」 |
| 其他無法辨識的值 | 視同關閉（偏向省額度），執行記錄會寫出「設定值無法辨識」 |

**關閉時照常執行的項目**：
- 商品圖巡查。
- 輕量版圖片產生和同步（同步後依原本流程觸發部署）。
- Discord 通知。
- supabase-health、備份、訂單排程，以及 pg_cron 觸發。

**另一項調整**：讀不到用量時（例如 token 失效），第一行原本會寫「✅ 用量正常」，現在改成「❔ 用量未確認」，不再把沒查到的用量當成正常。

### Jacky 上線後的操作（PR 合併、部署之後才生效）

**關閉 Logs 查詢（省額度）**
1. 到 GitHub repo → Settings → Secrets and variables → Actions → Variables 分頁。
2. 新增變數 `ENABLE_USAGE_LOG_QUERY`，值填 `false`。
3. 隔天 08:47（台北）的報表應該顯示「圖片流量暫停估算」。要提早確認，可以在 Actions 頁面手動執行「Supabase usage report」一次（這一次不會查 Logs）。

**恢復查詢**（例如 2027/01/01 額度重置後）
- 把變數改成 `true`，或直接刪除這個變數。下一次執行就會恢復查詢 Logs。

**不需要做的事**：不用停用 workflow、不用改 pg_cron，也不用改 Supabase 的任何設定。
