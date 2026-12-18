# B-SPEC：精準搜尋獨立驗收（2026-12-17）

## 基底與範圍
- 基底：Claude claude/search-url-sync-1797405668 @ 2d8c1f00a0b5dc5fa02c3ec77f0d7d149bee5f88，確認比 #186 / 76cad300 多一提交，#186 含 #185 / 85c9162。PR 目標為此分支，不直接向 main 重複提交 Claude 修正。
- main 查核 SHA cc551bad8ae40055165196292a1f50492c6e0d5e。本輪使用交接分支當時的 355 筆公開備援快照離線比較，未更新資料檔，不視為即時庫存或正式部署。
- 只更動 storefront-service.mjs: searchMatch、獨立純模組 search-precision.mjs、中英物種參考索引、測試與授權通知。storefront.mjs、search-url.mjs、search-text.mjs、購物車、付款、訂單、排序、分類及商品資料未改。中英參考名稱採與既有 pokemon-names.mjs 同來源 PokéAPI 公開 CSV，固定 SHA 與 BSD-3-Clause 授權見 search-species-names.mjs、licenses/pokeapi-species-names.txt。僅名稱參考，不證明實物規格或商業授權。
- 完整正負球種、尺寸、性別與精確圖鑑號獨立解析，不能靠一般拆字或跨欄拼接。混合套組按明示成員列判斷，同一成員才滿足規格；整套明示才共用球種。未知不等於非大師、隨機或指定規格。互斥條件不命中。

## 前後結果（同一資料、同一基底）
沿用歷史 45 組：40 組資料/查詢（70 次、69 個不同查詢＋即將推出合成狀態），另 5 組 UI 行為。數量是本次觀察，不作永久固定門檻。正式站未造訪。

| 組 | 查詢 | 舊→新（同資料） |
|---|---|---|

| 01 | 皮卡丘、Pikachu、ピカチュウ | 108→108；108→108；108→108 |
| 02 | 025、#025 | 106→108；106→108 |
| 03 | 木守宮、Treecko、キモリ | 1→4；1→4；1→4 |
| 04 | 252、#252、0252 | 1→4；1→4；1→4 |
| 05 | 252 英國、#252 英國 | 2→4；0→4 |
| 06 | 超夢、Mewtwo、ミュウツー | 5→5；5→5；5→5 |
| 07 | 色背 | 86→86 |
| 08 | 紫黑 | 76→78 |
| 09 | 冠軍、冠軍色背、冠軍背景 | 32→32；32→32；32→32 |
| 10 | Champions | 35→35 |
| 11 | Pokémon Champions | 35→35 |
| 12 | Champion、World Championships | 35→35；3→3 |
| 13 | 大師球、Master Ball、マスターボール | 36→31；36→31；31→31 |
| 14 | 寶貝龍 大師球 | 3→2 |
| 15 | 紀念球、Premier Ball、プレミアボール | 15→11；11→11；0→11 |
| 16 | 超夢 紀念球、紀念球 超夢、超夢 Premier Ball | 4→0；4→0；0→0 |
| 17 | XXL、XXS | 20→7；20→12 |
| 18 | 夜巡靈 XXL 母 | 1→0 |
| 19 | 超夢 XXS | 2→1 |
| 20 | ラプラス XXL | 1→0 |
| 21 | 木守宮 XXL、Treecko XXL、キモリ XXL | 0→0；0→0；0→0 |
| 22 | 套組、組合包 | 16→20；8→8 |
| 23 | 同帳、同一個帳號 | 0→5；0→5 |
| 24 | 木守宮 同帳 | 0→3 |
| 25 | 簡帳 | 0→0 |
| 26 | 交換 | 0→0 |
| 27 | WJ-0052、WJ0052 | 1→1；1→1 |
| 28 | 0052 | 0→0 |
| 29 | WJ-038 | 10→10 |
| 30 | #025 大師球、025 大師球、25 大師球、皮卡丘 大師球 | 0→2；2→2；5→2；2→2 |
| 31 | 聯名背卡、樂高聯名 | 0→0；1→1 |
| 32 | 桜 シキジカ、シキジカ、櫻花 四季鹿 | 0→1；3→3；1→1 |
| 33 | zznotapokemon888 | 0→0 |
| 34 | WJ-0382 | 1→1 |
| 35 | WJ-0369 | 1→1 |
| 36 | WJ-0385 | 1→1 |
| 37 | WJ-0276 | 1→1 |
| 38 | WJ-0006 | 1→1 |
| 39 | 即將推出（合成資料；快照無此狀態） | 不列有貨；既有待推出入口規則 |
| 40 | 超夢 | 0→0 |
| 41 | q 冠軍色背改詞重整 | 兩版本 URL-sync 保持 32；跨重整篩選狀態未驗 |
| 42 | 開舊分享詳情、改開 WJ-0386 再重整 | 兩版本重開原 URL 商品；未修，超出精準搜尋範圍 |
| 43 | /p/58d2177b | 隔離 Chromium 解析到正確商品與 ID |
| 44 | 地圖頁尾返回目錄 | 兩版本指 index.html?lang=zh；未修，待獨立導覽修正 |
| 45 | 24→32 載入更多 | 兩版本可完整顯示；回上一頁滾動位置未驗 |

精準反例：超夢紀念球原 4 筆 WJ-0025/0026/0027/0277 全排除；大師球排除 WJ-0345～0349 五件非大師；#025 大師球只回 WJ-0383、0247，排除 #725 等錯配。WJ-0246 的 XXL 只屬嗡蝠（#714），不能借給木守宮（#252）。混合包兩隻烈空坐，一隻水墨、一隻紅球，不合成一隻水墨紅球。新增同帳及逐列名稱結果是明示資料分類，不更動商品。

## 測試與隔離
- Node v24.24.0、npm 11.21.3；npm ci（工作區 cache、no-audit/no-fund）成功，package 及 lock 無改動。
- 新增 73 個 Node 回歸測試（67 個固定詞、6 組額外反例／合成情境），73/73；既有 Champions、建議、URL-sync、locale、multiple dex 等回歸保留。
- 為遵守禁止執行 SQL，完整 npm test 中 29 個會執行本機 PGlite/SQL 的測試檔未跑，僅用相同 Node test runner 跑 106 個非 SQL 檔；686/686 通過，封鎖外部 fetch。未查正式／測試資料庫或觸發營運報表，不能稱完整 npm test 全過。
- npm run build、node scripts/check-site.mjs 成功。既有 duplicate key warning（storefront-locale／backgrounds-translations）不涉及新功能。
- build 產物皆由 build 生成，未手改。商店 bundle 增加 44,140 bytes（gzip 約 17KB）；新物種索引於第一次搜尋才初始化。checkout、backgrounds、landing、cloud-admin 未壓縮程式內容比對一致（僅正規化 baseline 的 node_modules 路徑），minifier 重新命名造成生成檔及 HTML 版本更新，不是修改其核心來源。
- Playwright 官方下載 CDN 回 403；獨立工作區安装 MIT 授權 Chromium 152 headless 套件，未新增主站依賴。實際 Playwright 1.62.1 / Chromium 152.0.7977.0 啟動；前後各用 390×844 CSS 模擬頁實查 32 個查詢的 DOM 計數及卡片。所有網址 route.fulfill 使用本機文件；外部攔截、不 forward；config 與 snapshot version 合成；analytics opt-out。未造訪正式站或建立真實訂單；兩版本 pageerror 為 0。
- 指定四寬完整驗收、真機、三次 CLS 及無障礙非本 PR 範圍；#42/#44 另案。不可聲稱 45/45 UI 通過。

## 整合
請先經 GPT/Claude 決策處理 #185→#186→search-url-sync，才處理此獨立 PR。若 main 更新，在自己的隔離分支合併來源、重新 build 與回歸，不覆蓋 Claude、不 force push。本 PR 不合併或部署。mobile-price-inputs、#183 另案，Claude 繼續負責購物車、結帳與付款。
