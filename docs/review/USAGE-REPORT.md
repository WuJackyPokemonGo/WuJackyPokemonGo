# Supabase 每日額度 Discord 通知：設定步驟

> 每天台北時間 09:00（GitHub 排程可能晚幾分鐘到半小時），把 Supabase 免費方案用量送到 Discord：
> 資料庫大小、儲存空間、Edge Function 呼叫、流量估算，各用了幾 %；**80% 以上標 ⚠️**。
> 程式：`scripts/supabase-usage-report.mjs`；排程：`.github/workflows/supabase-usage-report.yml`。
> **只讀**：只用 Supabase 的「唯讀查詢」和「記錄查詢」，不會改任何資料或設定。
> **金鑰、權杖、webhook 都由 Jacky 自己貼在網站設定裡，不要貼到聊天。**

## 先知道的限制

- Supabase **沒有公開的「用量頁」API**。資料庫大小、儲存空間是精確值；Edge Function 呼叫數是昨日精確值再乘以當月天數；
  **流量是估算**（記錄裡沒有每個回應的大小），所以訊息會寫「估算」，正式數字仍以 Supabase → Organization → Usage 為準。
- 免費方案的 Supabase 記錄只保留約 1 天，所以每天只能看「昨天」，用昨天推估整個月。
- GitHub 的排程只會在 **main 分支**上執行：PR #54 合併前不會自動跑。

## Jacky 要做的事

### 1. 建立 Supabase 唯讀權杖
1. 打開 Supabase 網站 → 右上角頭像 → **Account preferences** → **Access Tokens**（網址：supabase.com/dashboard/account/tokens）。
2. 按 **Generate new token**，名稱填 `github-usage-report`。
3. **如果畫面有「選擇權限」**（Scoped token，Supabase 公開測試中）：
   - 範圍：只選兩個專案 `wu-jacky-pokemon-staging`（正式，ref `wlrwlqchlxehlvkyesnj`）和 `wujacky-staging`（測試）。
   - 權限：**Database → Read**、**Logs → Read**，其他全部不勾。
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

3. （選填）同一頁的 **Variables** 分頁可新增 `USAGE_PROJECTS`，值是要檢查的專案 ref，用逗號分隔；不設就檢查正式與測試兩個專案。

### 4. 合併後試跑一次（要等 PR #54 合併到 main，合併由 Jacky 決定）
1. GitHub → **Actions** → 左邊 **Supabase usage report** → **Run workflow**。
2. 看 Discord 有沒有收到訊息；沒收到就打開這次執行的紀錄，摘要會顯示同一份內容和原因（例如「尚未設定 DISCORD_USAGE_WEBHOOK」）。

## 訊息範例（測試專案 12/01 實際數字，未送出）

```
Wu Jacky Supabase 每日額度｜2026-12-01（台灣時間，免費方案）
✅ 全部低於 80%。
・ 資料庫大小（測試）：2.5%（12.3 MB／500 MB）
・ 儲存空間（組織合計）：0%（19 KB／1 GB）
・ Edge Function 呼叫（推估本月）：0%（昨日 4 次 → 本月約 124／500,000 次）
・ 一般流量（估算，推估本月）：0.9%（昨日約 1.4 MB → 本月約 44.3 MB／5 GB）
・ 快取流量（公開圖片，估算，推估本月）：0%（昨日公開圖片請求 1 次、約 0 KB → 本月約 0 KB／5 GB）
「估算」是用昨日記錄推估整月；Supabase 沒有公開的用量 API，正式數字以 Organization → Usage 頁為準。
```

## 需要決定

- 若帳號沒有 Scoped token：完整權限權杖放在 GitHub Secrets 風險較高（外洩就能改所有專案）。替代做法：不用權杖，只靠現有每小時健康檢查（被擋時開 GitHub issue）＋ Jacky 每週看一次 Usage 頁。
