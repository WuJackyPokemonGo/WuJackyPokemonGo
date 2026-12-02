# 自動化與排程總表

最後彙整：2026-11-28（台北時間）。來源：Claude 查 repo／Supabase／GitHub Actions，加上 ChatGPT、Grok 主管、Grok 客服幫手各自回報。
新增、刪除或改時間時請更新這份表，並在 PROGRESS.md 記一筆。

## 總表

| # | 排程 | 負責 | 時間（台北） | 讀取 | 寫入 | 決定 |
|---|---|---|---|---|---|---|
| 1 | [檢查並更新背景圖鑑](BACKGROUND-DAILY-RUNBOOK.md) | ChatGPT | 每天 08:00 | 官方公告、PokéXperience、repo、正式站 | repo main（圖鑑、活動快訊）並發布 | 保留 |
| 2 | 背景圖鑑第 05 項補查與結案通知 | ChatGPT | 每天 08:30 | data/backgrounds.json、審核紀錄、Serebii 等 | repo main | 保留，結案後停止 |
| 3 | 每日網站 bug 巡檢 | Grok 主管 | 每天 09:09 | 正式站、storefront_catalog、Actions 紀錄、supabase-health issue | 不寫入 | 保留；supabase-health issue 開著時不重複回報 Supabase 問題 |
| 4 | 每日五店比價與新品 | Grok 主管 | 每天 09:49 | 五店公開資料、storefront_catalog，失敗改讀 catalog-snapshot.json | Grok 電腦 /workspace/shops/daily/日期/ | 保留；部分失敗須明確回報，不可顯示成功 |
| 5 | LINE 官方帳號 → Cloudflare Worker wu-jacky-line | Grok 客服幫手 | 事件觸發 | LINE webhook | Cloudflare KV（pend: 暫存） | 保留；偶爾重複轉送，已由 #6 去重擋下 |
| 6 | LINE 客人訊息擬回覆 | Grok 客服幫手 | 事件觸發 | storefront_catalog，失敗改讀 catalog-snapshot.json（新鮮度看 checked_at，超過 6 小時轉人工） | Grok 電腦 /workspace/line-state/（計數、已通知、已處理紀錄）；LINE 回覆客人 | 保留；已加「先記錄再處理」去重 |
| 7 | Daily product share sync | GitHub Actions | 每天 10:07、14:07、18:07、22:07 左右 | Supabase 公開目錄與縮圖 | repo main（分享頁、縮圖、商品備份、預覽圖） | 保留；Supabase 被擋時會失敗、不寫入 |
| 8 | Catalog snapshot refresh | GitHub Actions | 每小時 13、43 分 | storefront_catalog、背景覆寫 | data/catalog-snapshot.json（有變動或 checked_at 滿 3 小時才提交） | 保留 |
| 9 | Supabase health alert | GitHub Actions | 每小時 27 分 | storefront_catalog 1 筆 | GitHub issue（標籤 supabase-health） | 保留；這是目前唯一會主動通知擁有者的異常警報 |
| 10 | Store checks／Pages 部署 | GitHub Actions | push 到 main | repo | GitHub Pages | 保留 |
| 11 | wu-jacky-maintenance（store-maintenance） | Supabase Cron | 每 15 分鐘 | 備份工作、通知佇列、Storage | app-backups、backup_runs | 保留；每日備份已改增量（2026-11-28 部署 v2） |
| 12 | Discord 營運摘要與事件通知 | Supabase | 09:00／事件 | 分析、訂單、庫存 | 通知佇列 | 維持關閉（未設定 webhook，通知不會送達） |
| 13 | 舊專案 WuJackyPokemonGo（uhwhhdtwtzmuodvltijw） | Supabase | — | — | — | 已暫停、未使用，暫不處理 |

## 已知注意事項

- 正式站與後台使用的 Supabase 專案是 wlrwlqchlxehlvkyesnj（名稱雖為 wu-jacky-pokemon-staging）。
- Supabase 免費方案：快取流量（Storage 經 CDN）與非快取流量各 5 GB／月。2026-11 超標主因是每日備份每天重抓全部圖片，已修正。
- Worker 行為描述不一致：客服幫手說「20 秒內合併轉送」，ChatGPT 說「10 分鐘轉發冷卻」。做 Worker 第 2 層（加鎖）前必須先讀實際程式確認。
- /workspace/shops/daily_run.py、fetch_shops.sh 是主管比價用腳本；腳本本身沒有 Supabase 備援，由排程指令處理備援，暫不修改腳本。
- 暫不新增「每天檢查客服草稿」排程，先觀察一週去重與備援是否正常。
