# 第二波上線順序與退回步驟（2026-12-26 草稿，尚未執行）

分支 `claude/friendly-cray-wave2-v2`：最新 main（外觀、條款、商品清單、買前摘要都已上線）→ 商品標示、訂單、付款規則、會員中心（含付款期限文字）。
每一步都要店主同意才做。一次只上一種東西：網站程式、通知程式（Edge Function）、SQL 不在同一個時段上。前一步確認正常再做下一步。

## 上線前

1. 已完成：外觀、條款文字、商品清單、買前摘要都已上線（2026-12-27）。
2. 先把當時最新的 main 合進本分支，重新打包，`npm test`、下單情境、瀏覽器檢查重跑一次。
3. 記下目前正式版的 commit，退回時用。
4. 確認每日備份成功、時間在 24 小時內。
5. 已完成：後台新條款已生效，版本 2026-12-27。之後若要再換，條款內容和版本一起換，另外排時段。

## 第一步：網站程式

- 合併到 main 就會自動部署。合併後開首頁、商品目錄、商品詳情、結帳頁、購買須知、會員頁、後台各看一次。
- SQL 還沒套用也能用：前台沒有未付款筆數設定時不寫數字；後台付款時間顯示「無法判斷」；會員編號、總覽等 Jacky 專用資料會說明尚未啟用或不顯示。
- 退回：在 main 建立還原 commit（revert），不改寫歷史。資料庫不用動。

## 第二步：通知程式（store-maintenance）

- 先部署，再套下面會寫新通知的 SQL。順序反過來，新提醒會顯示成一般「系統提醒」。
- 部署後等下一次排程，確認 Discord 通知結尾有編號、每日備份照常。
- 退回：重新部署上一版。如果 SQL 已經套用，要先退 SQL，等佇列裡的新通知送完再退程式。

## 第三步：SQL

套用前先唯讀確認付款寬限已經在資料庫裡，結果要是 `true`；不是就停，不要往下做：

```sql
select to_regprocedure('private.checkout_report_until(jsonb)') is not null as payment_grace_ready;
```

`payment-grace.sql` 紀錄上 12/11 已經套用，不用再套，也不要退回：後面兩支都要靠它。

一支一支套用。每支做完，用測試帳號確認下單、回報、取消和後台訂單正常，再套下一支。檔案都在 `supabase/review/`。

| 順序 | 檔案 | 做完確認 | 退回檔 |
|---|---|---|---|
| 1 | checkout-notify-isolation.sql | `select * from private.checkout_isolation_status()`：`required` 是 true 的都要是 ok；選用函式（false）可以是 ok 或 absent | checkout-notify-isolation-rollback.sql |
| 2 | checkout-safety-f1-f3-f4-f5.sql | 同一個查詢，5 項全部是 ok，不能再有 absent | checkout-safety-f1-f3-f4-f5-rollback.sql |
| 3 | checkout-report-version.sql | 測試單：後台開著訂單時送出付款回報，舊畫面按取消會被擋；重新打開後仍可取消 | checkout-report-version-rollback.sql |
| 4 | order-wait-reminders.sql | 排程 `wj-order-wait-reminders` 剛好一個 | order-wait-reminders-rollback.sql |
| 5 | order-rules-and-timing.sql | 結帳頁顯示未付款筆數；新訂單的後台付款時間有內容 | order-rules-and-timing-rollback.sql |
| 6 | member-numbers.sql | 照檔案開頭三步做；身分登記由店主自己填，不存進 repo | member-numbers-rollback.sql |
| 7 | member-contacts.sql | 後台客戶名單可以篩選、用訂單編號找得到會員 | member-contacts-rollback.sql |
| 8 | member-overview.sql | 客戶總覽有數字 | member-overview-rollback.sql |

套第 3 支之前，請店主先重新整理後台頁面（舊畫面還開著的話，客人回報後按按鈕會被擋）。

**第 3 支還沒套用的期間**：新後台按「取消訂單」會先重讀一次，看到新回報就停下來。但「最後一次讀取」到「寫入取消」之間，仍可能剛好有客人回報付款，訂單會變成已取消而且已回報。這個空檔要套完第 3 支才完全關上。舊網站本來就有，而且更大（舊後台不會先重讀），所以不擋第一步上線，也不用停用取消功能。

- 第 3 支盡量和網站程式同一天套完（仍照上面的順序，前一步正常再做下一步）。
- 套完之前，每次取消訂單後，重新打開那張單再看一次有沒有新的付款回報；有就先核對款項，不要直接當成已取消處理。

另有一支不在這一波裡、可以之後再套：`admin-checkout-paging.sql`（後台自助訂單清單「載入更多」，退回檔 `admin-checkout-paging-rollback.sql`）。和上面八支的先後不影響，沒套用時後台只顯示已列出幾筆。

八支和它們的退回檔，等資料庫的鎖都最多 5 秒；等不到就整份退回，什麼都不會改，稍後再試即可。第 6、7 支會短暫鎖住會員資料，請在人少的時候執行。

第 2、3 支之間不做人工取消：後台先不要按「取消訂單」，等第 3 支套完、確認正常再恢復。

第 2 和第 4 支要在同一個時段做完，否則沒有「回報太久沒核對」的提醒。

## SQL 退回

- 從最後套用的那支往前退，只退到出問題的那支。退回檔都可以重跑。
- 退會員編號、聯絡管道之前，先匯出資料（語法在退回檔開頭）。退掉後編號不能還原。
- 退回不等於完全還原：
  - `private.checkout_failures`（通知隔離的錯誤紀錄）刻意保留，方便查原因，不影響功能；確定不需要再手動刪。
  - 退回會員編號會刪掉編號、身分登記、測試帳號登記和店主操作紀錄，重新套用也不會是原本的資料。
- 訂單和已經送出的通知不會刪。
- 反過來，如果退回舊網站、但保留第 3 支 SQL：客人回報後，舊後台只把訂單關掉再開仍會一直被擋，要先按訂單清單的「重新載入」再開。
- 網站程式不用跟著退，和第一步「SQL 還沒套用」時一樣。

## 什麼時候要退

下單、回報、取消其中一項失敗；訂單狀態或庫存不對；後台打不開；同一個錯誤連續出現。先退最後做的那一步，再查原因。

## 還沒驗證

正式資料庫與 repo 是否相同、排程實際執行、真的 Discord 訊息、正式後台登入、iPhone 真機、LINE 內建瀏覽器、Safari。
