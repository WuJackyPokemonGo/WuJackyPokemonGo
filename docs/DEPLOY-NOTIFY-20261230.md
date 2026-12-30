# 通知可靠度上線步驟（草稿，2026-12-30）

狀態：未執行。每一步都要 Jacky 同意後才做。取代舊草稿 `notification-unconfirmed`，兩份不要一起套。

SQL 和 store-maintenance 誰先上都可以，中間隔幾天也能正常送。建議先 SQL：租約、延後、夜間和作廢都在資料庫，先上就先生效。

## 上線

每一步都看到「要看到」的結果才做下一步；不符就停，把結果拿回來比對。

1. 跑 `supabase/review/notification-reliability-precheck.sql`（只讀）。要看到：每一列 ok 都是 true。記下兩列「指紋」。
2. 執行 `supabase/review/notification-reliability.sql`。要看到：沒有錯誤。出現 lock timeout 代表什麼都沒改，等幾分鐘再試。
3. 跑 `supabase/review/notification-reliability-verify.sql`（只讀）。要看到：每一列 ok 都是 true，兩列「指紋」和第 1 步相同。
4. 留存正式站目前的 store-maintenance，再把 `notification-reliability-worker.patch` 套到同一份程式並部署。正式站的內容和 repo 的 `supabase/production/store-maintenance` 不同時先停。
5. 部署後約 15 分鐘看後台「排程與備份」：待傳通知有在減少，備份狀態照常。隔天早上確認當天備份是「完成」。

## 退回

- SQL：跑 `supabase/review/notification-reliability-rollback.sql`，再跑一次預檢，兩列「指紋」要和上線前一樣。已作廢的等候提醒會刪掉，其餘待送的留著。
- store-maintenance：不用跟著退；要退就部署留存的版本。

## 會看到的不同

- 台灣時間 22:00–10:00 沒有「待核對」「待交付」提醒，10:00 後才送。新訂單、付款回報等其他通知照常。
- 沒收到 Discord 回應而重送的，開頭會寫「可能重複」。
- 後台多一個「送達未確認」筆數。

## 已知限制

- 送出後才斷線的，無法知道 Discord 有沒有收到，所以仍可能重複，只能標示。
- 中斷滿 3 次就停止。整批領走後連續三次都中斷時，還沒輪到送的也會停止，會列在後台「需處理的傳送失敗」。
- 只部署新程式、還沒套 SQL 時，送出前重驗、夜間延後和租約都還不會生效。

## 測試了什麼

- `tests/notification-reliability-20261230.test.mjs`：本機 PGlite 假資料，含新舊程式和新舊資料庫四種搭配。
- `scripts/pg16-notify-rehearsal.mjs`：本機臨時的 PostgreSQL 16，兩個連線同時領取、租約逾時、連續中斷、夜間交界、套用和退回。

還沒驗證：正式資料庫和正式版 store-maintenance 是否與 repo 相同、排程實際執行、真的 Discord 訊息。
