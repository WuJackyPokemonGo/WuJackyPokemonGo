# 手機版面整合驗收｜2026-12-17

## 分支與範圍

- 基底為精準搜尋（本地 28f4931），保留 [#185](https://github.com/WuJackyPokemonGo/WuJackyPokemonGo/pull/185)、[#186](https://github.com/WuJackyPokemonGo/WuJackyPokemonGo/pull/186) 與 [搜尋網址同步 2d8c1f0](https://github.com/WuJackyPokemonGo/WuJackyPokemonGo/commit/2d8c1f0)。
- 同一獨立分支整合 [#183 9e5e40b](https://github.com/WuJackyPokemonGo/WuJackyPokemonGo/pull/183) 和 [手機價格列與表單 0882717](https://github.com/WuJackyPokemonGo/WuJackyPokemonGo/commit/0882717) 相對共同基底 4d71d1c 的有效差異。保留雙方紀錄、測試、提示、聯絡欄、排序與表單。此分支已含上述手機改動，不應在同一基底再重複套用。
- storefront.mjs 僅接入 watchDetailPrice 和在 openDetail 顯示前移除舊 price-away 狀態。未修改購物車、結帳、付款、訂單的商業邏輯。checkout.css 的修改僅限行動表單字級；bundle 與版本號由 npm run build 產出。account 與 checkout 以相同 esbuild 參數移除 minify 的建置內容，整合前後逐一比對相同。
- 獨立複測另發現四語言金額欄提示過寬、泰語短視窗首頁主按鈕超出首屏。vi/id/es/pt 的庫存勾選改為獨立一列，兩個金額欄平分空間；原短視窗版面延伸至 700px 高。代價為 600px 以下的排序選單、部分語言的庫存勾選多佔一列，商品會下移。

## 複測方法與結果

Playwright、Chromium 152.0.7977.0，手機模式、觸控、DPR 1。以專案檔案攔截導覽，商品採 355 筆既有快照，版本與啟用設定為離線模擬；外部流量一律攔截，未向正式站或 API 發送請求。每種寬度重新載入；不是 iPhone 或 Safari 真機結果。

- 寬高（CSS px）：320×568、375×667、390×844、430×932。
- 逐頁對照：index.html、shop.html?lang={語系}&q=WJ-0326、backgrounds.html、map.html 取 zh/en/ja/ko/vi/th/id/es/pt，guide.html、account.html、checkout.html 取 zh/en。前後各 168 組；未登入、未下單。長度檢查用實際字型的 canvas 文字寬度對比欄位 clientWidth 扣左右 padding，為截字風險指標，非所有原生選單狀態的保證。

| 判定 | 整合前 | 整合後 |
| --- | ---: | ---: |
| 頁面水平溢出 | 0/168 | 0/168 |
| 頁首客服信箱維持一行 | 144/144 | 144/144 |
| 有長選項超出排序欄可用寬度 | 28/36 | 0/36 |
| 地圖與圖鑑搜尋提示超寬 | 52/72 | 0/72 |
| 價格下限或上限的提示超寬 | 14/36 | 0/36 |
| 可見輸入、選單或文字框計算字級小於 16px（排除選取方塊、單選、檔案） | 636/796 | 0/796 |
| 首頁主按鈕完整在首屏 | 35/36 | 36/36 |
| 寶貝龍上方售價捲離後購買列仍有價格 | 0/4 | 4/4 |
| 頁面 JS 未處理錯誤 | 0 | 0 |

1. 320px 英文目錄排序欄可用寬度 72 → 250px；印尼文金額欄可用 52 → 105px，長提示需要 95px。中文目錄信箱可用外框 178 → 203px；此環境未重現原本斷字，不把它計為此次新增修復。
2. 375×667 泰文首頁第一顆購買按鈕下緣 674.3 → 568.1px。短螢幕的影片容器較矮。
3. 中文商品 WJ-0326（寶貝龍-冠軍色背，大師球）查看詳情，先只見上方 NT$ 150；向下捲動 300px 或至底，購買列顯示相同金額；回頂端或關閉再開啟時不重複。四種尺寸詳情無水平溢出、圖檔成功載入，object-fit: contain。
4. 另以 390×844 對照原精準搜尋的 32 組查詢，結果筆數與畫面已載入項目名稱一致。冠軍色背刷新保留，24 → 32，聯名背卡零結果的樂高聯名建議可點。既有的詳情切換後舊網址保留、地圖頁尾返回目錄指向首頁，仍未修正，不列為本次通過。
5. 未驗證 iOS 鍵盤、Safari 聚焦縮放、安全區及工具列、真實交易、第三方圖源、實際網路以及與其他平行分支組合後的結果。原始截圖與測量紀錄隨交接提供，不放入網站部署資產。

## 本地檢查

- npm ci（離線快取）、npm run build、node scripts/check-site.mjs 均通過。建置有既有翻譯重複鍵警告。
- 在禁用 fetch 的測試行程中執行排除 PGlite 的 108 份測試：694/694 通過，包含新整合檢查 3 項、手機來源分支 5 項，以及搜尋基底 686 項。未跑 29 個含 PGlite 的測試檔，未執行 SQL。不是完整 npm test 或遠端 CI 結果。
