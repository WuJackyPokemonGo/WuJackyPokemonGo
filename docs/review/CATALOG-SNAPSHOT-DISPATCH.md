# 商品資料備份（catalog-snapshot）可靠更新：原因與設定步驟（2026-12-02，草稿）

## 原因（GitHub Actions 紀錄）
- `Catalog snapshot refresh` 設定每 30 分鐘（`13,43 * * * *`），11/28 起只實際執行 9 次（每天 2～3 次），**每一次都成功**；工作流程狀態是 active（沒有被停用）。
- 同一個 repo 的其他排程也一樣被漏跑：每小時的 `Supabase health alert` 一天約 2 次、每天 4 次的分享頁同步約 2 次；**2026-12-01 16:22（UTC）之後整個 repo 的排程都沒有再跑**。
- 結論：不是程式失敗，是 GitHub 排程不可靠（高頻排程在負載高時會延遲或直接不觸發，GitHub 不保證會跑）。另外原本讀不到 Supabase 時只顯示黃色警告，執行結果仍是綠色，所以沒人會發現。

## 修法
1. 排程保留，當備援。
2. **Supabase pg_cron 觸發（主要）**：每 5 分鐘檢查商品、庫存、圖片、公開縮圖、分類、背景編輯有沒有新變動；有的話等 2 分鐘（讓一批修改合成一次），再請 GitHub 跑一次備份更新，最多每 10 分鐘一次；GitHub 沒接受就下次重送。後台儲存商品、訂單扣庫存都會觸發。SQL：`supabase/review/catalog-snapshot-dispatch.sql`（**尚未套用**）。
3. 每日分享頁同步本來就會跑同一支備份程式（不變）。
4. 失敗顯示紅色：讀不到 Supabase（保留上一份備份不會清空）、或啟動部署失敗，這次執行會是紅色。

## Jacky 要做的（套用前）
1. GitHub → 右上頭像 → Settings → Developer settings → Fine-grained tokens → Generate new token。
   - Repository access：只選 `WuJackyPokemonGo/WuJackyPokemonGo`。
   - Permissions：只開 **Actions：Read and write**，其他都不開。到期日一年內。
2. Supabase（正式專案）→ SQL Editor，自己貼上執行（權杖只貼在這裡，不要貼到聊天）：
   `select vault.create_secret('權杖','wj_github_actions_token','GitHub: start the catalog snapshot workflow');`
3. 同意後再由 Claude 套用 `catalog-snapshot-dispatch.sql`。沒有權杖時不會送出任何請求。
