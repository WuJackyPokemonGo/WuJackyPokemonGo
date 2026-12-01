# Supabase 每日額度 Discord 通知：設定步驟

> 每天台北時間 09:00（GitHub 排程可能晚幾分鐘到半小時），把 Supabase 免費方案用量送到 Discord：
> 資料庫磁碟用量（每個專案）、Edge Function 呼叫、流量估算各用了幾 %（**80% 以上標 ⚠️**），另列 API 請求次數；
> 檢查正式（wu-jacky-pokemon-prod）、測試（wujacky-staging），已暫停的舊專案只顯示「已暫停」。
> 程式：`scripts/supabase-usage-report.mjs`；排程：`.github/workflows/supabase-usage-report.yml`。
> **只讀**：只用 Supabase 的 `config/disk/util`（Disk Config）、「記錄查詢」（Logs）和 `usage.api-counts`（Usage analytics），不會改任何資料或設定。
> **金鑰、權杖、webhook 都由 Jacky 自己貼在網站設定裡，不要貼到聊天。**

## 先知道的限制

- 目前權杖（12/01 重建，約 2027-03-01 到期）只有 **Logs：Read**、**Usage analytics：Read**、**Disk Config：Read**。
  - Usage analytics 只提供 REST／Auth／Storage／Realtime 的**請求次數**（Supabase API 規格確認），沒有資料庫大小、儲存空間、流量。
  - **資料庫**：用 `GET /v1/projects/{ref}/config/disk/util` 的 `fs_used_bytes`，是**磁碟已用空間，接近資料庫大小**（含索引與交易記錄，可能比 Usage 頁的 Database size 略大），每個專案對 500 MB 算 %。
  - **儲存空間不顯示**：需要 Database：Read，不會申請。訊息最後一行固定是「儲存空間請每週看 Usage 頁」。
  - 舊專案 WuJackyPokemonGo（uhwhhdtwtzmuodvltijw）已暫停：讀不到時只寫「舊專案：已暫停」，不算失敗。
- Supabase **沒有公開的「用量頁」API**。Edge Function 呼叫數是昨日精確值再乘以當月天數；
  **流量是估算**（記錄裡沒有每個回應的大小），所以訊息會寫「估算」，正式數字仍以 Supabase → Organization → Usage 為準。
- 免費方案的 Supabase 記錄只保留約 1 天，所以每天只能看「昨天」，用昨天推估整個月。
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

## 訊息範例（測試專案 12/01 實際記錄數字，未送出）

只有 4 行（12/01 Jacky 決定）。超過 80% 的項目後面才加 ⚠️；讀不到的數字寫「讀不到」，詳細原因只在 GitHub 執行紀錄：

```
✅ 用量正常
資料庫：正式 65%｜測試 61%
流量：29%（本月估）
Edge Function：1%（本月估）
```

有項目超過 80% 時第一行改成「⚠️ 有項目超過 80%：資料庫（正式）、流量」這類寫法。資料庫是磁碟已用空間（接近資料庫大小，含約 300 MB 系統占用）；已暫停的舊專案不列；儲存空間請每週看 Usage 頁。

## 需要決定

- 若帳號沒有 Scoped token：完整權限權杖放在 GitHub Secrets 風險較高（外洩就能改所有專案）。替代做法：不用權杖，只靠現有每小時健康檢查（被擋時開 GitHub issue）＋ Jacky 每週看一次 Usage 頁。
