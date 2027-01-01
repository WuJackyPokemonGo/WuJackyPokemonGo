## 2027-01-01 #262 第十三輪送審：修 GPT 第十二輪退件（Claude；分支 claude/cardless-round-up，草稿，未合併、未部署，SQL 未執行）

- 退回最低消費「完成後」才從舊後台畫面送出的發券、全館活動：只要帶著最低消費就擋下，請店主重新讀取。已發過的同編號重送不受影響；重新套用時自動拿掉這個檢查。
- 並行測試：7 位客人各用自己的 Email、商品和折扣，與退回同時下單；折扣表被占住超過 5 秒時退回中止、什麼都沒變。
- 說明改正：同編號重送比的是換算後的實際門檻。

## 2027-01-01 #262 第十二輪送審：修 GPT 第十一輪退件（Claude；分支 claude/cardless-round-up，草稿，未合併、未部署，SQL 未執行）

- discount-minimum-rollback.sql：檢查前先鎖住訂單和折扣，到退回完成才放；鎖不到就放開重試，不和前台互相卡死。退回途中才送到的發券、全館活動，不能寫進有最低消費的折扣。
- 完成前就退款的訂單用過的折扣，改成中止退回；不再改期限。完成過的訂單照樣可以退回，折扣資料一個字都不動。
- discount-minimum.sql：套用前發的折扣，用原請求重送算同一張。
- 並行測試補上退回和取消、作廢退款、發券、下單同時進行。

## 2027-01-01 #262 先修 GPT 第十一輪已查到的兩項（Claude；分支 claude/cardless-round-up，草稿，未合併、未部署，SQL 未執行）

- discount-minimum-rollback.sql：有最低消費的折扣正被還可能取消的訂單用著就中止，並列出訂單編號；不然訂單取消後，折扣回到客人手上會變成沒有門檻。已完成的訂單可以退回；已退款的順便設成到期。
- discount-minimum.sql：沒帶清單（seen）的舊網頁，只能送給還沒有任何折扣的客人，其他擋下。

## 2027-01-01 #262 第十一輪送審：修 GPT 第十輪退件（Claude；分支 claude/cardless-round-up，草稿，未合併、未部署，SQL 未執行）

- 防重複發券：按下送出的當下就記住店主看到的清單，之後才更新出來的折扣不算看過，會先停下來。
- discount-minimum.sql 草稿加上伺服器核對：同一位客人一次處理一張，清單有店主沒看過的折扣就擋下（兩台裝置、沒有分頁鎖也有效）。舊網頁沒帶清單照舊。status 多回 guard。
- 資料庫還沒套用而瀏覽器又沒有分頁鎖、或缺少必要功能時，停用送出並說明。
- 雜湊算不出來就不送，不再拿原文代替。瀏覽器存不了紀錄時，確認視窗和提醒都會寫明。
- 有「不確定」的折扣時，不再同時寫「還沒送過折扣」。

## 2027-01-01 #262 第十輪送審：修 GPT 第九輪退件（Claude；分支 claude/cardless-round-up，草稿，未合併、未部署，SQL 未執行）

- 折扣送出或收回成功後，先重讀清單、確認視窗還開著才通知；中途關窗只發中性通知。
- 還沒在清單上看到的折扣記在這個瀏覽器（編號、金額文字、時間、內容雜湊，不含原因），重新整理、換分頁後還在；真的列在開著的視窗裡才清掉。客人頁會列出「不確定」的那幾張，可以移除提醒。
- 送出前重讀清單：有剛才沒看到的折扣就先停下來，看過再按一次才是新的一張。同一位客人一次只有一個分頁能送。
- 較舊的讀取失敗不會蓋掉較新的清單和填到一半的表單。
- 驗收：settled() 不等更早就掛著的無關請求；E13 補上述情境。

## 2027-01-01 #262 第九輪送審：修 GPT 第八輪退件（Claude；分支 claude/cardless-round-up，草稿，未合併、未部署，SQL 未執行）

- 客人頁的折扣：每個視窗自己讀設定，欄位、確認文字和送出的資料用同一份；舊視窗晚到的回應不會漏掉最低消費，設定頁讀不到也不影響會員頁。
- 送出或收回折扣時關掉視窗：只發中性通知，不說已送出或已收回；開著的是同一位客人就自動重讀清單，填到一半的表單留著。清單上還沒看到的那一張再送一次，會沿用編號，不會變兩張。
- 會員視窗點訂單：別的動作還沒完成時，視窗留著並說明，不再先關掉。
- 驗收：攔截要同時符合 RPC 名稱和動作、5 秒攔不到就失敗、放行只等指定的請求；新增 E13，E12 補畫面斷言。

## 2027-01-01 #262 第八輪送審：修 GPT 第七輪退件（Claude；分支 claude/cardless-round-up，草稿，未合併、未部署，SQL 未執行）

- 購物餘額和折扣的「資料庫還沒套用」不再記成共用狀態：關掉的視窗晚到的錯誤，不會讓之後的會員看不到那一區。
- 會員視窗的訂單和修改紀錄改成獨立讀取，不等後台操作鎖；讀不到會寫明並可再讀一次。
- 關窗後的中性通知直接送出，不經過錯誤關鍵字判斷，會員叫 Gateway 也不會變成連線逾時。
- 驗收：E11 把切回、恢復連線、返回頁面拆開，各測「關掉後才觸發」和「查詢途中關掉」；新增 E12；等待改看計數，不靠固定時間。

## 2027-01-01 #262 第七輪送審：修 GPT 第六輪退件（Claude；分支 claude/cardless-round-up，草稿，未合併、未部署，SQL 未執行）

- 會員視窗不管按「關閉」、Esc 或返回鍵，都在 close 事件移除，購物餘額的計時器、監聽和還在路上的查詢一起作廢。只有最後打開、還開著的會員視窗能改畫面和發通知。
- 動作送出後、回應還沒到就關掉視窗：只請店主重新開啟這位客人看最新狀態，不提要不要退錢。
- 後台驗收改用真的訊息視窗、錯誤說明和等待狀態；新增 E11（按鈕／Esc 關閉後重開），E10 補「讀取前延遲」，不再固定等 500 毫秒。

## 2026-12-31 #262 第六輪送審：修 GPT 第五輪退件（Claude；分支 claude/cardless-round-up，草稿，未合併、未部署，SQL 未執行）

- 後台購物餘額的查詢都編號：較新的結果用上後，或切走、斷線、做了別的動作後，舊回應不能再改畫面。看過已結案的退款（完整編號）不會再變回待處理。
- 「現在去退錢」：狀態從送出查詢起算 10 秒內有效，到期由專用計時器收掉，查到新結果才續期，總共最多 60 秒。開始後還在確認時寫「先不要退錢」。
- 有待處理的退現金時，不能再預留；做別的餘額操作或出錯都會先收掉付款指示。付款和取消確認都寫「一次只用一個畫面退款」那段提醒。
- 取消加回的明細列出原退款方式；並行測試補上同編號重送退款歸還。
- 日文條款草稿：第 8、10、17 條照 Dot 的修正文，補上第 18 條；仍只是註解，不會寫入。日文要等 18 條全部備妥再上線，做法寫在檔案開頭。
- 等 Jacky 決定：部分退款時餘額的比例、尾差，以及應退現金 0 元的流程。

## 2026-12-31 #262 第五輪送審：修 GPT 第四輪退件（Claude；分支 claude/cardless-round-up，草稿，未合併、未部署，SQL 未執行）

- 跨頁取消：取消退現金時，資料庫在鎖內比對畫面看到的開始時間，舊畫面一律擋下、不加回；已開始的還要帶「查過付款紀錄、沒有退出去」才加回。
- 「現在去退錢」只在開始後又查過一次、還是同一筆時顯示。切走、斷線、回應太慢（10 秒）、出錯、過 60 秒或別頁有變動，就先收掉，再查同一筆。通知裡不放付款指示。
- 同一天、同方式、末 5 碼相同的第二筆真退款：先記為已付款（不能取消加回），店主寫說明才結案，紀錄會連到另一筆。
- 明細列出退款編號（完整編號前 8 碼，只供核對）。原因欄只放行格式正確的 WJ-MMDD-XXXX。
- 並行測試移進 repo：`bash scripts/member-credit-race/run.sh 3`（PostgreSQL 16，假資料）。
- 等 Jacky 決定：部分退款時餘額的比例、尾差，以及應退現金 0 元的流程。條款草稿和預設值都沒動。

## 2026-12-31 #262 第四輪送審：修 GPT 第三輪退件（Claude；分支 claude/cardless-round-up，草稿，未合併、未部署，SQL 未執行）

- 退現金多一步「開始退款」：預留 → 開始退款 → 店主退錢 → 填時間和交易序號末 5 碼。每筆有退款編號。只有第一個按到「開始退款」的畫面會顯示現在去退錢；重送、別的分頁、重新整理都只說這一筆現在的狀態，已確認或取消的寫「不要再退錢」。資料庫保證不重複扣帳，保證不了外部不重複轉帳，店主仍要核對付款紀錄。
- 序號末碼一律 5 碼。原因欄不收連續 10 位以上的數字（日期、訂單編號除外）；其他寫法靠畫面提醒。
- 需要存到整百時，同意語言必須是 zh／en／ja，沒有就不成立；換語言要重新勾。不送 credit 的舊網頁照舊成立。
- 已取消的訂單在後台寫明餘額有沒有自動歸還、能不能恢復；原本的擋法沒有放鬆。
- 條款草稿：日文第 8、10、17 條和中英同步。上限用 terms-limit-12000.sql（取自 PR #187；中文 6,000、英文 12,000），要先套用。
- 等 Jacky 決定：部分退款時餘額要不要強制照比例還、尾差怎麼算。可選方案已備好（credit_rules.over_suggest 改成 confirm，超過建議要再確認），預設 allow，不影響現在的行為。

## 2026-12-31 #262 第三輪：修 GPT 複審退件的 A、B 兩個 P0（Claude；分支 claude/cardless-round-up，草稿，未合併、未部署，SQL 未執行）

- 已併入含 #260 的最新 main。
- 退款歸還：要先記錄實際退款才能還餘額。還過餘額的訂單不能撤回退款或恢復交付（資料庫觸發器擋住所有路徑）；要恢復，先按「撤回退款歸還」扣回，客人花掉了不夠扣就拒絕。鎖的順序一律先訂單、再會員。
- 退現金改成兩段：先預留（馬上扣住，結帳和別的退款都用不到）→ 店主自己退錢 → 填實際退款時間和交易序號末 4～8 碼確認；沒退成就取消加回。每位會員一次一筆；同日、同方式、同序號末碼不能重複確認。
- 退某張單的差額要填訂單編號，不能超過那張單多付、還沒退的；不填就是退會員餘額。
- 同意文字存在資料庫（credit_consent_texts），中英日原文不能改；網頁送來的版本不是目前這版就不成立。以後改同意文字，要同時換 ROUND_UP_VERSION 並在資料庫新增一版。
- 沒有送 credit 的舊網頁照舊成立訂單，但不會自動發差額。
- 條款草稿：第 10 條增補和第 17 條的折抵說明換成 Jacky 12/31 核准的三語文字，結帳和會員頁說明同步；第 17 條補回正式條款原有的「不可轉讓」「部分退款按比例」。仍不能執行；英文會超過後台 8,000 字上限，要先放寬。
- 檢查：同第二輪，另在 PostgreSQL 16 做並行測試。未驗證：正式環境、iPhone 真機、Safari、LINE 內建瀏覽器。

## 2026-12-31 #262 第二輪：GPT 複審的 P0／P1 和無卡差額新規則（Claude；分支 claude/cardless-round-up，草稿，未合併、未部署，SQL 未執行）

- 名稱全站改成「購物餘額」（Store credit、ストアクレジット）。無卡差額預設轉成購物餘額；要退現金請客人聯絡官方 LINE @WuJacky。取代先前的「不退現金」。
- 流水帳每一筆分開記「客人多付的現金」和「店家補償」。客人只看到一個數字，後台看得到兩個。下單先扣店家補償，客人的錢留到最後；歸還先還客人的現金（Jacky 12/31 已確認）。
- 後台客人頁面，只有店主：店家補償、客人多付的現金、已退現金（LINE Pay／街口／轉帳，只記錄並扣回，不會付款）、退款歸還餘額（限這張單用掉的，可分次）、兩種更正。
- 退款規則（Jacky 12/31）：實付退現金，用掉的餘額還成購物餘額。目前維持人工，private.credit_rules.refund_mode＝manual；full 可自動處理整筆退款，沒有後台按鈕，要改須另外授權。
- 自動發差額收緊：要有同意紀錄、客人已回報、金額等於應存、沒有可疑提醒。同意紀錄存時間、條款版本、文字版本（ROUND_UP_VERSION）、付款方式和金額。
- 促銷最低消費：新檔 discount-minimum.sql（-precheck、-rollback）。折 100 預設滿 101，每次可設定；沒到門檻不套用也不會用掉。已發出去的折扣維持沒有門檻。
- 日文：購物餘額和無卡存款的段落在結帳頁、會員頁會顯示日文，其他部分照舊英文。整份日文條款還沒有；設定有 terms_ja 且版本相同時才顯示。
- 會員明細一次 20 筆，可以往前看全部。餘額讀不到會說讀不到，不顯示 0，下單也不帶餘額。
- cardless-round-up-terms.sql 改成新規則的中英條款草稿，仍然不能執行；第 17 條整條替換。
- 上線順序：網頁 → member-credit.sql → discount-minimum.sql；條款同一天。都要 Jacky 同意。
- 檢查：tests/member-credit-20261231、tests/member-credit-db-20261231、tests/discount-minimum-20261231、scripts/member-credit-check.cjs、scripts/checkout-admin-acceptance.cjs 的 E1～E7。未驗證：正式環境、iPhone 真機、Safari、LINE 內建瀏覽器、日文母語者。

## 2026-12-31 補償餘額第一階段＋無卡存款存到整百（Claude；分支 claude/cardless-round-up，草稿，未合併、未部署，SQL 未執行）

- 會員的補償餘額用流水帳記（發放、鎖住、使用、歸還、更正），餘額＝加總。沒有門檻和期限、可分次用，每筆訂單至少付 1 元；先套最優惠的全館或個人折扣，再扣餘額。
- 無卡存款只折到剛好整百且大於 0，折不到就留著；應付有零頭時，會員勾同意後存到整百，差額在確認收款時自動轉成餘額。訪客和超過銀行每日上限的維持原本的提醒。
- 金額由資料庫算，網頁只顯示；看到的金額不同就不成立、請客人再看一次。訂單沒收款就取消或逾期，餘額自動歸還一次；收過款的取消和退款都不自動歸還，也不收回差額，由店主人工處理（規則還沒定）。
- 開關在資料庫：沒套用 member-credit.sql 時，網頁和以前完全一樣。
- 會員頁有「補償餘額」和增減紀錄。後台客人頁面可看，只有店主能補償或更正。後台訂單和 Excel 列出實際收到、貨款、轉餘額三個數字；沒有自動轉餘額時寫明原因。
- 草稿 supabase/review/member-credit.sql（-precheck 只讀、-rollback 退回；需要先有 discounts.sql）；member-credit-convert.sql 把一張沒用過的 NT$100 會員折扣轉成餘額（-rollback 退回）。cardless-round-up-terms.sql 的條款文字已過時，等重寫，現在執行會中止。
- 暫定文字：checkout-service.mjs 的 ROUND_UP_TEXT.rule、given 和 CREDIT_TEXT，等定稿。
- 檢查：tests/member-credit-20261231、tests/member-credit-db-20261231、scripts/member-credit-check.cjs、scripts/checkout-admin-acceptance.cjs 的 E1～E5。未驗證：正式環境、iPhone 真機。

## 2026-12-31 商品和背景改用官方名稱（Claude；分支 claude/friendly-cray-official-names，接在 note-order-polish 後面，未合併、未部署，SQL 未執行）
- 「冠軍色背」→「Champions 聯名色背」（32 件）、「遠古復甦」→「昔日殘影」（7 件，圖鑑 6 款）、人孔蓋 41 款標示異色，另有 4 件個別修正，共 84 件。每件改前改後、背景編號、地圖點位和沒改的項目在 docs/PRODUCT-OFFICIAL-NAMES-20261231.md。
- 商品文字只有 SQL 草稿：supabase/review/product-official-names*.sql（預檢、主檔、核對、退回）。現況和預期有一件不同就整批不改。
- 程式新舊名都認得，可以先上程式、後改資料：搜尋（商品、圖鑑）、自動排序、售罄留在原位、搜尋建議、日韓商品名、說明的英文翻譯。
- 圖鑑 BG-0288 中文名改用官方的「Pokémon Champions 聯名活動」；沒有新增背景。
- 驗收：tests/official-names-20261231.test.mjs（新舊品名各跑一次；SQL 改、核對、退回）、scripts/pg16-names-rehearsal.mjs、scripts/official-names-check.cjs（320／390／1366、九種語言）。
- 待驗收：正式資料庫的預檢、手機真機、日韓名稱請母語者看過。

## 2026-12-31 立即購買時先登入，回來仍是那一件（Claude；分支 claude/buy-now-keep-after-login，未合併、未部署）

- 沒登入按「立即購買」，去登入／註冊／重新登入／改密碼後，回來仍是原本那一件和原數量，不會變成結帳購物車；購物車不變。
- 原因：登入往返的網址沒有帶 buy=now。現在集中在 signin-return.mjs：只認固定的 next=checkout、buy=now 和支援的 lang，不接受任意網址。
- 從結帳過來的會員頁：頁首改成「← 返回結帳」（回到同一次購買），未登入時多一句「登入後會回到結帳。」；其他情況照舊。
- 商品和數量仍在這個分頁的 sessionStorage，超過 2 小時照舊說明選擇已失效。
- 註冊目前直接登入，不用收確認信。日後若開啟 Email 確認，從信件開的新分頁帶不到這次的選擇，要另外處理。
- 檢查：tests/buy-now-login-20261231.test.mjs、scripts/buy-now-login-check.cjs。未驗證：iPhone 真機、LINE 內建瀏覽器、正式環境的真實登入。

## 2026-12-30 訂單成立後步驟 01 改成這張訂單；備註缺欄不再當成「無」（Claude；分支 claude/friendly-cray-note-order-polish，接在 note-full 後面，未合併、未部署）

- 結帳頁：訂單成立後，步驟 01 改成「本次訂單已成立」，商品明細預設收合，不再出現「購物車目前是空的」和 NT$ 0。取消、退款、過期各有自己的標題；重新打開的舊訂單寫「訂單已成立」。
- 購物車另留入口：還有商品時寫剩幾項並通到購物車，空的就回賣場。登入的人換了，商品明細和訂單內容一起收起。
- 結帳頁本來就只有中英文，其他七種語言用英文。
- 後台「現在要處理」：伺服器回傳的列缺備註欄時改去補讀，讀不到寫讀取失敗；只有明確的空值才寫「無」。
- 檢查：scripts/checkout-ordered-step-check.cjs、tests/admin-order-note.test.mjs。未驗證：正式環境、iPhone 真機、Safari。

## 2026-12-29 後台備註顯示全文，沒寫也寫「無」（Claude；分支 claude/friendly-cray-note-full，未合併、未部署）

- 清單的客人備註改成全文、保留換行（最長 2,000 字），不用點開。沒寫的顯示淡色「📝 客人備註：無」。
- 三種狀態分開：讀取中、讀取失敗、真的沒有。沒回傳的那一張也算讀取失敗，不會寫「無」。
- 原本漏掉、這次補上：總覽「等客人付款」、會員頁的訂單、客人頁時間軸、CRM 卡片的網站訂單。原本就有、改成全文：現在要處理、完整訂單清單、自助下單訂單（各狀態和搜尋）。
- 確認視窗都附備註：確認收款（含少收再確認）、完成交付、取消訂單、開 8591 賣場、海外已聯繫、變更狀態、退回入庫。瀏覽器內建視窗超過 300 字或 12 行會截短並寫明全文在訂單上方。
- 手動訂單的「訂單備註」名稱不變，沒寫也顯示「無」。自助單用 WJ 編號或下單時寫入的聯絡欄格式分辨。沒有新增 SQL。
- 檢查：tests/admin-order-note.test.mjs、scripts/admin-notes-check.cjs。未驗證：正式後台、iPhone 真機、Safari。

## 2026-12-29 會員中心顯示手上的折扣（Claude；分支 claude/friendly-cray-discounts-and-home，未合併、未部署）

- 會員中心在「我的訂單」前多一塊「我的折扣」：折多少、使用期限（台灣時間）、結帳自動套用、限用一次。沒有折扣就整塊不顯示；讀不到會說讀不到並可重試，不說成沒有折扣。
- 只用現有結帳設定回傳的個人折扣，沒有新增 SQL；開頁沿用本來就會讀的那一次，不多送請求。原因欄不顯示。能不能用、折多少以結帳時伺服器算的為準。
- 用過、收回、過期的不顯示；頁面開著時到期會自己收起，從結帳頁返回或切回分頁時重讀。舊頁面配新程式也能用。
- 檢查：tests/member-discounts-20261229.test.mjs、scripts/member-discounts-check.cjs。未驗證：iPhone 真機、Safari、LINE 內建瀏覽器、正式環境。
## 2026-12-29 首頁隱私說明補兩段（Claude；分支 claude/friendly-cray-privacy-note，未合併、未部署，文字 Jacky 已同意）

- 首頁頁尾「隱私說明」展開後多兩段：會員結帳時暫時記錄結帳步驟、用匿名統計估算最近 5 分鐘人數。九種語言都有，原本那段不變。
- 要和「正在結帳」「正在逛」一起上線，不能單獨先上。商品目錄頁尾的隱私說明這次沒有改。
- 檢查：tests/privacy-note-20261229.test.mjs、scripts/privacy-note-check.cjs。未驗證：iPhone 真機；外語未經母語者確認。

## 2026-12-29 後台「正在逛」（Claude；分支 claude/friendly-cray-active-visitors，未合併、未部署，SQL 未執行）

- 今日總覽「正在結帳」下面多一塊「正在逛」：最近 5 分鐘有動作：約 N 人。匿名，看不到是誰、看了什麼。
- 沿用現有匿名統計：網站前端沒有改、請求沒有增加。伺服器收到事件時，多記該分頁隨機值（加鹽雜湊）最後一次動作的時間，5 分鐘後不算並清掉；和每日統計的雜湊不同，對不起來。
- 停著超過 5 分鐘沒動作、停用統計、瀏覽器開啟不追蹤的人不算；自稱爬蟲的不算。讀不到寫「讀不到」；統計關閉時寫已關閉，不寫 0 人；到每日上限（2 萬個事件）會說明人數可能更多。
- 草稿 supabase/review/active-visitors.sql，先跑 -precheck（只讀），退回檔 -rollback。track_store_event 只加一句，原文要剛好找到一次，否則整份中止；這一句出錯也不影響統計。原有統計數字不變。
- 改到 track_store_event 的其他 SQL（例如重跑 supabase/production/analytics.sql）會把這一句蓋掉，之後要重跑本檔。
- 補驗：CSV 匯入改既有商品售價的提醒，已用瀏覽器實際點過。
- 上線、確認、退回的步驟和隱私說明草稿：docs/DEPLOY-ACTIVE-CHECKOUT-20261229.md。「正在結帳」也補了只讀的 active-checkout-precheck.sql。已併入首頁加速 v3 的 c2dcbe78（含商品短網址）。
- 檢查：tests/active-visitors-20261229.test.mjs、scripts/active-checkout-check.cjs。未驗證：正式環境、實際爬蟲。

## 2026-12-28 後台「正在結帳」（Claude；分支 claude/friendly-cray-active-checkout-v2，未合併、未部署，SQL 未執行）

- 今日總覽多一塊「正在結帳」：哪位會員、看購物車／填資料／送出中、幾分鐘前，旁邊寫已下單未付款幾筆。看著總覽時每分鐘更新。讀不到會寫「讀不到」，不會顯示成沒有人。
- 只記已登入會員打開結帳頁：每人一列、覆寫、不留歷史。只有最後時間、步驟、這次開頁的隨機代號（分辨兩個分頁）。訪客、購物車內容、IP、裝置都不記。
- 前景每 60 秒回報一次，切到背景就停；成立訂單、離開、登出就移除，沒通知到的 5 分鐘後不列。過期的列在下一位會員回報時清掉，有 pg_cron 時另外每 15 分鐘清一次。
- 回報失敗、逾時、SQL 還沒套用都不影響結帳，也不補送；伺服器拒絕就停，連續三次沒回應也停。登入憑證過期時略過，不去更新憑證。
- 改商品售價（單件編輯、CSV 匯入）、改收款設定時，儲存前提醒有誰在結帳、幾筆未付款，不擋儲存。收款帳號在下單當下就存進訂單，所以提醒寫「已成立的訂單仍顯示舊帳號，舊帳戶先不要停用」。
- 草稿 supabase/review/active-checkout.sql（退回檔 -rollback）：不改既有函式。新舊前端和新舊 SQL 互配都能下單。
- 檢查：tests/active-checkout-20261228.test.mjs、scripts/active-checkout-check.cjs（OLD=<舊版網站目錄> 加驗舊前端；OUT=<目錄> 存 390 寬截圖）。未驗證：iPhone 真機、Safari、LINE 內建瀏覽器、正式環境。
## 2026-12-29 首頁補付款方式、交付時間、保固（Claude；分支 claude/friendly-cray-discounts-and-home，未合併、未部署）

- 首頁三張入口卡後、頁尾前多三行：付款、交付、保固，整區一個連結到購買須知。第一屏和商品目錄卡片的位置不變。
- 付款只列結帳設定目前開放的台灣付款方式，海外請看購買須知；讀不到就寫「以結帳頁為準」，不猜。往下滑、接近這一區才讀一次設定，停在第一屏的人不讀。
- 交付（確認收款後預計 24～48 小時）、保固（7 天）寫在 index.html；條款改了要一起核對（home-info.mjs 開頭有對應條號）。
- 這一區在畫面外時先不排版，接近才畫，避免拖慢首頁載入。
- 九種語言都有。沒有動語言判斷。商品頁「買了會收到什麼」不寫交貨時間的規則不變。
- 檢查：tests/home-info-20261229.test.mjs、scripts/home-info-check.cjs。未驗證：iPhone 真機、Safari、LINE 內建瀏覽器、正式環境；日韓越泰印西葡翻譯未經母語者確認。
## 2026-12-29 付款說明更清楚（Claude；分支 claude/friendly-cray-pay-clarity，未合併、未部署；不動 SQL、條款和付款期限）

- 無卡存款：選的時候先說要帶現金到哪家 ATM、多久內付清；訂單頁寫清楚 ATM 操作、存不進去怎麼辦。中國信託的按鈕文字依銀行官網；國泰世華的按鈕文字沒查到，不寫。
- 金額有零頭（一般 ATM 只收鈔票）或超過銀行每日 3 萬元上限時，選付款方式和訂單頁都先提醒。
- 帳號每 4 碼分開顯示，複製仍是完整數字；英文介面銀行寫英文名加中文招牌名。
- 訂單頁寫明關掉後怎麼回來；會員頁「我的訂單」列出付款和回報期限。
- 自動取消的訂單說明下一步；已回報、已取消的訂單不再顯示按了沒用的「取消未付款訂單」。
- 瀏覽器封鎖網站資料時，會員頁說明原因，商店和購買須知照常運作（page-storage.mjs，scripts/blocked-storage-check.cjs）。
- 檢查：tests/pay-clarity-20261229.test.mjs、scripts/pay-clarity-check.cjs。

## 2026-12-29 分享連結不改客人記住的語言（Claude；分支 claude/friendly-cray-share-locale，未合併、未部署）

- 語言分兩種：「記住的語言」（localStorage wj_store_locale）只有客人自己切換才會改；「這次造訪的語言」（sessionStorage wj_visit_locale，只在這個分頁）跟著分享連結或 ?lang= 走。共用程式：visit-locale.mjs。
- 判斷順序：網址 ?lang= → 商品分享連結沒帶 lang 顯示繁中 → 這次造訪 → 記住的 → 手機語言。
- ?lang= 連結不再覆蓋已經記住的語言；從來沒有記住過、第一頁就帶 ?lang= 的客人照舊會記住。
- 瀏覽器擋住儲存時，站內連結、首頁商品卡片和切換語言後的網址會帶 lang，下一頁和重新整理才不會變語言。儲存正常時網址和以前一樣。
- 對外的商品分享網址不變：中文不帶 lang。
- 檢查：tests/share-locale-20261229.test.mjs、scripts/share-locale-check.cjs（ROOT 用打包目錄）。

## 2026-12-28 首頁只載目前語言的翻譯（Claude；分支 claude/friendly-cray-speed-v3，未合併、未部署）

- 首頁程式不再帶九種語言的整份字典：assets/landing.bundle.js 394 KB → 117 KB（gzip 104 → 41 KB）。日文等七種語言各有一個 assets/i18n/<語言>.json（gzip 約 12～14 KB），只下載目前這一種；中文、英文不用下載。
- 實測（CPU 慢 5 倍、200 KB/s、延遲 100 毫秒，各 7 次取中位數）：中文首頁商品出現 2.65 → 2.10 秒，可操作 1.68 → 0.92 秒；日文 2.90 → 2.33 秒、1.74 → 1.05 秒。日文的第一次畫面慢約 0.07 秒。
- 併入折扣後重量（各 5 次）：主要內容顯示時間（LCP）中文持平，西、日文慢 8.6%（約 0.07 秒），都在 10% 以內。
- 商店沒有改：同樣做法試過（各 5 次），商品出現只快 9～12%，不到 15%。
- 切語言不用重新整理。字典 6 秒內載不到（會再試一次）就先用中文；記住的語言、網址、到其他頁的語言都不變，再選一次或重新整理會再試。
- 改翻譯後照常跑 npm run build，會重新產生字典檔和版本號；check-site 會檢查有沒有漏。首頁打包改用 scripts/build-landing.mjs，其他頁面的打包檔沒有變。
- 檢查：tests/landing-dictionary-20261228.test.mjs、scripts/landing-dictionary-check.cjs（ROOT 用打包目錄；BASE 給改之前的目錄時，九種語言的畫面逐項比對）。未驗證：iPhone 真機、Safari、LINE 內建瀏覽器、正式環境。
- 2026-12-28 合併 main（商品短網址 #250）：首頁商品連結中文不帶 lang、其他語言帶；翻譯載不到而暫時顯示中文時，仍帶客人原本選的語言。切回中文會拿掉網址的 lang。

## 2026-12-28 折扣第一段：個人折扣、全館折扣（Claude；分支 claude/friendly-cray-discount-v2，未合併、未部署，SQL 未執行）

- 個人折扣只給會員，折金額或打折，用一次、可設期限，登入後結帳自動套用。全館折扣有開關、折數、起訖時間，預設關閉。兩種不疊加，用折最多的；一樣多用全館的。海外付款不自動折。
- 金額只由資料庫算（supabase/review/discounts.sql，退回檔 -rollback）。orders.public_subtotal_twd 存折後應付；原價和折扣記在訂單資料的 discount。private_adjustments_twd 仍只用在確認收款的折讓。
- 前端只負責顯示和比對：客人看到的金額和資料庫不同時不成立訂單，請客人看過再按一次。SQL 還沒套用時沒有任何折扣字樣。
- 套用前先跑 supabase/review/discounts-precheck.sql（唯讀），每列都要是 true。套用後要先登錄店主（檔案最後一段），沒登錄時誰都不能送或開。和第二波 SQL 先後都可以。
- 第二段還沒做：先用 Email 發給非會員、最低消費、部分退款自動按比例。
- 檢查：tests/discounts-db-20261228.test.mjs、tests/discounts-ui-20261228.test.mjs、scripts/checkout-acceptance.cjs 的 discounts 組、scripts/checkout-admin-acceptance.cjs D1～D4。

## 2026-12-28 後台重複匯入與圖片重試（Claude；分支 claude/friendly-cray-import-v2，未合併、未部署）

- CSV 匯入：沒填編號也沒填商品識別的新商品，和現有商品或同一份檔案的其他列內容相同時，預覽標「可能重複：WJ-xxxx」，要另外勾選才會匯入。只有名稱相同時只提醒。比對不看編號；入庫日期沒填就不比，因為上架時系統會自動補。
- 商品圖片：沒收到回應時再按一次「上傳圖片」，會沿用同一個圖片編號、先查上次有沒有成功，不會多出一張。同一個頁面內有效；重新整理頁面後請先看圖片清單。不自動刪除任何檔案。
- 自助訂單「載入更多」讀完後，總數比列出的多就提示有新的訂單，並有「重新整理清單」。
- 檢查：tests/admin-import-20261228.test.mjs（含 80.5 元不能直接買、付款期限前後 1 毫秒）、scripts/admin-flow-check.cjs 第 15～17 項。

## 2026-12-28 後台自助訂單清單超過 200 筆（Claude；分支 claude/friendly-cray-admin-paging-v2，未合併、未部署，SQL 未執行）

- 清單一次最多讀 200 筆。沒列完時，清單上方和最下面都寫「已列出 200／450，其餘請用搜尋」；搜尋結果滿 200 筆時寫可能還有更早的。200 筆以內和以前一樣。
- 草稿 supabase/review/admin-checkout-paging.sql（退回檔 -rollback）：套用後出現「載入更多」，每次再讀 200 筆。舊後台配新資料庫、新後台配舊資料庫都能用；和其他草稿先後不影響。
- 檢查：tests/admin-checkout-paging-20261228.test.mjs、scripts/admin-flow-check.cjs 第 15 項、tests/review-sql-sequence.test.mjs（十支依序套用再退回）。

## 2026-12-27 窄螢幕、手機橫向和放大字級（Claude；分支 claude/friendly-cray-a11y-v2，未合併、未部署）

- 放大到 200% 時不再整頁橫捲：商店底部結帳列、結帳頁長 Email、購買須知的語言和 LINE、圖鑑檢視切換列、頁尾 Instagram、英文付款進度、外語活動快訊標題列和分頁鈕。都是放不下才換行。一般字級只有地圖，以及窄手機上葡、印尼、西文的商店結帳列（原本按鈕就超出結帳列，改成兩排）會變。
- 購買須知：手機橫向（高度 500px 以下）頁首不固定，鍵盤移到的連結不會被蓋住。
- 地圖：縮放鈕、說明、來源移到地圖下面，不蓋住標記；來源連結高度至少 24px。地圖卡片在手機上高約 60～96px。
- 付款進度的目前步驟：清單項目裡放真的按鈕，名稱包含畫面上的字。
- 八種外語的「需要私訊確認價格或數量」補上傳訊息的意思；西、葡文付款期限寫明付清全額。
- 搜尋：「暗空」「暗黑蒼穹」和「紫黑」找到同一批商品；商品名稱和資料沒改。
- scripts/catalog-wait-check.cjs 第 20 項先等目錄和設定都讀完才推時鐘，電腦忙時不再誤判；驗收條件沒變。
- 檢查：scripts/large-text-check.cjs（PAGE_LANG 換語言）、tests/a11y-texts-20261227.test.mjs。200% 是把元素字級加倍的模擬，不是手機系統的文字放大。

## 2026-12-27 結帳設定重讀失敗會再試（Claude；分支 claude/friendly-cray-next-v2，未合併、未部署）

- 「最近一次重讀失敗」和「最後成功的值」分開記：重讀失敗時，畫面保留最後成功的開或關，約 2、5、15、30、60 秒後各再試一次（加隨機延遲），共 5 次；成功就停。
- 原本就能買時，重讀期間不顯示說明（避免和「支援 24 小時自助結帳」矛盾、商品往下移）；不能買時才顯示「正在重新確認」。
- 5 次都失敗後，改成頁面在前景時每 5～10 分鐘再試一次；恢復連線、回到畫面、返回快取或商品再次恢復時，重新算 5 次。頁面在背景時不排。
- 頁面放在背景超過 5 分鐘再回來（回前景、恢復連線、返回快取），重讀一次結帳設定，三個事件合成一次；沒有固定輪詢，失敗走現有重試。設定內容沒變就不重畫購物車。
- 商品恢復後一定另送一次設定請求；恢復前送出、還在路上的那次不算數（可能是舊值）。只有出現過備份或讀取失敗時才多這一次。
- 較早送出、較晚到的成功結果可以先用，但不會取消「需要再確認」。
- 已併入第三波。檢查：tests/catalog-wait-20261227.test.mjs、scripts/catalog-wait-check.cjs 第 14～20 項。

## 2026-12-27 下一版小修的複驗補修（Claude；分支 claude/friendly-cray-next-v2，未合併、未部署）

- 結帳設定讀好幾次時：成功的結果先到先用，更晚送出的到了再覆蓋，失敗不蓋掉成功。（「第一次還在路上就等它」已改掉，見上一節。）
- 捲動中延後補位置的做法已拿掉：它暫時關掉瀏覽器的位置補償（overflow-anchor），搜尋後重新整理會停在錯的位置。卡片位置改用 offsetTop 計算，不受進場動畫影響。已知未處理：頁面正在平滑捲動時剛好換資料，捲動可能停在半路。
- 檢查：scripts/catalog-wait-check.cjs 第 12、13 項；改到捲動要一起跑 scripts/reload-scroll-check.cjs（ROOT 用打包目錄）。

## 2026-12-27 下一版小修（Claude；分支 claude/friendly-cray-next-v2，從 a5a56606 開，不併回 wave3；未合併、未部署）

- 備份換成最新資料、結帳按鈕出現時，客人正在看的那張卡留在原位（量卡片位置，不是量 scrollY）；頁面在最上面時不捲動。
- 由備份或讀取失敗恢復時，一併重讀結帳設定；只有最後一次讀到的結果算數。
- 備份沒有的新品，詳情改成 LINE 詢問，不顯示加入購物車。
- 自動重試到時間先看還需不需要。
- 圖鑑詳情更新後，客人展開的寶可夢條件和焦點留著。
- 檢查：scripts/catalog-wait-check.cjs 第 7～11 項。

## 2026-12-27 完整訂單清單的狀態標籤（Claude；分支 claude/friendly-cray-wave3-v2，未合併、未部署）

- 自助訂單的狀態說法只在「這批清單讀完後才讀到，而且版本、狀態、收退款金額都相同」時才用；否則照清單自己的狀態。WJ 編號一直留著。
- 每次讀取在送出時就記下順序和版本；較早開始讀、晚到的回應不蓋掉較新的狀態。
- 訂單清單和進貨清單同時讀好幾次時，也照送出的順序收；較晚的失敗時，較早的照收。打開訂單單筆讀到的較新資料，不會被較舊的整批清單蓋回。
- 保留單筆資料時，「付款待確認」「已付款・待交付」這類狀態說法也一起保留；真正較新的清單到了才失效。
- 按清單的「重新載入」會一併重讀自助訂單；打開訂單讀到的最新狀態也會更新清單。
- 第二波的入帳時間版本、回報版本保護、等鎖上限已併入。檢查：tests/admin-order-focus.test.mjs、scripts/admin-flow-check.cjs、scripts/checkout-race-check.mjs。

## 2026-12-27 備份期間與恢復（Claude；分支 claude/friendly-cray-wave3-v2，未合併、未部署）

- 先看備份時：開著的新品詳情不關、不說下架，改說正在確認；最新資料到了才判斷。
- 客人在 LINE 區寫備註或手動複製時，不自動收起、焦點不跳；複製文字用新資料重算。
- 目錄沒讀完就搜尋，說還在載入，不說 0 件。
- 只是慢和確定讀不到分成兩種說法（九種語言），首頁相同。
- 讀不到之後會自己再試：回到前景、恢復連線、每 60～75 秒一次，都有隨機延遲，頁面在背景時不打；橫幅加「重新載入」。結帳設定當時也讀不到的話，一併重讀。
- 多圖商品換資料後留在正在看的那張。
- 檢查：scripts/catalog-wait-check.cjs（ROOT 要用打包目錄）、tests/catalog-wait-20261227.test.mjs。

## 2026-12-27 後台第二次複驗的低度項目（Claude；分支 claude/friendly-cray-wave3-v2，未合併、未部署，SQL 未執行）

- 收款被客人的新回報擋下時，已輸入的實收金額和差額種類會帶回來（總額沒變才帶）。
- 已用收款紀錄收足的訂單，改寫「先前已收足」，不再誤寫無法確認金額；讀取失敗仍寫無法確認。
- 視窗裡看過的訊息，關掉視窗後不再出現在頁面上方；擋下取消後重讀失敗，只給一種說法。
- 上線步驟補兩點：套 checkout-report-version.sql 前先重新整理後台；退回舊網站但保留新 SQL 時要按「重新載入」。
- scripts/home-resilience-check.cjs 改成等輪播和影片真的停下再計時，沒有刪檢查。

## 2026-12-27 商品名與背景複驗補修（Claude；分支 claude/friendly-cray-wave3-v2，未合併、未部署）

- 裝扮日韓官方寫法補 10 件（product-local-names.mjs 的 costumes，連寶可夢一起對）；款式不確定的保留英文。出處見 docs/PRODUCT-NAMES-JA-KO-20261226.md。
- 圖鑑 BG-0122、0123 改名錄交叉核對；BG-0241～0243 寫明哪些取得方式依名錄。見 docs/BACKGROUND-OFFICIAL-CHECK-20261226.md。
- 首頁最新上架：日韓名稱維持英文時，下面放當地寶可夢名。
- 已知未處理：WJ-0105、0140、0147 整串名稱貼到搜尋框找不到（舊行為）。

## 2026-12-27 慢手機、載入失敗、無障礙（Claude；分支 claude/friendly-cray-wave3-v2，未合併、未部署）

- 圖鑑卡頓：activity-feed-service.mjs 同一時區的時間格式器只建一次。本機 CPU 降 4 倍：打一個字 1469→235 毫秒，切分類 1012→194，每分鐘自動更新 1189→133。
- 資料庫 3.5 秒沒有任何回應就先顯示備份並暫停下單，最新資料到了自動換上（storefront-service.mjs 的 onBackup）；結帳頁不用備份。本機模擬 23.1→3.9 秒。
- 備份較舊時第一批商品先畫，其餘同時讀（onFirst、expected）。
- 主程式載不到時，頁面內的 wjLoadFailed 顯示原因、重新載入、LINE、Email；LINE 連結直接寫在 HTML，網址要和 contact.mjs 相同（測試會比對）。
- 商品頁改讀 data/product-backgrounds.json（npm run build 產生，約 69 KB，圖鑑原檔 1.6 MB）。改 backgrounds.json 後一定要重新 build。
- 九大地區輪播進畫面才載圖，商品詳情開著時停住。會員頁兩次讀取共用 20 秒。
- 檢查：scripts/slow-network-check.cjs（要用 stage-pages 打包後的目錄）。

## 2026-12-27 後台複驗補修（Claude；未合併、未部署，SQL 未執行）

- 開訂單先開視窗再讀，網路慢時馬上看得到「讀取訂單中…」；送出訂單途中按 Esc 不會關掉表單；看過的錯誤不再重複出現。
- 收款後讀不到收款紀錄時，不寫這次輸入的金額，改請店主核對收款紀錄。
- 客人在店主開著訂單時回報付款：按「取消訂單」前會重讀，有新回報就先顯示，不直接取消。
- 草稿 supabase/review/checkout-report-version.sql（有退回檔）：回報時更新訂單版本時間，舊畫面會被擋；新舊後台、新舊 SQL 都能互相搭配。順序在 F 檔後面，見 docs/ROLLOUT-WAVE2-20261226.md。
- 檢查：scripts/admin-flow-check.cjs、scripts/checkout-race-check.mjs（PostgreSQL 16 多連線）。

## 2026-12-26 外語介面校對修正（Claude；分支 claude/friendly-cray-wave3-v2，未合併、未部署）

- 七種外語在進結帳前看到付款期限（checkout-deadline-text.mjs）：數字只用結帳設定的，讀不到就不寫數字；寫明 8591、海外不適用。
- 套組給幾個帳號有七語翻譯（storefront-locale.mjs 的 trNumber）。並列符號用 listSeparator，不要直接寫頓號。
- 用語以 pokemongo.com 各語言頁為準：西文 fondo de lugar、葡文 Fundo de Localidade 與 Gigamax、泰文 พื้นหลัง、印尼文 Latar Belakang、日文 スペシャル背景、韓文 스페셜 배경。官網沒有越南文版。
- 活動快訊、圖鑑、地圖、首頁的固定句子七語補齊，tests/language-review-20261226.test.mjs 會擋新的漏翻。九種語言仍需母語人士看過。

## 2026-12-26 第三波整合（Claude；分支 claude/friendly-cray-wave3-v2，未合併、未部署、SQL 未執行）

- 從 wave2 接續：訂單與會員中心第二次修正、後台每天操作、日韓商品名稱。
- 日韓商品名：換一半會讀不通的整個維持英文，小字放當地寶可夢名（product-local-names.mjs 的 readable）。
- 圖鑑核對：官方頁有寫背景的，未確認細項寫在 open_items；現存官方頁沒寫到背景的 13 筆改「名錄交叉核對」。官方固定網址（gotour、gowildarea）每年換內容，長期證據優先用 /news/ 公告。詳見 docs/BACKGROUND-OFFICIAL-CHECK-20261226.md。

## 2026-12-26 後台每天操作：獨立複驗補修（Claude；分支 claude/friendly-cray-admin-flow2，未合併、未部署、沒有動 SQL）

- 從總覽、待辦、提醒開訂單一律重讀那一筆（operationsService.order），版本號不會是舊的。
- 確認收款其實先前已成功時，寫明先前記的金額、這次沒有更改（checkout-admin-ui.mjs 的 paidBefore）。
- 表單送出後馬上關閉，成功訊息改固定在畫面上方。連按 Esc 或手機返回鍵強制關閉時，會先問，不要關就原樣打開。
- 沒收到回應時分清楚是寫入還是只有讀取（request-state.mjs，新的唯讀 RPC 要加進清單，沒加會當成寫入）；沒對照的錯誤顯示中文和錯誤碼。
- scripts/admin-flow-check.cjs 的假伺服器會檢查版本號。

## 2026-12-26 後台每天操作（Claude；分支 claude/friendly-cray-admin-flow，未合併、未部署、沒有動 SQL）

- 總覽：報表和訂單分開讀、分開失敗；關掉訂單後的更新不搶鎖。檢查到件數有變就自動更新清單（人在總覽、沒開視窗、沒在打字才更新）。
- 訊息與提醒：開著視窗時顯示在最上層的視窗裡，沒開就固定在畫面上方（admin-message.mjs）。新的後台動作一律用 notify，不要自己寫訊息列。
- 訂單詳情沒讀完整就不顯示處理按鈕，只留重試。確認收款、取消失敗時保留填過的內容；沒收到回應時叫人先開訂單確認。
- 同一張單的狀態只用 ownerStatus 的說法。搜尋有字時先搜全部狀態，兩個搜尋框都能用 WJ 編號。
- 檢查：tests/admin-flow-20261226.test.mjs、scripts/admin-flow-check.cjs。scripts/admin-notes-check.cjs 原本 6/8 是假資料沒有模擬非本人的會員功能，已補上。

## 2026-12-26 訂單與會員中心第二次修正（Claude；分支 claude/friendly-cray-orders-fix2，未合併、未部署、SQL 未執行）

- 逾時取消逐筆處理：一筆失敗只跳過那一筆，其他照常；取消前重讀訂單狀態。有失敗時每天最多一則系統提醒，只有筆數。寫在 checkout-notify-isolation.sql，退回檔會還原；套用順序不變。
- 「確認是期限內付款」的時間精度和改付款時間一致（預設到分鐘），回傳寫明訂單仍是已取消、下一步是重新下單或人工處理。
- 後台備註送出前重讀最新內容；會員搜尋兼看編號和 LINE ID；非本人的管理員查編號時改用原搜尋字重查。
- 檢查：scripts/checkout-race-check.mjs（真的多連線，需要本機 PostgreSQL 16，不在 npm test 內）、scripts/member-search-race-check.cjs。
- 待辦：恢復已取消訂單、逾時排除的後台按鈕，等店主決定。

## 2026-12-26 日文、韓文商品名稱（Claude；分支 claude/friendly-cray-product-names，從第二波整合開，未合併、未部署）

- 日文、韓文畫面的商品名換成官方名，英文原名留小字；查不到官方名就保留英文。只改顯示，商品資料、訂單、後台、LINE 文字不變。
- 對照規則 product-local-names.mjs；出處與對不到的清單 docs/PRODUCT-NAMES-JA-KO-20261226.md。首頁、圖鑑切到日韓文才載入對照表。
- 順手修正搜尋：日文「ラティオス」裡的オス被當成「公」而找不到；9周年、6匹這類數字被當成圖鑑編號。

## 2026-12-27 第二波：後台舊畫面不能蓋掉新資料（Claude；分支 claude/friendly-cray-wave2-v2，未合併、未部署、SQL 未執行）

- 入帳時間：讀取時帶版本（paid_version），登錄和清除都在鎖內比對；落後就拒絕（PT409），畫面換成最新內容並說明。同一內容重送不重複寫。
- 客人剛回報付款的單：checkout-report-version.sql 從第三波提前到這一波，第 3 支套用。後台開訂單一律重讀那一筆；取消前先重讀，有新回報就停下來請店主先核對。
- 入帳時間被擋下後，店主填到一半的日期和秒數會留在欄位裡，最新值寫在上方；送出期間欄位鎖住。八支 SQL 和退回檔等鎖都最多 5 秒。
- 上線順序更新在 docs/ROLLOUT-WAVE2-20261226.md（八支）。未驗證：正式資料庫、正式後台登入、真機。

## 2026-12-26 第二波整合候選版（Claude；分支 claude/friendly-cray-wave2-v2，未合併、未部署、SQL 未執行）

- 從全站外觀開出，依序合入最新 main、買前摘要、商品標示、訂單與會員中心整合。首頁概念版沒有放進來。
- 結帳頁條款摘要固定五行：內容、保證、帳號風險、付款期限、下單限制。只有後兩行由設定帶入（data-rule）；合併時標記曾放錯行，tests/wave2-20261226.test.mjs 會檢查。
- 上線順序與退回：docs/ROLLOUT-WAVE2-20261226.md。payment-grace 已在 12/11 套用，不在這次的清單。

## 2026-12-26 搜尋引擎與 AI 可讀的商品標示（Claude；隔離分支，未合併、未部署）

- 商品目錄部署時加上 schema.org OfferCatalog，和「上架中商品清單」用同一份快照；名稱、連結、價格不一致就停止部署。沒有價格的不寫價格，不寫庫存、評價、星等、銷量。
- 不標成 Product：Google 的商品標示只支援單一商品的頁面，清單輪播也不含商品，所以不會有 Google 商品版位。
- 首頁新增 WebSite，商店資料補上頁尾已公開的 Facebook、Instagram。購買須知沒有加 FAQPage：多數答案開頁後才從條款載入，而且 Google 已在 2026 年 5 月停用這項顯示。

## 2026-12-26 訂單、付款規則、會員中心整合（Claude；分支 claude/friendly-cray-orders-integration，未合併、未部署、SQL 未執行）

- 從全站外觀開出，依序合入付款文字、訂單提醒與清單、付款規則與核實入帳時間、會員中心。衝突都在原始碼解，打包檔重新產生。
- 後台：訂單詳情依序是下一步、對帳、付款時間、商品。會員搜尋只顯示和搜尋框相同的結果；查詢中、改字後、失敗時都不顯示會員卡。
- 等候提醒 SQL 改成一個交易，提交前自我檢查；新增可重跑的回復檔。
- Discord 通知結尾加編號。對方已收到但回應遺失時仍可能再送一次，兩則編號相同就是同一則。
- 無法下單的說明補上「可能和其他客人用了同一個網路，請聯絡官方 LINE」。計算規則沒有改。
- SQL 套用順序：checkout-notify-isolation → checkout-safety-f1-f3-f4-f5 → payment-grace → order-wait-reminders → order-rules-and-timing → member-numbers → member-contacts → member-overview；退回時相反。等候提醒要先部署 store-maintenance。會員編號、聯絡管道回復前要先匯出。
- 檢查：tests/review-sql-sequence.test.mjs、tests/review-fixes-220.test.mjs、scripts/member-search-race-check.cjs。
- 待辦：未付款筆數上限在共用網路時的計算方式，之後另外評估。
- 未驗證：正式資料庫、pg_cron 實際排程、真的 Discord 訊息、iPhone 真機、LINE 內建瀏覽器、Safari。

## 2026-12-26 付款與回報期限的文字統一（Claude；隔離分支，未合併、未部署）

- Jacky 12/26 決定：轉帳、無卡存款、LINE Pay 在下單後 1 小時內付清、2 小時內回報；滿 2 小時仍未回報才自動取消。程式行為不變。
- 改寫：repo 預設條款第 4 條（中英文）、會員頁和後台對自動取消訂單的說明、三份說明文件。結帳頁、購買須知、付款流程原本就是這個說法，沒有改。正式站後台的條款沒有動。
- 新增 tests/pay-window-wording.test.mjs：全站檢查，防止「保留 1 小時就取消」之類的舊說法再出現；8591、海外的 24 小時規則不受影響。

## 2026-12-26 訂單通知草稿的審查修正（Claude；隔離分支，SQL 未在任何遠端執行）

- payment-grace.sql 整份放進同一個交易；新增 checkout-safety-f1-f3-f4-f5-rollback.sql，本機比對函式內容和權限與套用前相同。
- 自動取消、即將到期、待核對、待交付四種提醒補上事件名稱和訂單編號（兩份 store-maintenance/worker.mjs 都改，未部署）。
- 「回報太久沒核對」只由 order-wait-reminders.sql 提醒；F 檔不再另外提醒。order-wait-reminders 兩個檔案照待上線版原樣帶入，沒有修改。
- 順序：先部署 store-maintenance，再套 SQL。退回時相反。測試：tests/review-fixes-220.test.mjs 11 項。

## 2026-12-19 第十階段 V3 P0-2 追加：Dot V3 的 8 種套用順序用 F 檔實檔重跑（Duet；草稿 PR #218，未合併、未執行於遠端）

- Dot 用舊 #204（1121b18）測 8 種順序 5 過 3 不過。改用第 2 版隔離＋F 檔實檔（tests/fixtures/checkout-safety-f-6992640.sql，原文未改）在本機 PGlite 重跑，通知佇列故障注入：
  I、I→I、F→I、I→F→I、寬限先→I、F→I→F→I、寬限前基準→I→寬限（第 1 版卡在 anchor 2）：全部通過，逾時單取消、已回報單保留、再跑不重複取消。
  I→F（F 之後沒再跑隔離）：F 重建的 checkout_notify_cancelled 沒有外殼，assert 會報 unwrapped；不重包時自動取消回 -1（不是靜默 0），逾時單仍待付款，失敗記在 checkout_failures。
- 建議 F 檔結尾加一行（有隔離就重包並 assert，沒有就跳過）；加上後 I→F、F→I→F→I→F 都通過。F 檔屬另一個工作階段的分支，本 PR 沒改它。
- 測試：tests/checkout-notify-isolation-f-order.test.mjs 8 項。

## 2026-12-19 第十階段 V3 P0-2：通知隔離第 2 版（Duet；SQL 草稿，未在任何遠端資料庫執行）

- 取代 #204 第 1 版的同名檔案 supabase/review/checkout-notify-isolation.sql（#204 不關、不改，另開草稿 PR）。
- 修正：外殼帶固定標記，用 checkout_isolation_status()／assert() 判斷是否真的生效，不再用「*_unsafe 存在」就跳過；被 create or replace 蓋掉時重跑本檔會換上新內容並重建外殼。外殼參數名稱照原函式，避免日後 create or replace 被 Postgres 拒絕。
- payment-grace.sql 開頭先 unwrap、結尾 wrap＋assert（沒套隔離時跳過）；overseas-orders、p8591-region 是已上正式的 migration，檔案不改，重跑時手動拆、包。
- 逾時取消整輪失敗回 -1，checkout_failures 多記 last_context.overdue_active；外殼權限逐一照抄原函式，*_unsafe 只留擁有者。
- 回復檔支援第 2 版與第 1 版；保留 checkout_failures 紀錄。
- 測試（Jacky 12/19 批准的本機 PGlite 假資料）：tests/checkout-notify-isolation.test.mjs 10 項：正常建立、重複套用、兩種套用順序、重貼 canonical 函式／F 檔、通知失敗、付款回報通知失敗、核心錯誤照樣報錯、自動取消失敗、交易回滾、拆包與回復。全套 805/805（含 31 個 PGlite 檔）。

## 2026-12-17 第九階段 P0-1：通知失敗不得卡住取消、下單、付款回報（Claude；草稿 PR，SQL 未執行）

- 核對結果：checkout_expire_due 在同一交易裡取消逾時訂單後呼叫 checkout_8591_reminders，提醒出錯會整筆回滾（庫存不釋放）。而且 checkout_expire_due 也被 self_checkout（下單、我的訂單、付款回報／取消）與 admin_checkout（列表）先呼叫，所以同一個錯誤會讓客人無法下單、無法回報付款、後台列表打不開。checkout_notify（新訂單、付款回報通知）也沒有保護。比 41 號文件 R1 原本寫的範圍大。
- 草稿 supabase/review/checkout-notify-isolation.sql＋rollback：不改任何函式內容，只把 checkout_notify、checkout_8591_reminders、checkout_expire_due（以及 F 檔的兩個函式，存在才包）改名成 *_unsafe，原名換成「出錯只記錄、不丟錯」的外殼；新增 private.checkout_failures（同類錯誤一列，記次數與最後錯誤）。可重跑；回復只是拆外殼、改回原名。
- F 檔分支（claude/checkout-safety-f1-f3-f5-1797413609，6992640）同步：已套用 isolation 時改 checkout_expire_due_unsafe，兩者可任意順序套用。
- 測試：本輪禁止執行任何 SQL（含本機），只做非 SQL 測試：新增 tests/checkout-notify-isolation.test.mjs 7 項（文字結構：可重跑、權限、錯誤紀錄、canonical 裡寫通知佇列的函式全在包覆清單、回復）；不含 PGlite 的單元測試 604/604；check-site 通過。
- 待授權驗收：實際在本機／測試專案執行草稿、模擬通知寫入失敗時取消照常完成、plan cache 在改名後是否立刻使用新外殼（未確認）。

## 2026-12-26 會員中心草稿：訂單編號改用訂單資料關聯（Claude；隔離分支，SQL 未執行、未合併）

- 用訂單編號找會員、最近動態、內部帳號的已收款訂單，三處都改讀 orders.public_code；不再建立用不到的索引。
- 測試資料改成正式格式，另外新增 tests/member-order-code.test.mjs：用自助下單函式建立訂單再搜尋。

## 2026-12-17 第九階段 A 組 P1：會員中心整合到最新 main、A／T／M 編號、LINE 標籤、Jacky 專用資料不外流（Claude；草稿 PR，SQL 未執行）

- 整合：會員中心 #199～#203（P3 002a989）合併最新 main（含 #197 未付款上限、#198、#200 雙重驗證）；衝突只在 admin.html／cloud-admin.html（取 main）、PROGRESS、bundle 重建。會員模擬腳本的假 JWT 改成合法 base64url（#200 之後 supabase-js 會解析 JWT 判斷 MFA）。
- A／T／M（Jacky 第九階段批准）：member-numbers.sql 改成三軌獨立序號（A 管理員、T 測試、M 正式會員），各從 000001 起、預設順序 A→T→M、Jacky 本人排 A000001；號碼綁 user_id、改 Email 不變、永久不重用、允許跳號；同時註冊靠 sequence＋每帳號一個有效號碼的唯一索引＋advisory lock。內部分類（private.member_identity）與管理權限（admin_profiles）分開：新增管理員自動記 admin；移除或暫停權限不會變成客戶；改分類只能 Jacky 明確操作（set_kind，要理由、Jacky 本人不能改成客戶、仍有權限的不能改成客戶）；換分類時舊號標「reclassified」作廢、發新軌號碼，舊號一併顯示。測試帳號仍要完整 UID＋完整 Email 相符，不用前綴。未註冊的歷史客戶不建會員。
- 權限漏洞修正：原本標記測試帳號、改分類、儲存聯絡管道會寫 public.audit_logs（兩位管理員都讀得到，也會進後台備份），改寫 Jacky 專用的 private.owner_audit。
- LINE：會員頁加「官方 LINE 標籤只用一個：已註冊會員」說明與複製按鈕（只給正式會員）；客戶備註改寫 LINE 原始名稱（「LINE：小明」，不含編號），好友自訂名稱才是「M000001｜小明」。不串 LINE API、不自動綁定。
- 測試（本機實跑）：非 SQL 測試 614/614＋會員 PGlite 檔中的純 JS 測試 7/7、新增 tests/member-numbers-static.test.mjs 6/6、check-site 通過、member-numbers-check 7/7、customers-autoload-check 12/12、member-contacts-check 11/11（新增「篩選＋排序＋搜尋切頁後保留」）、member-overview-check 12/12、crm-ui-check 10/10。
- 未執行（第九階段禁止任何 SQL，含本機 PGlite）：tests/member-numbers.test.mjs 已改寫成 A／T／M 9 項、member-contacts／member-overview 的 SQL 測試；PR 的 GitHub CI 會自動跑（未確認結果）。
- 待 Jacky：M1 Jacky UID、M2 test／test2 完整 Email 與 UID（只在 SQL Editor 填，不進 repo）；Jacky 專用資料不在後台備份內，只靠 Supabase 平台備份（要不要另做 Jacky 專用匯出待決定）。

## 2026-12-17 會員中心 P3：客戶總覽與最近動態（Claude；草稿 PR，SQL 未執行）

- SQL 草稿 supabase/review/member-overview.sql＋rollback（需先套用 member-numbers.sql、member-contacts.sql）：owner_overview RPC，只有 Jacky 本人（is_store_owner）能呼叫。summary：正式會員、今日新增、今日登入、7／30 天活躍（登入、建立訂單、回報付款）、已消費／未消費、回購、回購率（回購÷已消費）、累積營收（與會員卡同一公式），全部以台北時間計、排除管理員與測試帳號。activity：註冊、最近一次登入、建立訂單、回報付款、確認收款、取消、完成交易、修改會員資料（客人／後台），由新到舊、每頁最多 100 筆，以 cursor 翻頁（同一時間點多筆不漏不重複），可篩客戶、日期範圍、類型，內部帳號要明確要求才列。只讀，不新增任何資料表；新增一個 audit_logs 索引。
- 後台（Jacky 本人）：會員區多四個分頁「客戶總覽｜客戶名單｜最近動態｜內部帳號」，預設客戶名單；總覽、動態點了才讀（總覽 60 秒內不重讀），不經過 run。動態依台北日期分組、一行一筆（「14:32　M000018　登入網站（最近一次）」），點一筆開會員頁，「載入更多」接續。資料庫還沒套用 P3 時說明原因，不影響名單。內部帳號區從名單底下移成分頁（名單底下留連結）。另一位管理員看不到分頁、不會呼叫 owner_overview。
- 測試：npm test 810/810（新增 member-overview 8 項：權限、統計定義與台北日界線、排除內部帳號、營收與會員卡一致、動態順序／篩選／翻頁／同時間點、不補造、回復、畫面純函式、前台 bundle 不含 owner_overview）、check-site、新增 scripts/member-overview-check.cjs 12/12（含 320／375／390／430px），customers-autoload-check 12/12、member-numbers-check 7/7（選擇器配合新分頁調整）、member-contacts-check 10/10、crm-ui-check 10/10。checkout-admin-acceptance 3/8 與 main 相同（既有）。
- 待授權驗收：真實資料的統計數字、正式 audit_logs 筆數與索引效果、last_sign_in_at 在 Token 自動更新時是否不變（未確認）。

## 2026-12-17 會員中心 P2：聯絡管道、LINE 對應、客戶名單篩選排序（Claude；草稿 PR，SQL 未執行）

- SQL 草稿 supabase/review/member-contacts.sql＋rollback（需先套用 member-numbers.sql）：private.member_contacts（主要聯絡管道 7 選項、LINE 原始／自訂名稱、人工核對狀態與日期、正式 LINE 綁定欄位本輪一律否）、owner_roster RPC（list：最近登入 last_sign_in_at、最近一張單；find_order：訂單編號找會員；save_contact：只改有給的欄位、留 audit）。只有 Jacky 本人。
- 後台（Jacky 本人）：卡片多一行「聯絡管道・核對・最近登入」；篩選 6 種；排序加最近登入、最近動作、成交次數；搜尋在瀏覽器比對全部欄位（含 LINE 原始／自訂名稱、M 編號），訂單編號 WJ-MMDD-XXXX 由伺服器找；會員頁聯絡管道表單（人工核對要自己勾，不會依同名或相似 Email 自動認定）、客戶備註格式產生／複製／加到最前面（不覆蓋、不重複、500 字上限）、複製 LINE 自訂名稱「M000001｜小明」。不串接 LINE、不改 LINE 名稱、不發訊息。
- 測試：npm test 802/802（新增 member-contacts 7 項）、check-site、crm-ui-check 10/10、customers-autoload-check 12/12、member-numbers-check 7/7、新增 member-contacts-check 10/10（含 320／375／390／430px）。
- 待授權驗收：last_sign_in_at 在 Token 自動更新時是否不變（Supabase 行為，正式未確認）；真實資料的篩選數字。

## 2026-12-17 會員中心 P1：永久會員編號、內部帳號、Jacky 本人專用權限（Claude；草稿 PR，SQL 未執行）

- SQL 草稿 supabase/review/member-numbers.sql＋rollback：private.store_owner（Jacky 本人）、private.internal_accounts／internal_account_emails（測試帳號，UID＋完整 Email 相符才標）、private.member_numbers（M000001，作廢不重用、不能改號刪號）、補號函式（註冊時間→UID）、註冊 trigger（失敗不擋註冊）、owner_members RPC（只有 store_owner 且仍是管理員）。repo 公開，檔內沒有任何真實 UID／Email；Jacky 套用時在 SQL Editor 填。
- 後台：Jacky 本人看到會員卡編號、會員頁編號＋一鍵複製（編號、「編號｜名稱」）、M 開頭編號搜尋、訂單詳情編號、內部帳號區（管理員、測試帳號、內部帳號已收款訂單、標記表單）。另一位管理員被資料庫拒絕後畫面完全不顯示。測試帳號不計入會員人數。admin_members、前台、會員中心、結帳都沒改。
- 測試：npm test 795/795（新增 member-numbers 8 項 PGlite、member-owner-ui 5 項）、check-site、crm-ui-check 10/10、customers-autoload-check 12/12、新增 scripts/member-numbers-check.cjs 7/7。
- 待授權驗收：真實多連線同時註冊、測試專案套用、正式 Jacky 本人與另一位管理員實際登入比對、訂單詳情顯示編號（程式已做，瀏覽器驗收需完整訂單假資料，未跑）。

## 2026-12-17 會員中心 P0：客人名單自動載入（Claude；草稿 PR，未合併、未部署）

- 原因（實測，不是推測）：「客人名單」分頁的 onclick 包在 run() 裡；畫面顯示時 checkout-admin-ui 的 MutationObserver 再呼叫 run(loadMembers)，此時 run 仍上鎖，直接回「上一個動作還在處理中」，會員請求 0 次。crm-ui 的 loaded 快取不是主因（CRM 收在「更多」裡），但會讓 CRM 再次進頁不更新，一併處理。
- 修正：會員名單自動讀取不經過 run，同一時間只送一次、10 秒內重複切換不重讀；顯示「讀取會員中…」、「最後更新 HH:MM:SS（台北）」、失敗原因＋「重試」；保留「重新整理」、搜尋、排序。舊版名單（全部訂單＋歷史購買）與 Threads CRM 改成展開「更多」才讀，已展開時再次進頁超過 60 秒才重讀。
- 測試：npm test 782/782（新增 tests/member-autoload.test.mjs 5 項）、check-site 通過、scripts/crm-ui-check.cjs 10/10、新增 scripts/customers-autoload-check.cjs 12/12（main 上重現 0/2）。checkout-admin-acceptance 3/8、customer-page-check 逾時，main 上結果相同（既有過時腳本，未修）。
- 未做：真實後台登入驗收（需 Jacky 用正式後台點一次）。沒有改 SQL、權限或資料。

## 2026-12-27 買前摘要小修（Claude；分支 claude/friendly-cray-buy-summary-v2，未合併、未部署）

- 頁尾商品清單：讀到的是備份時也用同一份更新，和詳情價格一致；時間寫備份的核對時間，不寫現在。
- 庫存偏低但數量是 0 的商品算售完，清單不列（目前快照沒有這種資料，只是防呆）。
- 頁尾連結的最小高度、保固和風險連結的間距都改回線上樣式。圖片放大保留，詳情其他內容位置不變。
- 檢查：scripts/all-products-live-check.cjs、scripts/buy-summary-check.cjs（真實商品直接購買到結帳）。

## 2026-12-27 送單時付款方式剛被關掉（Claude；分支 claude/friendly-cray-buy-summary-v2，未合併、未部署）

- 送單被拒絕，因為付款方式剛關掉或剛改成限會員：重讀公開設定並重畫選項，請客人改選或登入；不代選、不自動重送，購物車、聯絡資料和勾選都留著。
- 重讀時條款版本也換了，就走原本換條款的流程（取消勾選）。讀不到設定時畫面不動，照原本的錯誤說明。
- 暫停下單本來就不會卡住（重新開放後直接再送即可），沒有改。
- 檢查：tests/checkout-method-off-20261227.test.mjs、scripts/checkout-terms-check.cjs。

## 2026-12-27 買前摘要與使用體驗功能（v2 分支，外觀照正式站，未上線）

- 商品詳情多三行：保固、風險、圖片與隨機條件，連到購買須知對應段落；購買須知多一題「可以改密碼或 Email 嗎？」；結帳頁多一行帳號風險。條款第 2、3、4、13、14 條改了要一起核對。
- 購物車空的時候不顯示付款與條款；圖鑑、地圖的庫存勾選框不能按時說明原因並可重試。
- 從外觀分支搬來的只有功能：詳情圖片放大、價格填反可對調、用備份資料時改 LINE 詢問、第一張商品圖先載、各語言的標題與說明、會員頁載入與重試、倒數條寫金額。深藍配色、開場、版面和共用選單沒有搬，之後不要再加回來。
- 樣式檔照正式站，只補上面功能需要的幾行。清單開詳情和返回紀錄照清單分支的做法。
- 檢查：scripts/buy-summary-check.cjs、scripts/member-load-check.cjs。未驗證：iPhone 真機、LINE 內建瀏覽器、Safari、外語母語校對。

## 2026-12-27 頁尾商品清單點商品改在原頁開詳情（清單分支，未上線）

- 一般點擊直接開詳情，並多一筆返回紀錄：按瀏覽器返回、Escape 或關閉鍵，清單仍展開、停在原商品，焦點回到那個連結。Ctrl／中鍵等照常另開分頁，href 不變。
- 展開狀態記在瀏覽紀錄（history.state），從詳情再去別頁後返回、重新整理，清單也會展開。商品卡片的詳情照舊，不多一筆返回紀錄。
- 檢查：scripts/all-products-return-check.cjs（ROOT 用 stage-pages 的輸出）。未驗證：iPhone 真機、Safari、LINE 內建瀏覽器的返回手勢。

## 2026-12-27 商品頁重新整理會跳到頁尾等 4 項（Claude；未合併、未部署）

- 商品是載入後才插入，重新整理時瀏覽器會對齊下方的區塊，把畫面推到頁尾。商品下方的區塊設 overflow-anchor:none；之後在商品下方加新區塊不用另外設。
- 這個問題只有打包後的頁面看得到（全部商品清單在打包時才加），檢查要用 stage-pages 的輸出：scripts/reload-scroll-check.cjs。
- 購買須知：問題連結的標題不被固定列蓋住（scripts/guide-anchor-check.cjs）、說明跟著語言換；日文只用「ご購入前の注意」。

## 2026-12-27 結帳途中換條款、保證導讀改中性句、海外付款例外（條款分支，未上線）

- 結帳頁開著時後台換了條款版本：頁面會重讀新條款、取消勾選，讀到新版本後才能重新勾選並送出。讀不到或還是舊版時說明原因，並有「重新載入條款」按鈕。購物車、聯絡資料、付款方式保留；不代勾、不自動重送。
- 客人自己按「重新載入條款」後，讀到哪一版就以那一版為準（後台可能換回原本那版），伺服器仍會擋掉版本不對的單。原付款方式關閉時清掉選擇並請客人改選；改成限會員時顯示登入說明。
- 同一次開頁第二次以後仍讀到舊版時，請客人聯絡官方 LINE。
- 保證範圍的導讀（購買須知 06 節、結帳頁、確認頁）固定用中性句「保證範圍以下方條款為準」，不判斷條款內容；條款原文照後台顯示。網站先上或條款先更新都可以。
- 購買須知的付款警告加上海外付款例外（向官方 LINE 核對報價），付款規則不變。
- 檢查：tests/checkout-terms-change-20261227.test.mjs、scripts/checkout-terms-check.cjs。退回步驟：docs/ROLLBACK-WAVE1-20261226.md。未驗證：iPhone 真機、LINE 內建瀏覽器、Safari、正式環境下單、正式後台換版本。
## 2026-12-27 外觀換回原本的樣子（未上線）

- 首頁：開場影片、封面和分享圖用回原本的檔案；三張入口圖用站內商品照和地圖底圖（assets/landing/card-*.webp 橫圖、card-*-m.webp 手機方圖，固定檔案）；拿掉主打輪播、底部大字、開場動畫和主標下的說明；「最新上架」直接接在第一屏後面。手機兩個大按鈕字至少 16px。
- 商品目錄、圖鑑、地圖、購買須知：配色回到原本的樣子；site-theme.css 只剩圖鑑和地圖的排版，不要再加顏色。商品圖的閃光效果一起拿掉。
- 保留：商品圖放大、大師球和「幾隻一組」標示、手機精簡頁首、買了會收到什麼、所有功能修正。
- assets/hero/intro.webp、opening-ball.webp 只給改版前就開著的頁面用，之後可以刪。
- 檢查：scripts/home-resilience-check.cjs、scripts/old-html-check.cjs。未驗證：iPhone 真機、LINE 內建瀏覽器、Safari。

## 2026-12-26 第一波上線前修正：舊頁面配新程式、測試不綁即時商品（未上線）

- 部署前已打開結帳頁的客人載到新程式也能結帳：新增的元素先確認存在再用。
- 後台換圖、改名、下架、改價、新增商品不會再讓 npm test 失敗；綁定商品的測試改讀固定資料，即時備份只檢查網站會不會壞。
- 退回與再上線的步驟：docs/ROLLBACK-WAVE1-20261226.md。檢查：tests/deployed-html-20261226.test.mjs、tests/live-catalog-20261226.test.mjs、scripts/old-html-check.cjs。

## 2026-12-25 載入途中登入失效，結帳卡片照常顯示（整合分支，未上線）

- 結帳頁載入途中登入失效、登出或換帳號：載入完聯絡資料、付款方式、條款和送出鍵都在，看不到前一位會員的資料；再登入時會說明要重新整理。
- 會員訂單收起時，上方訊息（可能有應付金額）一起收，恢復時再顯示；還沒下單時的錯誤訊息不受影響。
- 檢查：tests/order-reopen-20261225.test.mjs、scripts/checkout-identity-check.cjs。未驗證：iPhone 真機、LINE 內建瀏覽器、Safari、正式環境。

## 2026-12-25 操作途中換帳號，資料維持收起（整合分支，未上線）

- 會員按了更新、取消、回報或下單，結果還沒回來時換帳號或登出：切換語言、跨過付款期限、回到頁面，訂單、聯絡資料和會員列都維持收起；登入回原帳號就恢復。查詢碼訂單和訪客不受影響。
- 會員資料改成只從 checkout.mjs 的 `reveal()` 打開。以後新增畫面更新時不要直接改這三塊的顯示。
- 只封鎖 sessionStorage 的瀏覽器，也會說明原因並提供官方 LINE。
- 檢查：tests/order-veil-20261225.test.mjs、tests/order-privacy-20261225.test.mjs、scripts/checkout-identity-check.cjs。未驗證：iPhone 真機、LINE 內建瀏覽器、Safari、正式環境。

## 2026-12-25 訂單頁核對登入狀態補齊（整合分支，未上線）

- 商品目錄讀不到、開頁途中、操作進行中這三種情況，換帳號或登出也會收起會員列、聯絡資料和訂單；登入回原帳號就恢復。8591 訂單相同。
- 會員用查詢碼看訂單時，另一頁登出不影響還在路上的查詢。
- 訂單結果還沒確認時，重試被說太頻繁仍顯示「結果尚待確認，不要重新下單或付款」。
- 瀏覽器封鎖網站資料時，結帳頁說明原因並提供官方 LINE。
- 檢查：tests/order-privacy-20261225.test.mjs、scripts/checkout-identity-check.cjs。未驗證：iPhone 真機、LINE 內建瀏覽器、Safari、正式環境。

## 2026-12-25 訂單頁換人、重試、首頁說明（整合分支，未上線）

- 會員訂單頁在換帳號或登出後，切換語言、跨過付款期限、晚到的回應都維持收起；登入回原帳號就恢復。
- 重試時被說太頻繁會先查原訂單；同一張訂單只從購物車扣一次；關掉的分頁留下的提醒保留 2 小時，再按一次仍可下單。
- 首頁：三步驟旁寫出買到的是 Mini PTC 帳號（沿用商品頁文字）；最新上架品名完整顯示；主打按鈕改成「查看商品」。
- 檢查：tests/order-privacy-20261225.test.mjs、tests/home-clarity-20261225.test.mjs、scripts/order-flow-check.cjs（比對 Email、LINE 名稱、LINE ID，不分大小寫）。未驗證：iPhone 真機、LINE 內建瀏覽器、Safari、正式環境。

## 2026-12-25 取消、兩個分頁、回應不完整（整合分支，未上線）

- 按下取消就先收起付款資訊、回報表單和取消鍵；查到最新狀態才恢復。查不到時只留「重新查詢」和官方 LINE。所有付款方式一致。
- 同一份購物車在好幾個分頁同時確認時，只有一頁會送出（order-lock.mjs）；分頁關掉後不會一直鎖住，也能另外買第二張。
- 伺服器的回應要有完整的訂單內容才算成立；不完整就先查原訂單，查不到就保留原單等重試。查詢、取消、回報也一樣。
- 其他分頁換了登入帳號，這一頁會收起原本會員的資料；換回來就恢復。舊版留下、沒有記錄身分的待確認訂單，會先查詢再決定。
- 檢查：tests/order-tabs-20261225.test.mjs、scripts/order-flow-check.cjs（新增兩個真的分頁同時按）。三個既有測試的假回應補成完整訂單，斷言沒有放寬。未驗證：iPhone 真機、LINE 內建瀏覽器、Safari、正式環境下單。

## 2026-12-25 訂單流程的異常情境（整合分支，未上線）

- 會員可以在訂單頁取消未付款訂單。取消後沒收到回應時會重查，畫面以伺服器的狀態為準。
- 會員登入失效時，訂單頁會請客人重新登入同一個帳號。回報內容和截圖會留著，登入後回到這一頁就能繼續。
- 8591 與海外訂單：切回頁面或保留期限到了，會更新成最新狀態；查不到就維持原畫面。
- 第一次送出就被明確拒絕時，購物車可以繼續修改。結果不明的訂單仍然保留，不會變成兩張。
- 商品目錄暫時讀不到時，既有訂單照樣看得到；暫停下單時，訪客仍可用查詢碼看既有訂單。
- 檢查：tests/order-flow-20261225.test.mjs、scripts/order-flow-check.cjs（真的資料庫規則，假商品與假收款資料，全部在本機回應）。未驗證：iPhone 真機、LINE 內建瀏覽器、Safari、正式環境下單。

## 2026-12-25 結帳重試、上一張訂單、備援首頁與矮螢幕封面（整合分支，未上線）

- 待確認的訂單會記住是會員還是訪客送出的。重試前先確認是同一個帳號而且登入有效；不符合就不送出，請原帳號重新登入，訂單紀錄和查詢碼都留著，也不顯示訂單內容。會員訂單用會員身分查得到，才清掉查詢碼。
- 同一瀏覽器開兩個分頁時，登入憑證以最新的為準；另一頁已登出或換帳號，這一頁算登出，不影響對方。
- 新訂單成立後才取代上一張訂單的查詢碼；新訂單沒成立，仍可「回到剛才的訂單」。
- 重試畫面的單價、數量、合計用訂單送出時保存的內容，另外標示目前供貨和售價。
- 首頁使用備援資料時，主打按鈕改成「查看商品」，並標示核對時間。
- 進站後才開啟減少動態，輪播也會停；關閉 JavaScript 不下載影片；主程式載入失敗時，四頁的手機選單仍可用。
- 高度 700px 以下的手機，封面完整顯示店名，九種語言的購買按鈕仍在第一屏。
- 檢查：tests/checkout-identity-20261225.test.mjs、tests/home-resilience-20261225.test.mjs、node scripts/checkout-identity-check.cjs、node scripts/home-resilience-check.cjs。未驗證：iPhone 真機、Safari、LINE 內建瀏覽器、真實登入服務。

## 2026-12-24 保證說明對齊條款第 3 條（獨立分支，要等條款更新後才能合併）

- 結帳頁、確認頁「保證什麼」改為「商品名稱、說明或色違標籤」；購買須知 06 節寫明色違標籤、「含色違」例外，其他標籤不算（中英文）。
- 原本要先更新正式條款才能合併；2026-12-27 起改成看條文內容決定顯示哪一句，兩邊先後都可以。取代 #184 的文字。
- 後台「回報後預計核對小時」的說明改為「目前不顯示給客人」，只改文字。
- 全站沒有寫付款核對要幾小時；購買須知和結帳頁的條文都是即時讀取。8591 與海外的 12／24 小時不變。

## 2026-12-24 首頁換成原創影片與圖片（整合分支，未上線，待 Jacky 確認）

- 開場影片（9 秒）、封面、三張入口圖、兩張分享圖換成原創版；分享頁由產生程式重建，圖片網址都加新版本號。
- 12/26：開場影片定案，換成日蝕開場、城市名與八張背景卡的版本（intro.mp4、intro-960.mp4、intro.webp、intro.jpg，長度和尺寸不變），網址版本 `?v=2026122602`；入口圖和分享圖維持 20261224。
- 開場的球改用獨立圖檔 assets/hero/opening-ball.webp。首頁封面實際用 assets/hero/intro.webp（同一張圖的輕量版，35KB）；直接用 intro.jpg（71KB）時主畫面會變慢。
- 入口圖改從中間裁切。減少動態或省流量模式只顯示封面，不下載影片。
- 檢查：tests/original-art-20261224.test.mjs。未驗證：iPhone 真機、Safari、LINE 內建瀏覽器。

## 2026-12-24 訪客回到剛才的訂單、會員說明文字、暫時斷線不登出（整合分支，未上線）

- 訪客下單後重新整理，頁首會有「回到剛才的訂單」，按了才查詢。只用這個分頁原有的 sessionStorage，不放網址、不放 localStorage，畫面不顯示查詢碼；關掉分頁就沒有。會員下單成功或訂單沒成立時清掉查詢碼。
- 會員下單後不再提醒保存查詢碼，改成可到「我的訂單」再看；相關錯誤說明同步調整。結帳頁維持中英文。
- 更新登入憑證時，斷線、逾時、5xx、太頻繁都不登出，也不使用過期憑證；登入服務明確拒絕才登出。結帳頁停在「暫時讀不到」，不當成未登入；會員頁不再把讀取失敗說成「目前還沒有訂單」。
- 檢查：tests/member-token-20261224.test.mjs、node scripts/keep-order-check.cjs。未驗證：iPhone 真機、LINE 內建瀏覽器。

## 2026-12-24 搜尋支援簡體字、西葡文單數、圖鑑資料查證（整合分支，未上線）

- 商品目錄和背景圖鑑可以用簡體字搜尋，結果和繁體相同（色违、传说、极巨化、宝可梦中心）。只有查詢含簡體字時才多試繁體寫法，繁體、英文、別名搜尋不變。字表在 search-simplified.mjs。
- 限制：查詢裡只有「周、只、斗」這類繁體也在用的字（例如「九周年」「世界太空周」）時不轉換，避免改變繁體搜尋結果。
- 西文、葡文在數量剛好是 1 時用單數（Queda 1 set、Resta 1 conjunto），包含庫存提示和商品件數。
- 活動的關聯商品都不在公開目錄時，不顯示「查看相關商品」按鈕；下方保留「目前未在公開目錄上架」，資料中的連結紀錄不刪。
- 查證後不用改：圖鑑統計把即將推出的 2 筆分開計算，加總等於 283；BG-0192／0193／0194 的 2026-09-12～2029-09-11 是官方跨區集章期間，城市活動的日期另外列在活動卡片。
- 檢查：tests/search-simplified.test.mjs、node scripts/simplified-search-check.cjs。未驗證：真機、西葡文母語校對。

## 2026-12-24 結帳頁：下單後重新整理仍留在訂單

- 會員下單成功後，網址換成 checkout.html?order=訂單 id（history.replaceState，不多返回紀錄；buy=now 一併拿掉）。重新整理、返回再進來、App 重新載入都回到同一張訂單，購物車不變。
- 訪客不換網址：查詢碼是訂單鑰匙，不放進網址或 localStorage。
- 讀不到網址指定的訂單時說明原因：登入過期請先登入；連線問題說明訂單還在、不用重新下單。登入過期不再讓整頁變成「結帳資料暫時載入失敗」。
- 下單送出途中斷線再重新載入，「重試原訂單」原本一直是灰色、不能按，已修正；重試沿用原本的訂單編號，不會變成兩張。
- 檢查：tests/keep-order-url-20261224.test.mjs、node scripts/keep-order-check.cjs。未驗證：iPhone 真機、LINE 內建瀏覽器。

## 2026-12-25 商品目錄：不開程式也讀得到上架商品（只推分支，未合併、未部署）

- shop.html 頁尾新增可展開的「上架中商品清單」：名稱、價格（沒有價格寫請洽詢）、分類、商品連結、最後核對時間（checked_at），並註明實際價格與庫存以商品頁為準。售完與即將推出不列。關閉 JavaScript 也能展開。
- 清單在部署打包時（scripts/stage-pages.mjs）才從 data/catalog-snapshot.json 產生，寫進 _site/shop.html；repo 裡只有一個標記，不用手動維護。沒有改 workflow，快照排程提交的檔案不變。
- 檢查：scripts/check-site.mjs 與打包都會逐件比對快照，不一致就不部署，正式站維持上一版。退回方式：還原這次合併再部署，不需要改資料。
- 首頁補商店結構化資料（OnlineStore）：店名、網址、客服信箱、官方 LINE。商品目錄不放 ItemList：Google 的輪播格式不支援商品，商品標記也建議只放單一商品頁。
- 分享頁 p/ 完全沒動，noindex 與中性文字照舊。
- 讀到即時目錄後，清單跟著更新名稱、價格和售完狀態；讀不到就維持快照和它的時間。有價格就顯示價格，規則和詳情頁相同（all-products.mjs，打包和瀏覽器共用）。
- 分類與「請洽詢」跟著九種語言，沿用既有翻譯。主程式還沒接手時（含關閉 JavaScript）商品連結不能點，另外說明怎麼查看。
- 全部售完顯示「目前沒有上架商品」，不擋部署；快照損壞仍會擋。新品還沒有分享頁也能部署。套組單位的舊測試改用固定庫存，不再因為實際售完或補貨而擋部署。
- 檢查：tests/all-products-list-20261225.test.mjs、node scripts/all-products-check.cjs、node scripts/all-products-live-check.cjs。未驗證：iPhone 真機、LINE 內建瀏覽器、搜尋引擎與 AI 實際收錄、七種語言母語校對。

## 2026-12-24 結帳頁：打開既有訂單時停在訂單資訊（只推分支，未合併、未部署）

- 從「我的訂單」或查詢碼打開訂單，直接停在「訂單與付款資訊」，手機首屏就看得到「前往回報付款」。原本停在頁首購物車。
- 剛下單、自動重查、換語言時的畫面位置不變。沒有改付款判斷、條款、SQL 或 Edge Function。
- 檢查：tests/open-order-position.test.mjs、node scripts/report-jump-check.cjs。未驗證：iPhone 真機、LINE 內建瀏覽器。


## 2026-12-24 結帳頁：訂單首屏補上「前往回報付款」

- 真實客人在 iPhone／LINE 內建瀏覽器完成轉帳下單後，停在「03 訂單與付款資訊」首屏，回報「無法點按回報」。回報表單與「送出付款回報」本身可按，但在手機首屏下方約兩屏；進度「待回報付款」看起來像按鈕卻沒有動作。
- 可回報時，進度下方新增「前往回報付款」，點了會捲到付款回報表單。目前步驟「待回報付款」也可點，效果相同。已回報、8591、海外單不顯示。
- 完成卡改為提示付款後按該按鈕。結帳頁按鈕加上 `touch-action: manipulation`，減少手機點擊延遲。沒有改付款判斷、庫存、售價、SQL 或 Edge Function。
- 測試：tests/checkout-report-jump-20261224.test.mjs。
- 併入手機首屏分支（未上線）時補上：從「我的訂單」或查詢碼打開既有訂單，直接停在訂單與付款資訊；原本停在頁首購物車，看不到回報入口。按鈕和回報表單同進退，付款回報遮罩出現時一起收起。
- 檢查：tests/report-jump-states.test.mjs、node scripts/report-jump-check.cjs。未驗證：iPhone 真機、LINE 內建瀏覽器。

## 2026-12-22 全站配色統一（Claude；獨立分支，接在首頁展示效果之後；未開 PR、未合併、未部署）

- 商品目錄、背景圖鑑、世界地圖改成和首頁一致的深藍頁首＋金黃重點，按鈕、篩選標籤、頁尾同步，內容區維持淺底。購買須知原本就是深藍頁首，只對齊色值和頁尾。
- 新樣式集中在 site-theme.css，由 shop.html、backgrounds.html、map.html 最後載入；拿掉就回到原本配色。結帳、會員、後台沒有載入。
- 圖鑑和地圖頁首的信箱由整條綠色改成小連結；桌機語言、LINE、信箱排成一排。載入時先留統計和活動快訊的位置，下方不再往下推（1366 寬位移 0.04 改 0.02，768 寬 0.50 改 0.03）。
- 圖鑑和地圖手機版（700px 以下）：頁首收成一排（語言、LINE、信箱圖示、選單），頁面連結收進選單，沒有 JavaScript 時照常顯示；「只看有在售商品」和統計同一排，統計可左右滑；排序和更多篩選同一排。428 寬第一張卡和地圖由約 830px 提前到約 490px（中文）。
- 地圖標記和「圖片暫缺」按鈕的讀屏名稱包含看得到的字，日文、韓文、泰文語序同步調整。選單程式移到 header-menu.mjs，四個頁面共用。
- 未驗證：真機、Safari。

## 商品詳情與購物車加「買了會收到什麼」（2026-12-23；整合分支，未上線）

- 商品詳情在購買按鈕下方、購物車在前往結帳下方，列出內容、交付、結帳前要註冊或登入，另有一行「交貨時間請看購買須知」連結。價格與按鈕位置不變，九種語言。
- 文字只取自現行條款第 1、12、15 條與購買須知；依 12/14 定案不寫交貨時間。套組顯示每套帳號數；已登入不提醒註冊。
- 「背景示意圖」標示改成 14px、實心深藍底加白框；沒有照片的商品，詳情圖片下方加一句「圖片僅供參考，以名稱及說明為準」（條款第 4 條）。
- 檢查：node scripts/purchase-info-check.cjs。未驗證：真機、Safari、其他七種語言母語校對。

## 結帳頁購物車與其他分頁同步（2026-12-23；整合分支，未上線）

- 結帳頁改數量、移除商品時先重讀購物車，只改那一項；其他分頁的變動會更新畫面和金額，送單中不換。
- 確認畫面開著時購物車有變動，會關閉並請客人重新確認；按下確認前再讀一次，內容不同就不送出。
- 下單成功只扣這張訂單的品項和數量；立即購買不動購物車。待確認的訂單重新整理後可以重試，重試時畫面列出原訂單的商品。
- 檢查：node scripts/checkout-cart-sync-check.cjs。未驗證：真機、Safari。

## 活動卡片好讀與按鈕高度（2026-12-23；整合分支，未上線）

- 活動時間改成一行大字；台灣訪客不再重複看到台灣場與所在地，海外多一行說明，跨時區場次保留台灣換算。寫法在 activity-time-text.mjs。
- 「背景未連結圖鑑」改成「背景圖樣待公布」；展開後只留一個收起；預設圖不再放看不清楚的字；來源連結寫出頁面種類與語言。新文字有九種語言。
- 會員頁的顯示密碼、切換註冊連結，以及結帳頁的條款摘要，高度都到 44px。

## 2026-12-22 首頁與商品目錄展示效果預覽（Claude；只推分支，未開 PR、未合併、未部署）

- 商品卡片改 4:3，依 card-crops.mjs 放大到寶可夢和背景；商品詳情仍顯示完整原圖，原圖與商品資料不變。快照 254 件有圖商品：227 件放大、23 件套組改成拼貼（每格只取寶可夢和背景）、4 件完整顯示。用圖片編號對應，換圖後設定自動失效。查未設定的商品：node scripts/list-card-crops.mjs。
- 手機頁首：首頁 219px 改 64px，商品目錄 226px 改 115px。語言、LINE、登入保留；頁面連結和 Email 收進選單。沒有 JavaScript 時不收合。
- 開場：沿用首頁影片的球（assets/hero/intro.jpg），1.9 秒，有略過鈕；點、滑動、按鍵也會略過；同次瀏覽播一次；帶 # 或語言、來源以外參數的網址不播；減少動態時不播。
- 圖片標示：分類有「大師球」的商品加紫框和「大師球」標示；套組依 bundle-info.mjs 顯示「N 隻一組」。圖示自行繪製，九種語言。
- 購物車英文「Empty cart」改「Clear cart」，確認視窗同步，按鈕加外框、至少 44px。
- 閃卡：電腦滑過、手機捲到時反光一次；有「色違」分類為彩虹光，有「背景」分類為金色光，不從圖片或名稱判斷。
- 主打輪播：最新上架清單前 5 件單品（排除套組、售完、下架和未設定裁切的圖），6 秒換一張，可暫停和手動切換；按鈕開啟商品頁，走原本的購買流程。「最新上架」接著排，不重複。
- 首頁商品圖離畫面 400px 內才下載。收尾區為大標題加原有的下單和 LINE 按鈕。
- 商品目錄桌機（1200px 以上）：頁首收成一排，信箱改成小圖示；搜尋、排序、只看有貨和價格同一排；九大地區移到第一排商品後面。1366×768 第一張卡片由 921px 改到 400px。較長的語言（例如越南文）導覽放第二列，由 shop.html 開頭的小段程式先判斷，載入後不往下推。
- 套組拼貼：761px 以上格子填滿整張圖，件數標示跨在圖片下緣；手機和搜尋縮圖維持原樣。
- 首頁收尾區手機上下空白縮短：標題上方 390 寬由 206px 改 88px。
- 新樣式和文字放在 showcase.css、showcase-text.mjs。結帳、會員、圖鑑頁的打包檔只差上面兩句英文。

## 2026-12-22 結帳頁：付款回報送出中的畫面（Claude；同一草稿 PR，未合併、未部署）

- 按「送出付款回報」且欄位檢查通過後，立刻收起付款資訊、倒數和表單，顯示「付款回報送出中，請勿再次付款」，直到有明確結果。成功顯示已回報；伺服器明確拒絕時恢復表單並顯示原因；結果不明時接著重新查詢。
- 送出中切換分頁、回到前景、網路恢復、切換語言都維持同一畫面，不會重複送出。恢復表單時保留欄位、截圖和付款時間。
- 前景自動重查第一次失敗：加一行「訂單狀態暫時無法確認，已付款請勿再付」，並暫停付款資訊的複製按鈕；查到後恢復。連續兩次失敗才整個收起，規則不變。
- 測試：tests/checkout-report-sending-20261222.test.mjs 21 項；scripts/checkout-report-check.cjs 改為四種付款方式 × 中英 × 五種結果，並檢查等待中的畫面。tests/v4-checkout-resume.test.mjs 的假環境補一個空函式，斷言不變。

## 背景圖鑑活動快訊補登（2026-12-23；只推分支，未開 PR、未合併、未部署）

- 依官方公告原位更新 4 張：1/2 木守宮經典社群日、1/9 雪妖女極致超級團體戰日、1/16 炭小侍社群日、1/23 極巨對戰日（官方只有日期，寶可夢與時間待確認）。
- 新增 6 張：1/17 超極巨千面避役補辦場（GMT+8～+14）、1/5 冬季遠足：暖身、1/19 出門釣魚中、GO Tour 阿羅拉地區高雄／洛杉磯／全球。
- 主活動、誘餌與交換加成、遠距額度分開寫。限時區的活動，不在開放時區的訪客不再看到「同樣依當地時間開始」與倒數。
- 沒有新增背景卡、商品、庫存或售價。來源與待確認見 docs/BACKGROUND-DAILY-2026-12-23.md。

## 2026-12-22 結帳頁訂單進度文字（Claude；同一草稿 PR，未合併、未部署）

- 完成的步驟才寫「已…」並打勾；還沒完成的寫「待回報付款／待確認收款／待交貨」，8591 是「待開賣場／待付款」，海外是「待聯繫報價」。英文同步（Report pending、Confirm pending、Delivery pending…）；結帳頁只有中英文，沒有其他語言要補。
- 逾期、取消、退款：只列真的完成的步驟，最後一格用 ✕ 寫原因，不再留下未完成的步驟。
- 店家直接核款、客人沒有回報過的訂單，第二格寫「已付款」或「已收到部分款項」，不寫「已回報付款」。
- 圖示分四種（✓ 完成、● 目前、空圈未開始、✕ 停止），目前步驟有 aria-current="step"，每一步都有讀屏文字；步驟文字對比都在 4.5:1 以上。320 寬英文單字不切斷。
- 只改顯示，付款判斷沒有動。測試：tests/order-steps-page-20261222.test.mjs（18 種狀態 × 中英，使用真正的 renderOrder）；共用工具 tests/checkout-page-harness.mjs。
- 新增 scripts/checkout-report-check.cjs：用假資料重現「付款回報結果不明」，不連網。

## 2026-12-22 結帳頁：付款回報結果不明時重新查詢、矮螢幕購物車列（Claude；同一草稿 PR，未合併、未部署）

- 付款回報沒拿到明確結果（斷線、逾時、回應讀不懂、伺服器說已有回報）：先收起付款資訊和表單，自動重新查詢訂單，再依訂單狀態顯示「已回報」或恢復表單。恢復時保留填寫內容、付款時間和截圖。欄位、期限這類明確拒絕維持原本的紅字提示。
- 頁面停在前景時的自動重查：第一次失敗不打擾，15 秒後再查；連續兩次失敗才收起付款資訊並顯示「重新查詢」。網路恢復時自動再查一次。這樣短暫斷線不會擋住客人，也不會一直顯示無法確認的付款資訊。
- 讀不懂的伺服器回應（不是 JSON）一律當成結果不明，不再當成功處理；下單也適用，會保留原訂單供重試。
- 矮螢幕桌機（寬 961 以上、高 650 以下）：購物車列改靠右下角、寬度依內容，第一張搜尋結果的名稱和價格不再被蓋住；右邊第二張卡仍會被蓋住一部分，捲動即可看到。字級和按鈕大小不變，打字前後位置相同，其他尺寸不變。
- 測試：新增 tests/checkout-report-recheck-20261222.test.mjs 25 項，載入整份 checkout.mjs 和真正的 renderOrder，只替換瀏覽器元件、時間和伺服器回應；tests/pay-clock.test.mjs 逐字比對的兩行照新寫法更新。
- 未處理：訪客返回後自動復原訂單、進度條文字。未驗收：真機退到背景與鎖定手機、BFCache。

## 2026-12-26｜入帳時間保留秒數（Claude；隔離分支，SQL 未執行、未合併）
- 後台登錄入帳時間可另外填秒數。明細只到分鐘、付款期限又落在同一分鐘時，顯示「無法判斷」並說明原因，不判成準時或晚付。
- 付款期限顯示到秒。已併入 #232 的下單限制說明修正。
- 測試：tests/order-rules-and-timing.test.mjs 增加 1 項。

## 2026-12-22｜訂單保留當時設定、付款時間提示（SQL 草稿，未執行、未合併）
- supabase/review/order-rules-and-timing.sql（回復：同名 -rollback.sql）：新訂單補記下單當時的設定、條款代碼與原本付款期限，舊訂單不補；公開設定多回傳 max_unpaid_per_buyer；後台可登錄核實的入帳時間。
- 後台訂單詳情新增「付款時間」區塊：準時付款、準時付款但較晚或沒有回報、晚付款、無法判斷。只提醒，不改訂單狀態。資料庫還沒套用時顯示「無法判斷」。
- 測試 tests/order-rules-and-timing.test.mjs（PGlite 假資料）；和 #220 的 SQL 兩種套用順序結果相同。

## 2026-12-26｜下單限制說明補齊（Claude；隔離分支，未合併）
- 未付款訂單上限的中英文說明補上「已回報付款、等本店核對的訂單也算在內」，結帳頁、展示頁、被擋下時的訊息和後台欄位名稱一致。只改說明，計算方式不變。
- 測試：tests/order-rules-20261222.test.mjs 增加 1 項。

## 2026-12-22｜付款期限與下單限制改讀設定（前台草稿，未合併）
- 新增 order-rules.mjs：購買須知、結帳頁摘要、付款流程說明裡的付款期限、回報期限、每單件數、未付款筆數，都由結帳設定產生。讀不到就用不含數字的說法；能不能付款的判斷不受影響，仍照訂單自己的期限。
- 已回報的訂單統一寫「保留到本店確認收款或取消訂單」。
- 未付款筆數要等資料庫的 config 回傳 max_unpaid_per_buyer 才會顯示數字，之前先寫「也有上限」。
- 測試 tests/order-rules-20261222.test.mjs 6 項；既有 6 個測試檔的比對文字改成新寫法。

## 2026-12-22 V4.3 小修：商品名稱括號不斷行、翻譯重複鍵（Claude；草稿 PR，疊在 #229 605e670 上，未合併、未部署）

- 商品名稱「（大師球）」在小螢幕斷成「（大師／球）」：新檔 product-name-wrap.mjs 把短括號（7 個中文字以內）包成不換行的 span，用在商品卡、詳情標題、購物車、追蹤清單、首頁新品。文字內容不變；只處理全形括號，英文名稱不變；太長的括號照舊換行，有「・」分段時只保護最後一段。
- 翻譯「{n} 樣商品在售中」重複：刪掉被後面同名鍵蓋掉的那一行，實際顯示的文字不變。
- 圖鑑 BG-0235、BG-0279：關聯清單裡有不在目錄的商品 ID，但前台只連得到目錄裡的商品，實測詳情、放大視窗、活動快訊都沒有連到下架頁，所以沒有改程式和商品資料。
- 本機假資料量測（外部請求全部攔截，不連 Supabase）：320×568、390×844、768×1024、1024×768、1280×550、1920×1080 × 中英 × 瀏覽／搜尋 × 有無購物車，共 48 組，首卡、名稱、價格、購物車列位置和修正前完全相同。
- 購物車列遮擋（只量測，未改設計）：搜尋時 320×568、1024×768 的首卡名稱和價格都沒被蓋住；1280×550 名稱部分被蓋、價格看不到。
- 測試：新增 tests/product-name-wrap-20261222.test.mjs 6 項；tests/shop-home-2026-12-14.test.mjs 的首頁新品名稱比對改成新寫法。
- 商品目錄頁首的 Email 綠條在平板（601～1024 寬）收起；手機、桌機、其他頁面和頁尾 Email 不變。測試 tests/shop-tablet-email-20261222.test.mjs 1 項。
- 新增 scripts/manual-resume-check.mjs：只在本機跑的假訂單伺服器，給真機測切換分頁與 BFCache 用；不連 Supabase、不接受下單，不會發布到網站。附 1 項測試。
- 未驗收：真機、GitHub CI（疊加 PR 不會觸發）。

## 2026-12-21 V4.3 桌機搜尋結果改橫式卡片（Claude 臨時接管；草稿 PR，疊在 #228 上，未合併、未部署）

- 依 Dot V4.3 P1：1280×550、1366×768、1920×1080 搜尋後，第一張卡的名稱和價格都在首屏下（≤1024 已在 V4.2 改成橫式卡片）。site-refresh.css 新增 @media(min-width:1025px)，搜尋狀態沿用 ≤1024 的橫式規則，只另外決定欄數（minmax 400px）。一般瀏覽的直式大圖卡不變。
- 本機假資料量測（Supabase 全部攔截）：修正後 1280×550（空購物車）、1366×768、1920×1080 中英文的名稱和價格都在首屏；一般瀏覽 24 組位置和修正前完全相同；1024、390、320 不變。
- 未處理：1280×550 有購物車時，底部購物車列（y466）仍會蓋住第一張卡名稱；搜尋時「自助結帳說明」收起造成搜尋框上移 68px（1920 為 125px、手機 102px），這是 V3 P1-1 與 V4.2 註解互相矛盾的取捨，待 Jacky 決定。
- 測試：npm ci、check-site、npm test 1012/1012（新增 tests/search-desktop-cards-20261221.test.mjs 3 項，拿掉修正會 3 項全失敗）、npm run build 後打包檔不變、cmp admin.html cloud-admin.html、git diff --check。Node 22（與 CI 相同）。
- 未驗收：真機、Dot 複驗。

## 2026-12-21 第十階段 V4.2 前台補修（Duet；分支 claude/f10-v42-front-1797595254，以 #225 841c2f0 為基底，未合併、未部署）
- 量測方式：本機裝 Chromium 被環境擋下，改用雲端 Chromium＋暫存分支 claude/f10-v42-probe-1797595254 的 dev/probe.html（不進 PR）。結帳用 srcdoc iframe 390×844、假設定（一般 350ms／慢速 1500ms＋模組晚 1200ms）、每格 3～5 次新框架；圖鑑用 axe-core 4.10.3 明確開 label-content-name-mismatch，CSP 擋圖讓 48 張全變代用封面；搜尋首屏用 355 件快照。
- P1-01 結帳 CLS：根因是模組在第一次畫面之後才顯示「需先登入」卡＋英文翻譯（.layout y255→429／480），訪客可結帳時再收卡跳回，載入失敗時整塊 .layout display:none 讓 footer 移位。修法：checkout.html 在各區塊後面放小段 inline script，第一次畫面前就排好語言、登入卡、訪客版聯絡卡、購物車列數；訪客可結帳／載入失敗改在同一張卡換文字（新增「也可以不登入，直接以訪客身分結帳。」與「重新整理」），載入失敗不再收起版面。修改前中位數 0.143～0.343；修改後中英三狀態×一般／慢速×各 5 次，中位數 0～0.0156、最大 0.0156（剩下來源：失敗文字比登入文字多一行）。
- P1-03 圖鑑代用封面放大鈕：axe 把系列、地區兩個 span 接成「ANA飛機日本」，對不上名稱「放大 ANA飛機 日本 背景圖」（WJ 偽元素不算）。兩段之間加空白、放大鈕內不顯示「查看收藏詳情」、WJ 標誌改成無替代文字。中英各 48/48 通過，正常圖片 0 違規；真實 Esc 關閉後焦點回到放大鈕。
- 英文詳情：description-en.mjs 加套組明細詞彙（取自本站英文商品名）、城市清單、WJ-0009 價格與髮色；全目錄英文說明 0 件含中文。WJ-0009 說明同時列單區價，bundle-info 不再推算「每套 4 個帳號」，照原文「每隻寶可夢各 1 個帳號」。
- P1-02 搜尋首屏：只在搜尋狀態，1024 寬以下改橫式卡片（名稱、價格在前），各尺寸不重複顯示關鍵字篩選列；矮螢幕桌機收起語言說明與英文小標。375／390／768／820 價格進首屏；320 與 1024 只有購物車底欄出現時被蓋住；1280×550 首卡仍在首屏外（待決定是否收起頁首 Email 大按鈕或分類改一列）。
- 未改：付款判斷、交易規則、#225 的期限保護、正式條款、SQL、Edge Function、正式資料。

## 2026-12-21 第十階段 V4 前台優化（Duet；分支 claude/f10-v4-front-1797595254，以 #221 115a0f0 為基底，未合併、未部署）

- P1-1 結帳頁 CLS：開頁就排好最終版面。聯絡卡載入中改用 .booting（visibility:hidden 保留位置），不再先 hidden 再顯示；瀏覽器沒有會員登入紀錄就直接用「需先登入」版面（預設不開放訪客結帳），有紀錄先放會員列；購物車依本機筆數先放同高的載入列。設定回來若允許訪客才改回。付款狀態更新、錯誤訊息未動。
- P1-2 圖鑑放大鈕：鈕裡只留圖，類型、待核對、⤢ 移到鈕外疊在圖上；代用封面時名稱改用封面上看得到的系列與地區；WJ 標記改 CSS 裝飾。沒有忽略規則、沒有拿掉功能。
- P1-3 英文商品詳情：新檔 description-en.mjs，只有中文說明時逐句翻固定句型（📦 交付說明沿用 accountNote、指定性別、套組含…各一隻、N 隻皆為大師球、全色違共 N 隻），寶可夢名用 PokéAPI 中英對照；看不懂的行原樣保留，中英並列的說明只補英文行沒有的指定性別。全目錄英文詳情含中文從 94 件降到 6 件（剩組合包明細、公路之旅城市清單等）。
- P1-4 手機：排序選單與搜尋框、清除鈕同一列；只有搜尋字時不再重複顯示「目前篩選」列。字級、按鈕高度不變。
- 測試：tests/v4-front-20261221.test.mjs 5 項；tests/checkout-account-ux、tests/a11y-v3 依新結構更新。#221 本身有 3 個舊測試不過（password-eye、pay-clock、reported-no-repay 的程式樣式斷言），本分支沒動。
- 未驗：本機沒有瀏覽器，CLS、axe、320／390 實際位置都要 Dot 重測。

## 2026-12-19 第十階段 V3 P0-1 補修（Dot V3 複驗）＋ P1-4 無障礙（Duet；分支 claude/f10-v3-front-1797595254，未合併、未部署）

- P0-1 補修：Dot 在 a25b63e 重現「剛下單 → 別頁回報 → 原頁按更新」和「原頁跨過第 61 分鐘自動更新」時，完成卡 #orderDoneText 與頁首通知仍寫「請依下方資訊付款」。改成完成卡依畫面上的訂單狀態（payInfoMode）決定文字：只有可付款才有付款指示；已回報顯示「請勿再次付款」那句；付款期限已過、已停止都寫勿再付款。下單時頁首那句付款提示，狀態離開可付款就改成「訂單狀態已更新，請看下方最新狀態」。新函式 doneMessage 在 checkout-service.mjs。測試 tests/done-card-v3.test.mjs（銀行、無卡 ×2、LINE Pay × 第 10／59／60／61／75／119／120／125 分鐘、已核款、已取消、8591、海外）。
- P1-4 對比（Dot axe 10 狀態）：圖鑑代用封面字 #8a6a24→#725616（4.07→5.54）、.evidence #8b7a56→#6f6142；結帳／登入／註冊 --muted #727969→#5f6657、.eyebrow #7b7c57→#63643f；官方 LINE 按鈕與須知 LINE 按鈕、LINE Pay 步驟圓點底色 #06c755→#05843a（白字 2.26→4.81）。
- P1-4 名稱：圖鑑「詳情」按鈕不再覆寫 aria-label，名稱就是卡片上看得到的文字；「放大」按鈕保留 aria-label，圖片區設 aria-hidden，不重複朗讀。
- P1-4 鍵盤：賣場頁 scroll-padding-bottom 110px，Tab 到的元素不被底部購物車列蓋住；輸入框、下拉、摺疊標題有焦點框。沒有忽略規則、沒有拿掉功能。
- 未驗：本機無法下載瀏覽器跑 axe，修正後的 axe 數字請 Dot 在新候選重跑。

## 2026-12-19 第十階段 V3 P1：手機搜尋首屏、平板、套組單位、8591 預覽（Duet；分支 claude/f10-v3-front-1797595254，未合併、未部署）

- P1-1 手機搜尋：有搜尋字時收起地區輪播和自助結帳提示，結果直接接在搜尋列與篩選下面；清空就恢復。沒搜尋時地區輪播排在第一列商品之後（依實際欄數），不縮字、不縮按鈕或圖片。
- P1-2 平板：直式 761px 以上的首頁主圖依視窗高度限寬，768×900、820×950 首屏看得到主按鈕；平板商品詳情購買列固定在視窗底，捲過價格後購買列顯示價格；「購買須知」連結保留 160px 捲動邊距，不被購買列蓋住。
- P1-3 套組：新檔 bundle-info.mjs。名稱寫「套組／組合／一套／各一」、英文 Set／Bundle，或名稱寫明 2 隻／款／種以上，就是套組。套組庫存顯示「剩餘 N 套／庫存：N 套」（7 種語言），購物車缺貨提示同步。交付說明只用資料寫明的數字：每隻各 1 個帳號 → 「每套交付 N 個帳號」；同一帳號 → 「每套 1 個帳號，同一帳號內含 N 隻」；沒有數量就沿用原本那一行，不推算。卡片、詳情、購物車、結帳都走 stockLabel／accountNote 同一來源。
- P1-3 8591：結帳頁選 8591（含未登入預覽）下單前就列商品小計、8591 手續費、8591 應付金額三行，與下單後同一算式 p8591Amounts；匯率與規則沒改，海外仍是參考說明。
- 測試：tests/bundle-units-v3.test.mjs 5 項；tests/order-limits-20261218.test.mjs 改成新規則（原本「8591 應付金額不先顯示」由 V3 推翻）。

## 2026-12-19 第十階段 V3 P0-1：已回報付款防止重複付款（Duet；草稿 PR #216，未合併、未部署）

- 依 Jacky V3：付款區改用 payInfoMode 判斷顯示內容，順序是「已回報 → 付款期限已過 → 已停止 → 8591／海外 → 收款資料」。已回報、待人工核對只顯示「已收到您的付款回報，正在等待人工核對，請勿再次付款。」，沒有金額、帳號、步驟、複製鍵。
- 摘要保留訂單編號、狀態、付款方式，金額改標「訂單總額」，有回報時間就顯示「付款回報時間」。倒數、回報期限提示、回報表單、再次回報都隱藏（倒數與表單沿用既有判斷）。
- 狀態文字拿掉「（24 小時內）」（沒有批准的核對時效）；會員訂單列表英文用同一句。
- 返回上一頁從瀏覽器快取還原時（pageshow persisted）立刻重畫並重抓，避免舊畫面重新出現收款資料。
- 測試：tests/reported-no-repay-20261218.test.mjs 改為 7 項：銀行、無卡、無卡 2、LINE Pay × 第 10／59／60／61／75／119／120／125 分鐘共 32 例；未回報單 60＋60 規則不變；已核款、取消、逾期、自動取消、回報失敗、8591、海外；重新整理／新工作階段／背景回來／返回上一頁。

## 2026-12-18 第十階段 P0 補修：已回報付款不再顯示收款資料（Duet；草稿 PR #216，未合併、未部署）

- 問題（Dot 第十階段 B 組，dd9cc7a，390×844，6/6 重現）：銀行或 LINE Pay 單「已回報付款・待人工核對」時，在第 10／75／125 分鐘開查詢頁，下方仍顯示應付金額和可複製的收款資料，客人可能重複付款。
- 原因：renderPayInfo 只看付款期限（pay_closed）和已取消／已付清，沒有先看 payment_reported。
- 修正：checkout-service.mjs 新增 reportedAwaitingCheck（已回報、未付清、狀態仍是待付款、方法是轉帳／無卡／LINE Pay）；付款區最先判斷它，成立就只顯示「已收到你的付款回報，Wu Jacky 核對中，請勿再次付款……」，不顯示金額、帳號、步驟和複製鍵。沒有寫核對時限。未回報單的 60＋60 分鐘規則不變。
- 測試：新增 tests/reported-no-repay-20261218.test.mjs 3 項（含 Dot 的 6 個情境；舊程式跑這支會失敗 1 項）。非 PGlite 747/747、check-site 通過、diff --check 乾淨。PGlite 未跑；瀏覽器實測交給 Dot 複驗。
## 2026-12-18 第十階段 P1-1：背景圖鑑核對與首頁新品破圖備援（Duet；草稿 PR，疊在 P0-3 草稿上，未合併、未部署）

- BG-0240 社群日 2026：Kingambit 中文名改為「仆斬將軍」。官方繁中名是「仆斬將軍」（Bulbapedia 中文名仆斩将军、gameinfo 繁中頁仆斬將軍），第九階段 #206 寫的「仆刀將軍已正確」是錯的，以皮皮的說法為準。搜尋名單本來就是仆斬將軍。
- BG-0279 曼谷：repo 只連泰國曼谷商品（WJ-0028，id 8d58e354…），沒有連 WJ-0009 四色套組；WJ-0009 只連 BG-0191～0194。加測試防止之後誤連。WJ-0028 目前不在公開目錄（12/03 起），所以圖鑑頁不會顯示它，等 2027/2/13 上架就會出現；這不是錯連。
- BG-0235 暗黑蒼穹：「死連結」是 WJ-0035 紫黑背景-極巨化（id 72d40e23…）12/03 起不在公開目錄，但 repo 預設清單和正式資料庫覆寫（77 筆）都還留著。前台只顯示目錄裡有的商品，所以畫面上不會出現壞連結。正式資料庫覆寫只提建議，不改。
- BG-0288 冠軍色背：32 件，維持。
- 首頁「最新上架」：圖片讀不到時最多換一次備用網址，再失敗換成「◓ 商品圖片整理中」，不顯示破圖、不無限重試；沒有圖片路徑時直接顯示同一個樣子。正常讀圖流程不變。
- 測試：非 PGlite 748/748 通過（新增 tests/p1-backgrounds-images-20261218.test.mjs 4 項）、check-site 通過、diff --check 乾淨。首頁新品在 githack 預覽讀不到商品（區塊不顯示），沒做瀏覽器實測。

## 2026-12-18 第十階段 P0-3：交易修正（Duet；草稿 PR，疊在 #214 整合候選上，未合併、未部署）

- 件數上限：真正的來源是資料庫自助結帳設定 max_units（預設 20，後台「每單最多件數」可改 1–99），下單時資料庫用「所有商品數量加總」比對（self-checkout.sql:556）。不是單一商品數量、不是幾種商品、不是組合包隻數或交付帳號數。
- 舊問題：商品目錄購物車每項可加到 99、沒有算總數；結帳頁寫死 20；立即購買沒檢查上限，所以 Dot 看到 21 件還能進結帳頁並看到 8591 應付金額（實際送單會被資料庫擋）。
- 修正：新增 order-limits.mjs（讀 max_units，讀不到用 20；數量加總）。購物車超過上限不能前往結帳並顯示「一筆訂單最多 {n} 件，可結帳的商品目前共 {m} 件」；＋按鈕到上限停用；立即購買超過上限停止並說明，不自動改數量；結帳頁超過上限不顯示 8591 應付金額、不能送出。結帳未開放時的 LINE 詢問購物車仍保留每項 99 的舊限制。
- 未定價：顯示文字由「私訊詢價」改為「請洽詢」（派工指定）。商品卡、詳情、購物車、結帳、首頁新品、背景圖鑑、LINE 詢問文字一致；後台不動。不能結帳、不會變免費的三層防護不變（listedPrice／itemState／資料庫）。
- 組合包帳號說明：商品目錄購物車加上商品說明的 📦 那一行，詳情、購物車、結帳頁、最後確認四處一致。只搬既有文字。快照 355 件中 18 件組合包全部有 📦 行（每隻各 1 帳號 20 行、同一帳號 5 行）。
- 立即購買、付款時限：沒改。既有測試已涵蓋（buy-now.test.mjs 5 項；pay-clock.test.mjs 7 項：59:59 可付、60:01 只能回報、120:01 關閉、分頁回來重查、裝置時間校正、畫面只往前）。資料庫端 payment-grace.test.mjs 是 PGlite，Jacky 未批准，沒跑。
- 測試：非 PGlite 744/744 通過（新增 tests/order-limits-20261218.test.mjs 7 項；3 個舊測試改成新程式碼形狀）、check-site 通過、diff --check 乾淨。瀏覽器實測未做（githack 預覽讀不到正式商品與結帳設定）。
## 2026-12-18 第十階段 P0-2：電腦版首頁重新排版（Duet；草稿 PR，疊在 #214 整合候選上，未合併、未部署）

- 原因：site-refresh.css 在 761px 以上把影片高度限制在 min(40svh,420px) 且 object-fit:cover，地球被裁成中間一條；頁首 2～3 列（約 200px），1280×600、1366×600 看不到「立即線上下單」。
- 作法（只動電腦版，760px 以下手機不動）：761px 以上影片改完整 16:9（contain）；900px 以上橫向螢幕改兩欄（左影片、右標題／數量／活動／主按鈕／LINE 詢問／步驟／購買須知），頁首合成一列（Logo、四個導覽、語言、官方 LINE、Email、會員登入）。1279px 以下 Email 只留信封圖示（滑過顯示信箱，讀屏仍讀完整信箱），1099px 以下會員登入只留圖示（aria-label 保留）。
- 一列放不下（西文、英文在 911 寬、瀏覽器放大 150%）時，landing.mjs 加 header-wrap，導覽改到第二列，避免與語言選單重疊。
- 標題強調字改用 keep-all：中文「一次找齊」不拆開，西文等長語言可正常換行；右欄 min-width:0 不被長字撐寬。
- 截圖（修改前＝正式站、修改後＝本分支 githack 預覽，同尺寸）：/mnt/project-files/screenshots/f10-desktop/。瀏覽器縮放與 Windows 縮放用等效視窗大小代替（雲端瀏覽器無法真的按 Ctrl+＋）；1280×550 無法設定（視窗最小高 600），未測。
- 預覽站「3 件商品」：githack 來源讀不到完整商品，main 預覽也一樣，不是本次修改造成；正式站顯示 350+。
- 測試：非 PGlite 單元測試 737/737、check-site 通過、git diff --check 乾淨。未測：真 Windows 縮放、真 Chrome 縮放、真手機、Safari／Firefox。

## 2026-12-18 第十階段 P0-1：共同整合候選（Duet；草稿 PR，未合併、未部署）

- 以最新 main 46b9d2b 為基底，依序合入 #206（4e79c67）、#209（c98eb81）、#210（47b748f，已含 #208 2ec2d91）、#211（050e45e）。#205 只供分析未合入；#193～#196 已在 #209、#188～#191 已在 #208，不重複合入。
- 真衝突：storefront.mjs openDetail（#210 立即購買停止提示＋#209 詳情網址同步與手機價格列，合併成一個函式）、checkout.css／guide.css（兩邊樣式都保留）。HTML 衝突只有版本號，保留 #209 的無障礙標籤與背景搜尋提示文字。
- 修正：#208 帶進 repo 根目錄的 crm-1280.png／crm-390.png（CRM 假資料示範截圖）不部署，整合分支已移除。
- 重新 npm run build（全部打包檔與版本號），不沿用舊 bundle。
- 測試：非 PGlite 單元測試 118 檔 737/737、check-site 通過、git diff --check 乾淨。31 個含 PGlite 的測試檔未跑（等 Jacky 批准 J2）。瀏覽器類測試未跑。

## 2026-12-17 背景圖鑑第九階段 C 組：商品關聯與 ANA 藍色飛機狀態（皮皮工程師；草稿 PR，未合併、未部署）

- BG-0287 ANA 藍色寶可夢飛機：官方 2026-12-11 13:00 JST（台北 12:00）已開始，改為已推出；圖樣仍是 PokéXperience 先行圖，說明照 BG-0288 的寫法。counts：official-event-confirmed 223、upcoming 2。
- BG-0288 Champions：串接 32 件冠軍色背商品（寶可夢都在官方本活動團體戰名單內）。
- BG-0289 雅加達：串接 WJ-0382、WJ-0383。
- 維羅博士助手皮卡丘單隻：WJ-0263→BG-0222（藍隊布蘭雪）、WJ-0264→BG-0220（紅隊坎德拉）、WJ-0265→BG-0221（黃隊史帕克）；三隻套組 WJ-0052 不變。
- BG-0084：移除已下架舊商品 28a5eb28，保留 WJ-0082、WJ-0083。
- 沒改：BG-0192／0193／0194 維持 2026-09-12～2029-09-11、已推出（官方跨區集章頁寫台北、新加坡、馬尼拉三個集章點 2026-09-12 起開放），舊 PR #150 的城市慶典日期結論不採用。BG-0235（失效連結在資料庫覆寫裡）、BG-0279（是否改連 WJ-0009 待 Jacky 決定）只列建議。BG-0240 #983 中文名「仆刀將軍」已正確。
- 測試：npm ci、npm run build、npm test 801/801（新增 tests/background-links-2026-12-17.test.mjs 6 項）、git diff --check、check-site 通過。
- 未驗收：正式站、真手機。

## 2026-12-17 第九階段 P0-3：未定價商品不得結帳或當免費（Claude；草稿 PR，疊在 #208 上）

- Jacky 決策 6：商品價格不是正整數（沒填、0、負數、小數）一律當「請洽詢」。商店與結帳讀商品時先轉換（storefront-service.mjs listedPrice／withListedPrices），購物車狀態 itemState 對售價 0 回「詢價」。原本資料庫結帳已會擋（price_is_inquiry、null、<=0），這次補前端：售價 0 不再顯示 NT$0、不能加進結帳。
- 顯示文字維持「私訊詢價」，是否改成「請洽詢」待 Jacky 確認（K3）。
- 條款第 3、8、9、11、13、14 條中英修訂草稿在交接文件 46 號（不放 repo、未套用）。
- 測試：新增 tests/unpriced-inquiry.test.mjs 3 項；非 SQL 單元測試 623/623；check-site 通過。

## 2026-12-17 第九階段 P0-2：#188～#191 交易功能整合到最新 main（Claude；草稿 PR，不關閉原 PR）

- 以第八階段整合 9f5aaeb 為基礎（已含 #188 1063244、#189 9bfba9f、#190 0711d21、#191 c4ddc15），合入最新 main 0dae1a8（#197 未付款上限、#198 購買須知、#200 後台雙重驗證）。
- 衝突：admin.html／cloud-admin.html 同一行（main 多了雙重驗證對話框，保留 main 版本，不重複背景編輯對話框）、shop.html 與打包檔只有版本號（重新 build）、PROGRESS.md 兩邊都保留。
- 核對 main 的更新沒被蓋掉：購買須知已無「關於 Wu Jacky」、cloud-admin.mjs 有雙重驗證、self-checkout.sql 有 unpaid-cap-reported、members worker 有 aal2 檢查。
- 測試（本輪禁止執行 SQL，只跑非 SQL）：單元測試 620/620、check-site 通過、webp-fallback 4/4、crm-ui 10/10；catalog-fallback 0/6、form-errors 3/9 在 main 上結果相同（既有，P2 查）。

## 2026-12-17 B-CART 立即購買只結本次選擇（Claude；草稿 PR，未合併、未部署）

- Jacky 12/17 定案：立即購買只結算當下選的 SKU 和數量，原購物車保留；庫存不足就停止結帳並提示。
- 新增 buy-now.mjs：選擇存在本分頁 sessionStorage（wj_buy_now_v1，2 小時失效），前往 checkout.html?buy=now；購物車 localStorage 不讀寫、不合併。
- storefront.mjs：buyNow 改用 buyNowCheck（用畫面上的數量檢查庫存），不足時在詳情顯示提示並停止；數量改變或重開詳情時收起提示。
- checkout.mjs：?buy=now 只列那一件，數量調整只改本次選擇；下單成功只清本次選擇、不動購物車；選擇失效時顯示說明，不退回整車；提供「改為結帳整個購物車」連結。另補一筆超過 max_units 時的提示。
- 測試：npm test 782/782（新增 tests/buy-now.test.mjs 5 項，更新 self-order-visibility 1 項）；本機 Playwright（外部請求全攔、Supabase 用假回應）19/19。
- 未驗：真機、真實下單、會員登入後的完整送單（本機無法送單）。
## 2026-12-17 B-PAY-CLOCK 結帳頁跟著付款時限切換（Claude；草稿 PR，未合併、未部署）

- 問題（Dot B 組）：結帳頁開著跨過 1 小時付款期限時，帳號與複製鈕仍在；自動取消一律寫「逾時未付款」，但準時付款未回報也會被取消。
- checkout-service.mjs 新增 payPhase／orderAsShown（只管轉帳、無卡、LINE Pay 代收）：期限內 pay；付款期限後、回報期限前 report（勿再付款、保留回報）；回報期限後 closed（不能回報，請聯絡 LINE）。8591 與海外單時限規則待決策，照伺服器狀態。
- checkout.mjs：每秒檢查階段，變了就立刻重畫並向伺服器重抓一次（30 秒內最多一次）；回到分頁時馬上檢查。站內方式自動取消文案改為「期限內未收到付款回報，已自動取消・已付款請聯絡官方 LINE」。
- 測試：npm test 781/781（新增 tests/pay-clock.test.mjs 4 項）；本機 Playwright 假時鐘 9/9（59:00→60:01→120:01、背景分頁跳過兩個期限）。
- 12/17 補測（裝置時間錯誤、休眠、重新整理、切換分頁、跨越期限）：
  - self-checkout worker 成功回應加 server_time（草稿，需部署 Edge Function 才生效）；checkout-service 記錄伺服器−裝置時間差，結帳頁用校正後時間判斷。
  - 舊後端（沒有 server_time）：用伺服器回傳的 pay_closed／expired 夾住裝置時間；付款／回報期間每 60 秒（分頁顯示時）重抓一次；畫面階段只往前走（pay→report→closed），不會因重抓跳回可付款。
  - 本機 Playwright 假伺服器 34/34：基本流程（新／舊後端）、裝置快／慢 10 分鐘（新／舊後端）、休眠 75 分鐘、重新整理、背景分頁不輪詢、回前景立即檢查。
  - 舊後端剩餘限制：手機快 N 分鐘時，付款資訊約提早 N 分鐘收起（保守）；手機慢時，跨過真實期限後最多約 65 秒才收起。部署 server_time 後兩者都消失。
## 2026-12-17 B-UNIT-GUARANTEE 顯示修正（Claude；草稿 PR，未合併、未部署）

- 只做不涉及商業決策的顯示：商品說明裡既有的「📦 每隻寶可夢各 1 個帳號／所有寶可夢在同一帳號」原樣帶到結帳頁購物車列與最後確認（附英文）；最後確認明細一律展開，標「N 款・共 M 件」，每列寫 SKU、單價 × 數量、小計；結帳頁「需要先處理」改以「項」計列數，不再和件數混用。
- 未做（待 Jacky 決策）：分帳套組庫存單位（組／帳）、部分交付與缺件處理、色違保證口徑（等 #184 條款第 3 條生效版本）。
- 測試：npm test 779/779（新增 tests/unit-display.test.mjs 2 項，更新 2 項舊斷言）；本機 Playwright（checkout-review.html 展示頁，390px）7/7。
## 2026-12-17 B-PAY-ROUTE 三條付款路線分開說明（Claude；草稿 PR，未合併、未部署）

- 以 claude/guide-payment-flow 草稿（edf2a61，已補 8591 香港區、購買流程分付款方式）為基礎，一般合併最新 main。
- checkout-service.mjs 新增 PAY_ROUTES／payRoute：新台幣站內（轉帳、無卡、LINE Pay）、8591（台灣／香港）、海外（LINE 報價）各寫「在哪裡付、期限、要不要在網站回報」，只用網站既有公開規則（1 小時付款、2 小時回報；12 小時內開賣場／報價、之後保留 24 小時）。
- 購買須知第 04 節依後台開放的方式列出路線卡；結帳最後確認加一列「🧭 付款流程」，文字與購買須知同源。
- 未寫（待 Jacky 決策）：逾期入帳、重複付款、8591 平台保管與撥款、幣別與手續費退還、退款方式、無 LINE 的備援聯絡。
- 測試：npm test 786/786（新增 tests/pay-route.test.mjs 4 項）；本機 Playwright 6/6（390px 購買須知三張路線卡、無水平溢出、英文、最後確認付款流程）。

## 2026-12-16 購買須知：付款方式補 8591 香港區、購買流程依付款方式分流、FAQ 分開核對與交付（Claude；草稿 PR，未合併、未部署）

- 依 Dot 品管 12/15。不改付款期限、回報寬限、hold_minutes、條款內容與付款設定。
- 付款方式：guide.mjs paymentGroups 與結帳頁同條件（後台有開 p8591）在港幣組列「8591 香港區」；沒開就不列，不新增未啟用的方式。
- 購買流程第 ③ 步拆三種：轉帳／無卡／LINE Pay 在訂單頁回報；8591（台灣區、香港區）在專屬賣場購買、不需網站回報；港幣／人民幣／令吉／美元依官方 LINE 報價付款、截圖傳 LINE、不需網站回報（依 checkout-service.mjs p8591_no_report 與海外流程現況）。
- FAQ「付款後多久收到？」加導讀「先付款核對（第 10 條）、確認收款後才計交付時間（第 11 條）、8591 與海外依第 9 條」，改引用第 10、11 條原文；導讀不寫時數，時數以正式條款為準。
- 測試：npm run build、npm test 782/782、check-site 通過；新增 tests/guide-payment-flow-20261216.test.mjs。本機 Playwright（條款與付款設定用模擬資料，非正式條款）320／390px：港幣組出現 8591 香港區、無水平捲動、無 JS 錯誤。正式站與真機未驗收。
## 2026-12-17 品管報告小錯：頁尾連結、搜尋網址 q（Claude；草稿 PR，未合併、未部署）

- 依 ChatGPT 12/15 品管報告的驗收結果，Jacky 12/17 同意修。
- backgrounds.html、map.html 頁尾「返回商品目錄 ↗」原本連 index.html（首頁），改連 shop.html；語言參數由 backgrounds.mjs 的 syncCrossLinks 自動補上（載入時和切換語言時）。
- 商品目錄搜尋：home-refresh.mjs 新增 searchUrl，搜尋框輸入、按重設、按篩選標籤（含清除全部）後 300ms 用 history.replaceState 把 q 寫回網址，保留 lang 等其他參數；清空時移除 q。不新增上一頁紀錄。原本只讀 ?q=、不寫回。
- 8591 香港區（購買須知付款清單、8591 不用回報）這次沒做：草稿 #191（B-PAY-ROUTE）已包含同樣的修改，避免重複與衝突。
- 測試：npm ci、npm run build、npm test 779/779（新增 tests/qa-fixes-20261217.test.mjs 2 項）、check-site、git diff --check（原始碼）通過。
- 未驗收：瀏覽器實測（本環境無法下載 Playwright 瀏覽器）、正式站、真手機。

## 2026-12-17 手機版面整合（Dot，第八階段 B 組，獨立分支，未部署）

- 在精準搜尋基底整合 #183 與 0882717，另調整長語系價格篩選與短螢幕首頁購買入口。只改顯示，未動交易邏輯和資料。
- 168 組版面前後對照、694 項非 SQL 測試、限制和複測方法見 docs/mobile-integration-20261217.md。

## 2026-12-16 手機：詳情頁購買列價格、輸入框 16px（Claude；草稿，未合併、未部署）
- 2026-12-16 追加：430～600px 時 en、vi、es、pt 的「價格排序」選項會被截字（窄欄 150px）。改為 600px 以下排序選單一律獨佔一行；9 語 × 320／390／430／481／600 模擬檢查最長選項都不截字。

- 詳情頁（手機）：上方價格捲出畫面後，底部購買列才顯示價格（detail-price-bar.mjs，IntersectionObserver 只切換 class）；價格仍在畫面內時不重複顯示；沒有價格不顯示。
- iPhone Safari 輸入框 <16px 聚焦會放大：手機寬度下 input／select／textarea 一律 16px；被更具體規則蓋過的語言選單、排序、備註欄另外拉到 16px。viewport 未禁止縮放（測試檢查 8 個頁面）。
- 副作用處理：排序選單 16px 後 320px 會截字（en/es/pt/id）。≤400px 排序改成整列，401–600px 欄寬 150px；9 種語言實測不截字。代價：≤400px 時目錄多一列（約 46px），商品圖往下移。
- 測試：tests/mobile-price-inputs-20261216.test.mjs 3 項；npm test 780/780；check-site 通過。Playwright 模擬 13 頁 × 320/390/430（假資料、攔截所有 Supabase 請求）。未經實機驗證。

## 2026-12-16 #183 併入最新 main（Claude；草稿 PR，未合併、未部署）

- 一般合併 origin/main 4d71d1c（含 #182 與快照、分享頁每日同步），未 force push。衝突只有 admin.html、cloud-admin.html、index.html、shop.html 的版本戳記與 assets/cloud-admin.bundle.js：先取 main 版本，再 npm run build 重新產生，未手改產生檔。PROGRESS.md 雙方紀錄保留。
- 測試：npm ci、npm run build、npm test 779/779、node scripts/check-site.mjs 通過。正式站與真機未驗收。

## 2026-12-15 第六輪後續修正（Claude；#178 已於 05:24Z 合併，以下為合併後另開的草稿 PR，未合併、未部署）

- 以 d748c1e 為基礎驗收，未改動其程式。
- 補充：背景圖鑑、世界地圖的搜尋提示在 9 種語言 320px 仍被截斷，已縮短為「搜尋寶可夢、活動或地點…」並補測試。搜尋功能不變。
- 修改前後數據、九語言首頁主按鈕位置及「庫存 8」提案（未實作），見 docs/R6-MOBILE-20261215.md。
- 補充：商品目錄手機頁首的信箱在 320／390 被拆成「service@WuJacky.co／m」。第二列改為 LINE 依內容寬度（最多 108px），信箱用剩餘寬度；9 語言 × 3 寬度 × 4 頁實測信箱都是一行。
- 390 寬度下，非中文首頁主按鈕略超出第一屏 6–23px。派工只要求 320，未改，待決定。
- 測試：npm test 774/774、check-site 通過；Chromium 162 頁檢查及回歸檢查通過。

## 2026-12-16 搜尋網址 q 同步＋0 件「清除搜尋，查看全部商品」（Claude；草稿 PR，疊在 #186 上，未合併、未部署）

- 依 Dot 品管 12/15：搜尋框改字後網址 q 不變、清除後重新整理又帶回舊搜尋。新增 search-url.mjs：搜尋框 input 時以 replaceState 更新 q（打字合併 300ms 一次，不新增瀏覽紀錄）；清空（含倒退鍵清空、「清除」鈕、0 件區塊按鈕）立即移除 q；lang、product、錨點原樣保留；q 去頭尾空白並限 100 字。
- 0 件區塊在 #186 搜尋建議之後、LINE 之前加「清除搜尋，查看全部商品」，沿用既有「清除」鈕（一併清掉分類與篩選）。九語文字（七語未經母語審閱）。
- 測試：npm run build、npm test 795/795、check-site 通過；新增 tests/search-url-sync-20261216.test.mjs。本機 Playwright（擋掉 Supabase 請求、用 repo 內備份快照，不寫正式資料）390px：?q=Champions 35 件→輸入仙台集章 2 件且 q 更新→清除 355 件且 q 移除→重新整理維持 355 件；倒退鍵清空後立即重新整理不帶回舊 q；ja 0 件提示與按鈕為日文；首頁 ?q=皮卡丘 108 件。正式站與真機未驗收。

## 2026-12-16 #186 補齊七語提示句＋併入同步後的 #185（Claude；草稿 PR，未合併、未部署）

- 一般合併已同步 main 的 #185（85c9162），PROGRESS.md 衝突保留雙方紀錄。
- 「試試以下搜尋詞：」補日、韓、越、泰、印尼、西、葡七語（storefront-translations.mjs），原本這七語顯示英文。建議詞本身維持英文（對應英文品名，可直接搜到）。七語譯文未經母語者審閱。
- 測試：npm run build、npm test 787/787（新增九語提示句不重複、非英文測試）、check-site 通過。正式站與真機未驗收。

## 2026-12-16 #185 併入最新 main（Claude；草稿 PR，未合併、未部署）

- 一般合併 origin/main 4d71d1c，無衝突；npm run build 後打包檔與版本號無差異（未手改產生檔）。npm test 779/779、check-site 通過。正式站與真機未驗收。

## 2026-12-15 搜尋 0 件時顯示可點選建議（GPT 提案程式碼，Claude 整合測試；草稿 PR，未合併、未部署）

- 以 #185（e52b8c2）為基礎。新增 search-suggestions.mjs：搜尋 0 件時在「沒有符合的商品」下方、LINE 連結前顯示建議按鈕，點了替換搜尋框並重新搜尋。
- 「聯名背卡／聯名背景／collaboration background」→ 建議「樂高聯名、冠軍色背」（英文等其他語言顯示 LEGO、Champion Background）；其他 0 件搜尋 → 建議「背景、色違」。只建議在目前篩選下有結果的詞；不改同義詞，「聯名背卡」本身仍 0 件。
- 待 Jacky 決定：聯名入口要不要分「品牌聯名」與「動畫・遊戲聯動」、地平線（BG-0262）要不要加入建議。清單集中在 search-suggestions.mjs 的 RULES。
- 測試：npm run build、npm test 786/786、check-site 通過；新增 tests/search-suggestions-20261215.test.mjs 7 項。Playwright 本機實測 zh 320／390／1366、en 390、ja 320：建議出現、點選後 0→1 件、無橫向捲動、無 JS 錯誤；勾「只看有貨」後點「冠軍色背」得 26 件，篩選保留。
- 未做：其他七種語言的提示句「試試以下搜尋詞：」目前顯示英文；真機測試。

## 2026-12-15 搜尋「Champions」找得到冠軍色背（Claude；草稿 PR，未合併、未部署）

- 問題：32 件冠軍色背的英文名稱與別名都是單數「Champion Background」，搜「Champions」只命中 3 件「World Championships」商品（以 12/14 商品快照實測：修改前 3 件）。
- 修正：search-text.mjs 同義詞加「champions → championbackground、冠軍色背」。不改排序、不改商品資料。背景圖鑑 BG-0288「Pokémon Champions 慶祝活動」的 14 種寶可夢與冠軍色背相同，所以「Pokémon Champions」整段也對應到冠軍色背（「Championships」不受影響）。
- 結果（快照實測）：「Champions」「Pokémon Champions」皆 35 件；「冠軍背卡」「冠軍背景」32 件；「聯名背卡」是泛稱，刻意不放進同義詞（Jacky 12/15）（冠軍色背 32＋錦標賽 3）；「World Championships」仍只有 3 件；「聯名背卡」仍 0 件（商品本來就沒有這個系列，不處理）。
- 測試：npm run build、npm test 779/779、check-site 通過；新增 tests/search-champions-20261215.test.mjs 2 項。
- 同日另記（Jacky 授權，正式資料）：以 SQL 在 24 件多隻商品 description_public 最後加一行 📦 帳號說明（組合包 0153、0244～0246 為同一帳號；其餘 20 件套組為每隻 1 個帳號），原文逐件雜湊比對未變；WJ-0047 由 Jacky 自行於後台修改。修改前備份已寄至 Jacky 信箱，未寫入 repo。

## 2026-12-15 正式站不再公開內部檔案（Claude；草稿 PR，未合併、未部署）

- 發現：部署設定 path: . 把整個 repo 上傳 GitHub Pages，wujacky.com 可直接讀 PROGRESS.md、README.md、docs/、scripts/、tests/、supabase/（Edge Functions 與 SQL）、package.json（實測 200）。未發現金鑰（規則比對，非保證）。repo 本身公開，此修正為降低正式網域曝光。
- 修正：新增 scripts/stage-pages.mjs，只複製 git 追蹤檔到 _site/，排除 .github/、docs/、scripts/、supabase/、tests/、PROGRESS.md、README.md、package*.json、.gitignore；deploy job 改上傳 _site。data/ 保留（後台執行時會讀 data/crm-nicknames.txt 等）。
- 測試：npm ci、check-site、npm test 全過（新增 tests/stage-pages.test.mjs 4 項，含「公開頁面與程式不引用被排除檔案」，已用假引用確認會擋下）。本機架 _site 以 Playwright 開首頁（中英）、商品目錄、購買須知、圖鑑、地圖、會員、結帳、結帳確認、兩個後台、404、zh／ja、分享頁、背景頁、robots、sitemap、favicon、data 檔，同網域 0 個 404、0 個 JS 錯誤。
- 待驗收：合併後實際部署一次，確認 wujacky.com/PROGRESS.md 變 404、首頁與後台正常。GitHub Actions 上的部署步驟本身只能合併後才會跑。
## 2026-12-15 #178／#169 合併後正式站驗收（Claude；只讀檢查＋Jacky 手機確認）

- 合併：#178 於 05:24:05Z 合併進 main（merge commit 1577fed5）；#169（head 136e910）、#171、#176 的 head 皆為 main 祖先，已上線。#169 由 GitHub 自動標為已合併；#171、#176 為 draft 未自動關閉，經 Jacky 同意已留言並關閉。#175、#180 仍為獨立草稿未動。
- 部署：main@1577fed5 的 Check and deploy site（check 05:25:01Z、deploy 05:25:22Z）與 Store checks 皆成功；github-pages 部署網址 https://wujacky.com/。正式站 index.html 與 main@1577fed5 逐位元組相同。
- 正式站 Playwright 只讀檢查（Chromium，未登入、未下單）：最新上架中英文各 8 張卡、名稱依語言、圖片全部載入；主視覺 1366×900 為 360px、1920×1080 為 420px；320px 印尼文主視覺按鈕在畫面內；320／390／1366 無水平溢出；favicon.ico、robots.txt、sitemap.xml 皆 200。
- Jacky 12/15 用手機開正式站確認首頁最新上架正常、可點進商品。
- 未確認：雲端檢查環境對 Supabase 的 storefront_snapshot_version、storefront_catalog、track_store_event 收到 401，推測為檢查環境代理改寫驗證所致（商品仍由備份快照顯示）；Jacky 手機正常，但未直接看 Network 回應。最新上架卡片部分用 assets/products/opt/<uuid>.webp（800px、41–83 KB），非 -thumb.webp，與 #169 說明「只用縮圖」不完全一致，是否刻意未確認。
- 未做：真機結帳流程、商品詳情以外頁面的正式站檢查、本機 npm test（CI 已通過）。未改程式碼、Supabase 或正式資料。

## 2026-12-15 #178 第六輪手機排版與交易摘要

- 語言選單旁移除重複提示，縮短搜尋提示，調整客服入口與篩選列。短螢幕優先顯示首頁購買按鈕，商品詳情先顯示價格。購買須知第 02 節新增交付與交換捷徑。
- 結帳摘要中英文依現行第 3 條說明品名與商品說明。未套用 #175 新條款，未更動正式資料及庫存單位。
- npm ci、build、773 項測試、check-site、本次差異空白檢查通過。320/390/1366 本機快照與模擬設定測五種狀態，24→48、皮卡丘 108 件、價格先於大圖。真機交易待驗收。整支 PR 仍有既有產生檔 cloud-admin.bundle.js 第 16 行尾空白。

## 2026-12-15 #178 併入最新 main（含 #179）＋iPhone 模擬驗收（第五輪，未合併、未部署）

- 一般合併 origin/main 07aae95（含 #179、最新快照）；PROGRESS.md 雙方紀錄保留；data/ 與 main 相同，未覆蓋最新快照。
- iPhone 模擬（Playwright，正式商品快照＋模擬結帳設定，未連正式訂單）：390（iPhone 13，含錄影）、320 中文版，首頁、目錄、載入更多（24→48）、搜尋、篩選、商品詳情、購買須知、圖鑑、地圖、404，皆無水平溢出、無 JS 錯誤。
- 修正：商品詳情「購買須知 ↗」在 320px 不再把箭頭單獨斷到下一行（white-space:nowrap）。
- 修正：404 的客服信箱在窄螢幕被 break-all 從字中間斷開（s／ervice@…），改為 overflow-wrap:anywhere＋inline-block；補測試。npm test 772/772。

## 2026-12-14 統一整合草稿 PR 最後修正（第三輪，claude/integration-all-20261214，未合併、未部署）

- 範圍：#166 #167 #168 #169 #170 #171 #172 #173 #174 #176 #177 已逐一確認在整合分支內（各 PR head 皆為祖先）；#175 文件維持獨立。已併入最新 main 9289802（快照）。
- 商品目錄四種狀態分開說：①正常顯示「支援 24 小時自助結帳」；②店主關閉（設定 enabled=false）顯示「目前暫停自助下單…」；③即時資料失敗改用備份，橫幅改為「目前無法取得最新商品資料，暫時顯示備份內容（時間）。如需購買，請透過 LINE 聯絡。」，不再說「暫停」；④即時與備份都失敗顯示「商品資料暫時無法載入」＋重新載入。另：商品正常但結帳設定讀不到，顯示「結帳功能暫時無法確認…」。備份／暫停時不會同時出現「支援自助結帳」。九種語言都有自己的句子（原本 ja/th 退回英文）。購物車不清空。
- 交付說明（Jacky 12/14 定案）：取消「可單隻交換」標籤方案，移除用商品說明搜尋「單隻交換」的判斷與翻譯；所有商品詳情一律「📦 Mini PTC｜透過 LINE 交付｜購買須知 ↗」。交換依交易條款第 15、16 條（購買須知第 03 節直接列出第 12、15、16 條，不在折疊區）。未改條款與商品資料。
- 404：補「購買須知」入口；連結維持根目錄絕對路徑（/、/shop.html、/guide.html），深層錯誤網址也正確。LINE 只寫 @WuJacky（無 JS 頁面，不寫死 LINE 連結）。
- 分享頁 p/*.html：生成程式 scripts/build-product-shares.mjs 改用中性說明「查看商品詳情與購買方式」，移除舊的「加入購物車後透過 LINE 確認供貨」；分享頁是建置時產生的靜態檔，不寫有貨／詢價／售罄（會過時），狀態由商品頁即時顯示。索引政策（noindex,follow）未改。shop.html 的 meta／og／twitter 說明同步改為自助結帳用詞。
- 測試：npm ci、npm run build、npm test 769/769、git diff --check、check-site 通過。Chromium 模擬 5 種狀態 × 320/390/1366 × zh/en/ja/th 共 30 組：無矛盾訊息、無水平溢出、無 JS 錯誤、購物車保留；交付說明 9 種語言確認。正式站與真機未驗收。

## 2026-12-14 備援商品目錄關閉自助結帳（#166 追加，未部署）

- 目錄已載入、資料已驗證且結帳開啟時，才顯示綠框及自助購買入口。備份資料可瀏覽及用 LINE 詢問，設定快取或較晚回來的 enabled 不會重開購買。
- 商品與原購物車讀取前禁止回寫空清單。使用 Chromium 390px 模擬快取開啟／無快取與版本相符／備份共四種情況，檢查橫幅、商品卡、詳情、結帳入口及原購物車。npm test 734/734、build、check-site 通過。
- 此修正只處理前台顯示與購物車載入順序，正式環境 429 來源及真機仍待確認。

## 2026-12-14 商品目錄備援、品名與庫存提示（草稿，未部署）

- 瀏覽目錄時若即時查詢失敗，沿用本次已讀取的有效快照並顯示備援時間。遇到 429 時依 Retry-After 等待，若超過 3 秒則保留手動重試，缺值預設等 1 秒。未查明正式站限流來源。結帳仍要求版本吻合或即時資料。
- 品名可用滑鼠、觸控或鍵盤開啟詳情。卡片與詳情依既有庫存提示顯示低庫存，未更動商品資料、可購買條件或付款流程。
- npm run build、node scripts/check-site.mjs、npm test（730/730）通過。合併其他分支時保留雙方原始碼並重新打包。正式站與實機待驗收。
## 2026-12-14 分批瀏覽、價格與庫存篩選、詢價（獨立草稿）

- 保留全目錄搜尋、手動排列及售罄例外。先建立 24 張卡，逐批增加 24 張。手機分類預設收合。圖片先設定延遲載入再填網址。
- 新增九語只看有貨與 NT$ 價格上下限。有貨包括低庫存及有庫存但未定價品項，指定價格範圍時排除未定價商品。
- 卡片、詳情、追蹤清單區分一般、詢價、補貨與未開賣。詢價與補貨連到既有官方 LINE，買家仍須自行傳訊。未更動付款、註冊及正式資料。
- 修正手機詳情關閉換行及重複價格。npm run build、node scripts/check-site.mjs、npm test 733/733 通過。正式環境與手機實機待驗收。
- 此分支從 #165 合併後的 main 獨立建立。與 #166、#167 整合時保留雙方來源及進度，重建共用打包檔與版本號。
## 2026-12-14 頁首統一＋320px 語言選單（Claude；草稿 PR，疊在 #169 136e910 上）
- 依 Jacky 12/14：以 #169 頁首為基礎。背景圖鑑、世界地圖頁首加入官方 LINE、客服信箱，語言選單同首頁版型；不加會員登入（既有測試記載 Jacky 12/07「查資料頁不放會員」）。移除原本藏起來、指向首頁的錯誤「商品目錄」連結。結帳、會員頁維持簡潔版未動。
- 320px 語言選單：商品目錄手機頁首（≤600px）語言選單獨立一列，追蹤、購物車、LINE 在下一列；背景／地圖 ≤360px 語言選單獨立一列。實測 320/375/390 × 9 語言 × 首頁／目錄／背景／地圖，選單文字全部完整、無超出畫面。
- 按鈕：#169 版本 320–390 × 9 語言，加入購物車、詳情按鈕無截斷；卡片「查看商品詳情 ›」高 24px 低於 44px（圖片、品名也可開詳情，未改）。補貨鈕屬 #168，在整合分支檢查。
- 測試：npm run build、npm test 737 全過（新增 tests/header-unify-20261214.test.mjs）、git diff --check、check-site 通過；背景／地圖頁無 JS 錯誤，LINE 連結正常。

## 2026-12-14 首頁最新上架、商品縮圖、主視覺與導覽（草稿 PR #169，未合併、未部署、未改 Supabase）
- Jacky：這份不要跟 #166、#168 做同一件事。已拿掉：詳情「1 個 Mini PTC 帳號／1–2 天」、商品目錄每批 24 件與「載入更多」、私訊詢價改 LINE 詢價、手機詳情關閉按鈕與重複價格、庫存「個帳號」文案。那些分別由 #168、#166 處理。
- 留下：首頁主視覺下方最多 8 張有貨、最新上架的商品卡（圖、名稱、價格；名稱跟商品目錄同一套，最多兩行）。電腦版主視覺高度上限 40svh／420px。商品卡只用縮圖（-thumb.webp 或 opt/*-thumb.webp），點開詳情才載原圖。超夢特殊背景原圖縮成 1600px 寬並有縮圖。favicon.ico、robots.txt。手機導覽列換行，320px 主視覺按鈕不再被切掉。
- 測試：本機 npm test、npm run build、scripts/check-site.mjs。沒有開正式站、沒有改資料庫、沒有用實機。
## 2026-12-14 公開購買須知 guide.html（Claude；草稿 PR 疊在 #167 上，不動 Supabase、不改條款）
- 依 Jacky 12/14 派工第三階段。未登入可看，中英兩語（其他語言先顯示英文）；頁首有首頁、商品目錄、購買須知、會員登入、官方 LINE。
- 12 段：購買流程、Mini PTC、交付、付款方式、付款／回報期限、保證範圍、FAQ、售後退款、官方政策風險、完整條款、關於、聯絡。各段只寫一句已確認的導讀，條文一律即時引用自助結帳設定 terms_zh／terms_en（與結帳頁同一份；第 12 條同樣補客服信箱）。不另存條款副本。
- 條款對照（2026-12-12 版 16 條）：Mini PTC 1、6；交付 12、15、16；付款 9；期限 8、10；保證 3、4、5；售後 11、13、14；風險 2；流程附 7。條款重新編號時，要一起改 guide.html 的 data-clauses（tests/guide-page.test.mjs 會核對）。
- 付款方式只列名稱（依設定 payment_methods），不顯示收款帳號或 LINE Pay ID；加防詐提醒「只依私人訂單頁的收款資訊付款」。
- FAQ 只放條款答得出來的題目；「套組拆售、補貨」答「依商品而定，請先 LINE 詢問」，不對外承諾。關於 Wu Jacky 不寫年資、交付數。
- 入口：首頁步驟下方「📖 購買須知 ›」、商品目錄綠框與列表上方、商品詳情「購買須知 ↗」→ guide.html#mini-ptc，都帶語言。#167 的購買須知視窗改成連結（拿掉視窗程式與三個用不到的翻譯）。
- 打包：新增 assets/guide.bundle.js（package.json build、stamp-asset-versions、check-site 打包檔清單）。sitemap.xml 沒動（GPT 負責搜尋優化，請評估是否加入 guide.html）。
- 測試：npm run build、npm test 738 全過（新增 tests/guide-page.test.mjs 6 項）、check-site 通過。git diff --check：原始碼乾淨；重新打包的 assets/cloud-admin.bundle.js 有一行來自 supabase-js 字串的行尾空白，屬產生檔、未手改。Playwright 320／375／390／768／1366／1440px × 中英：無水平捲動、完整條款 16 條、第 12 條有信箱、付款方式 13 項；JS 關閉有 LINE 與信箱連結。
- 待 Jacky：關於 Wu Jacky 是否要補真實年資、交付數；日文、泰文版本。

## 2026-12-14 PR #167 併入最新 main（含 #165 客服信箱）＋購買須知第 12 條補信箱（Claude；PR 待合併）
- 以 merge（非 force push）把 main 0605b14 併入 claude/buyer-flow-copy-20261214。衝突只在打包版本號與同一行 HTML：先取 main 版本，再重新套用 01～03 文字，重新 build。
- #165 的客服信箱完整保留（首頁、商品目錄各 4 處，背景圖鑑、世界地圖各 2 處，與 main 相同）。
- 購買須知視窗改用 #165 的 clauseNeedsShopEmail：第 12 條結尾補「聯絡信箱：service@WuJacky.com」（mailto 小寫），與結帳頁一致。
- Supabase 請求：購買須知沿用 checkout-entry 已拿到的自助結帳設定；只有設定沒拿到時，按下購買須知才補問一次，失敗不重試。
- 測試：npm ci、npm run build、npm test 734 全過、git diff --check、check-site 通過。Playwright（正式網址載入本分支檔案）320／375／390／768／1366／1440px × 中英泰：首頁、商品目錄無水平捲動；購買須知 16 條，第 12 條有信箱連結。
- 補記：#165（客服信箱，12/14 16:40 合併部署）原本沒有寫 PROGRESS 紀錄，內容見 PR #165。

## 2026-12-14 買家視角：首頁／商品目錄下單說明＋商品詳情交付說明（Claude；PR 待合併，不動資料庫）
- 依 Jacky 12/14 Claude×GPT 分工 01～03。
- 01 首頁：① 選購商品 ② 登入結帳 ③ 付款回報；「24 小時自助結帳，付款後由專人核對交付」。9 種語言都有翻譯。
- 02 商品目錄：綠框改成「✅ 支援 24 小時自助結帳／登入會員後即可結帳，付款後請回報付款資訊。」；列表上方改成「挑選商品，加入購物車或立即購買。」
- 用詞：分工單寫「自助下單」，但既有測試（checkout-entry「customer wording says 自助結帳」）規定客人看到的字一律用「自助結帳」，所以改用「自助結帳」。待 Jacky 決定。
- 03 商品詳情：庫存下方、數量上方加一行「📦 Mini PTC｜透過 LINE 交付｜購買須知 ↗」，不寫交付時間。說明有「單隻交換」的 4 件顯示「Mini PTC 或單隻交換」。「購買須知」開視窗，內容就是結帳設定的 terms_zh／terms_en（與結帳頁同一份），沿用 checkout-entry 已拿到的設定，不多打 Supabase；拿不到時再試一次，失敗就提示用 LINE 詢問。
- 04～06 核對結果與文案草稿、07～10 規劃：docs/buyer-review-20261214.md（色違保證和名稱矛盾、結帳摘要「1 小時逾時取消」過時、4 件商品寫 24 小時處理，都待 Jacky）。
- 測試：npm test 730 全過（新增 3 項）；npm run build、scripts/check-site.mjs 通過。Playwright 以正式網址載入本分支檔案截圖看過：375px 首頁（中文、泰文三步驟換行正常）、商品目錄綠框、商品詳情交付說明（中文、英文、單隻交換款）、購買須知視窗（16 條）、1366px 首頁；真機尚未看。
- 待驗收：手機開首頁看三步驟換行；商品目錄綠框；點商品看交付說明，按「購買須知」看到條款；切英文、泰文看文字長度。
## 2026-12-14 客服信箱：會員頁、結帳頁（Claude；草稿 PR 待合併，不動 Supabase）
- 依 Jacky 12/14 派工第二階段 A 方案。顯示 service@WuJacky.com，連結 mailto:service@wujacky.com；官方 LINE 仍排第一，信箱作為一般客服與售後的備用管道。
- 會員頁：「忘記密碼」「修改 Email」兩處改成「…聯絡官方 LINE @WuJacky，或寫信至 service@WuJacky.com」。
- 結帳頁、checkout-review：「聯絡資料填錯」「查詢碼遺失」兩處同上；頁尾加「一般客服與售後：service@WuJacky.com」（會員頁頁尾也加）。
- 刻意不放：訂單與付款資訊區（付款、回報、催單仍走 LINE）。測試檢查這一區沒有 mailto。
- 身分確認：頁面只寫「可以寫信」，不承諾憑寄件地址就改密碼或改 Email。實際處理時不能只看寄件地址確認身分（Jacky 規則）。
- 購買須知／FAQ 的聯絡區放在第三階段 guide.html。
- 測試：npm run build、npm test 733 全過（新增 tests/service-email-account-checkout.test.mjs）、git diff --check、check-site 通過。Playwright 320／375／390／768／1366／1440px：account、checkout、checkout-review 無水平捲動，信箱連結都在畫面內。
- 另發現（未修，第四階段處理）：結帳頁語言選單顯示 English 時，靜態文字仍是中文。
## 2026-12-14 付款期限說明一致（Claude；草稿 PR 待合併，不動後端與條款）
- 依 Jacky 12/14 派工第五階段。後端付款期限、庫存保留、取消邏輯都沒改，只改前端文字與顯示。
- 結帳頁、checkout-review 的條款重點第 3 點：「付款前須知：轉帳、無卡存款、LINE Pay 請於下單後 1 小時內付清（以實際入帳時間為準），並於下單後 2 小時內回報付款；2 小時仍未回報會自動取消，已回報的訂單保留到核對完成（8591、海外付款依本店聯繫時間）。」中英文同步。原本寫「1 小時內付款，逾時自動取消」，與 12/11 規則不符。
- 訂單頁付款期間：倒數框下方新增藍框「📝 付款後請於 MM/DD HH:MM 前在下方回報付款；逾時未回報會自動取消。」（report_until 晚於付款期限才顯示，8591、海外不顯示）；狀態文字改成「待付款（HH:MM 前付款・HH:MM 前回報）」。付款期限過後的橘框照舊。
- checkout-preview 的模擬訂單補 report_until（下單後 2 小時），讓預覽也看得到。
- 沒改：條款重點第 2 點「名稱有色違才保證」（待 Jacky 決定色違保證條款）；正式條款內容（Supabase）。
- 測試：npm run build、npm test 732 全過（新增 tests/payment-deadline-wording.test.mjs；password-eye 測試的舊摘要字串改新版）、git diff --check、check-site 通過。checkout-review 模擬下單（轉帳）320／390／1366px × 中英：倒數與回報截止都顯示、無水平捲動。
## 2026-12-14 結帳／會員頁體驗（派工階段四；草稿 PR，未合併）
- 未登入可看：購物車、付款方式（含 8591 手續費試算）、交易條款；聯絡欄、勾選同意、驗證、送出按鈕在訪客模式隱藏並停用，改顯示「登入會員後才能填寫聯絡資料並下單。登入／註冊 →」（account.html?next=checkout）。仍不開放訪客結帳，未改登入、驗證、付款期限、庫存保留邏輯。
- 結帳頁初始：載入完成前顯示「正在載入購物車…」，語言先套用避免中英混雜；載入失敗改說「結帳資料暫時載入失敗，請重新整理…」，不再誤報「暫停」。
- LINE Pay 付款資訊加防詐騙提醒（只加本頁顯示的 LINE ID，有人私訊其他帳號或改付款方式都不要付）。
- 會員頁：登入狀態載入中顯示「正在載入會員資料／訂單…」不再空白；頁首加「← 回商品目錄」；account.html?tab=signup 開頁直接顯示註冊；登入、註冊後 next=checkout 會回結帳頁（原本就有 after()，確認註冊也會呼叫）。
- 8591 會員編號：原本就只有選 8591 才出現並必填，提示「只填 No. 後面的數字」，未改。
- 測試：npm run build、npm test 734 全過（新增 tests/checkout-account-ux.test.mjs；checkout-pay-simplify 正規式含防詐騙行）、git diff --check、scripts/check-site.mjs 通過。Playwright 320/375/390/768/1366/1440 × 中英，未登入結帳頁無水平溢出、條款 16 條、送出鈕隱藏；?tab=signup 於 320/1366 直接顯示註冊。
- 待驗收：手機未登入開結帳頁 → 按登入／註冊 → 註冊完回到結帳頁並保留購物車；登入後聯絡欄正常可填、下單正常。
- 未做（需另提案）：與主站視覺統一（改動大，先不動）。
## 2026-12-14 自訂 404 頁＋無 JavaScript 聯絡方式（派工階段七；草稿 PR，未合併）
- 查證：原本沒有 404.html（GitHub Pages 顯示英文預設頁，沒有回網站入口）；關閉 JavaScript 時 LINE 按鈕沒有網址（tests/contact.test.mjs 規定 LINE 網址只由 contact.mjs 集中設定，HTML 不寫死）。
- 新增 404.html：中英說明、回首頁、商品目錄、客服信箱（連結用根目錄絕對路徑，任何深度都能用；noindex）。購買須知頁（PR #171）合併後再補連結。
- index／shop／backgrounds／map 的 noscript 提示加上客服信箱與「LINE 搜尋 @WuJacky」，不寫死 LINE 網址。
- 未做：favicon、robots.txt、Sign in 截斷（Cursor PR #169 已處理，避免重複）。320px 語言選單只顯示旗子＋一字，疑似同 #169 範圍（未確認）。
- 測試：npm run build、npm test 732 全過（新增 tests/site-basics-404.test.mjs）、git diff --check、scripts/check-site.mjs；Playwright 六種寬度關 JS：404 與 shop 無溢出、信箱連結出現。
- 待驗收：合併部署後開 https://wujacky.com/不存在 看到新 404 頁。
## 2026-12-14 背景圖鑑桌機「更多篩選」重複（Claude；草稿 PR）
- 重現：backgrounds.html、map.html 桌機側欄標題「更多篩選」，下方展開按鈕也叫「更多篩選」，畫面出現兩次（手機標題本來隱藏，只有展開按鈕）。
- 修正：側欄標題改「篩選條件／Filters」，補 7 種語言翻譯；展開按鈕不變。
- 測試：npm run build、npm test 731 全過（新增 tests/atlas-filter-heading.test.mjs）、git diff --check、check-site；Playwright 390／1366 中文、日文各只出現一次。
## 2026-12-14 每日用量報表加 Logs 查詢開關（獨立草稿，claude/usage-log-query-toggle，未合併、未部署）

- 新變數 ENABLE_USAGE_LOG_QUERY：未設定或 true 照舊查詢；false 完全不呼叫 Logs API，Discord 照送，寫「圖片流量暫停估算」，不顯示 0 或正常；無法辨識的值視同關閉。圖片巡查、輕量版同步、Discord、其他健康檢查／備份／訂單排程不受影響。
- 讀不到用量時第一行由「✅ 用量正常」改為「❔ 用量未確認」。
- 未改 GitHub Variables、pg_cron、workflow 啟用狀態及 Supabase 設定；測試只用模擬 fetch，沒有實際呼叫 Logs API。設定與恢復步驟見 docs/review/USAGE-REPORT.md。

## 2026-12-12 新版 16 條條款上線＋英文條款上限 8000（Jacky 同意：合併並套用 terms_en_limit_20261212，條款版本 2026-12-12）
- 中文：Jacky 定稿的 16 條（第 1 條拿掉 Trainer Central；第 7 條未付款 1 筆不分付款方式；第 8 條下單後 2 小時內回報；第 13 條官方大規模停權或政策變動不保證換貨退款）。英文為新翻譯（約 6,300 字元），送 Jacky 給人審。
- 英文超過原本 4000 上限 → admin_checkout 設定驗證英文改 8000（中文仍 4000）；後台英文條款欄位 maxLength 8000。修補檔 supabase/review/terms-en-limit.sql（canonical self-checkout.sql 同步）。
- 測試：npm test 726 全過（新增 tests/terms-en-limit.test.mjs：修補檔＝canonical、可重跑、英文 8000 可存／8001 拒、中文 4001 拒；舊測試改成新上限）；npm run build、scripts/check-site.mjs 通過。
- 影響：版本改 2026-12-12，客人下次下單要重新勾選同意；已開著結帳頁的人送出會被要求重新閱讀條款。
- 待驗收：手機開結帳頁中英切換看條款；後台結帳設定按一次儲存確認能存。

## 2026-12-12 野外紋樣襯衫皮卡丘現況（Jacky 確認）
- PR #151 已於 12/10 合併（售罄留原位含「野外紋樣襯衫」）。12/10 那則的價格／庫存已過時，以下為 12/12 正式站現況，Jacky 確認是自己改的：
- WJ-0382 皮卡丘（野外紋樣襯衫）-印尼之旅2026：NT$50、庫存 10。WJ-0383 同款（大師球）：NT$80、庫存 6（有貨）。排序 1、2；說明欄空白（同 WJ-0040）。

## 2026-12-12 後台版面精簡（PR 待合併）
- Jacky：後台眼花撩亂，「你覺得要改就改」。手機寬度逐頁截圖後改 5 項（功能、按鈕 id 都沒刪）：
  1. 「匯入與備份」原本每一頁都出現 → 只在商品管理最下面，收進「更多：匯入、匯出、備份」；「匯出商品」改名「匯出商品（JSON）」移進去。
  2. 頁籤 3×3 大按鈕 → 一排可左右滑，順序今日總覽、訂單、商品、客人、報表、採購、背板圖鑑、網站統計、費率；目前所在頁藍底。
  3. 商品管理 5 顆按鈕擠成直排字 → 只留「＋新增商品」「預覽賣場」，商品排序／分類管理／重新載入收進「更多」。
  4. 各頁灰色長說明（商品、背板、採購、訂單、報表、費用、費率、自動備份）→ 收成「ⓘ 說明」點開才看。
  5. 拿掉最上面「此處管理正式賣場…」。
- 測試：npm test 721 過（1 個是 main 既有的 overseas-orders 歷史比對失敗，見 12/12 上一則）；check-site；admin.html＝cloud-admin.html；Playwright 390px 改前／改後截圖。
- 待驗收：手機登入後台，頁籤滑動、更多／說明點得開，商品排序、分類、批次匯入、備份照常。
## 2026-12-12 結帳頁改用最新快照（Supabase 流量；PR 待合併）
- 原本 checkout.mjs 每次開結帳頁都向 Supabase 抓完整目錄（約 315 KB、4 個請求）。改成 loadCurrentCatalog()：快照指紋＝Supabase 現在的指紋才用快照（資料與即時相同），否則抓即時。不使用過期備份（結帳要顯示正確庫存與價格；送出時伺服器本來就會再檢查）。
- 搭配 PR #158（訂單變動也觸發快照更新），結帳頁多數時候只需一個約 100 bytes 的指紋請求。
- 測試：npm test 723 全過（tests/catalog-snapshot-fallback.test.mjs：快照最新不下載、快照落後抓即時、Supabase 掛＋快照落後就報錯不給舊庫存；舊測試「結帳永遠即時」改為「只用與即時相同的快照、不用備份」）；npm run build、scripts/check-site.mjs 通過。沒有用瀏覽器實際開結帳頁驗證。
- 待驗收：合併後手機開結帳頁，商品與庫存正常顯示；Supabase logs 中結帳頁不再出現 storefront_catalog。

## 2026-12-12 今日總覽開訂單不再跳到訂單頁（PR 待合併）
- Jacky：今日總覽用到一半會跳到訂單頁。原因：開訂單（operations-ui openOrder）一律切到「訂單管理」，確認收款／完成交付等按鈕做完也會重開訂單，背景就換成訂單頁。
- 改法：在今日總覽、客人名單開訂單時只開訂單視窗、留在原頁；關掉訂單視窗後今日總覽自動重新整理。其他頁照舊。
- 測試：npm test 719 過、1 個失敗是 main 既有（overseas-orders 的「修補檔套在上一版」測試，#155 改了 canonical 後本機完整 git 歷史會失敗；CI 淺複製會跳過）。check-site 通過。
- 待驗收：手機在今日總覽開訂單、確認收款或完成交付，關掉視窗後仍在今日總覽且數字更新。

## 2026-12-12 訂單保留庫存也觸發商品快照更新（Supabase 流量；PR 待合併，正式庫待 Jacky 同意後套用 catalog-snapshot-orders.sql）
- 起因：Jacky 問 12/10 Supabase 流量為何暴增。查 logs（只保留到 12/10 16:47 台灣時間起）：一天內 storefront_catalog（完整目錄，355 件約 315 KB 未壓縮、每次 4 個請求）被抓 920 次。12/10 21:01–22:05 有一筆待付款訂單保留庫存，同時段 Threads／LINE 進站約 230 次完整目錄；保留結束後回到 0。12/11 13:31–14:35 另一筆訂單同樣情形。
- 原因：公開庫存＝在庫－保留量，下單就改變目錄指紋，快照對不上 → 每位訪客改向 Supabase 抓完整目錄。但 private.catalog_last_change() 不看訂單，pg_cron 不會叫 GitHub 重做快照；GitHub 30 分鐘排程常漏跑。付款寬限（PR #155）讓保留時間變長，問題會更明顯。
- 修正：catalog_last_change() 加入 public.orders（created_at／updated_at）與 checkout_order:* 設定的 updated_at。下單、回報付款、核對、取消後約 3–10 分鐘快照會更新。快照沒變時 workflow 不 commit、不部署。
- 測試：npm test 722 全過（tests/catalog-snapshot-dispatch.test.mjs 新增：訂單新增／回報／取消會觸發、self_checkout 設定不會；修補檔＝canonical）；npm run build、scripts/check-site.mjs 通過。正式庫 do 區塊＋丟例外試跑成功（已回滾）。
- 沒做：結帳頁 checkout.mjs 每次仍直接抓完整目錄（不看快照），這次不是主因，另議。
- 待驗收：套用後下一筆訂單，看 catalog-snapshot workflow 在幾分鐘內被觸發，且 Supabase logs 的 storefront_catalog 不再成串出現。

## 2026-12-11 付款回報寬限 2 小時＋已回報保留到核對完＋逾時未付款限制（Jacky 同意直接合併；正式庫已套用 payment_grace_20261211）
- 決策（Jacky 12/11，ChatGPT／Grok 評估後）：轉帳、無卡存款、LINE Pay 仍是下單後 1 小時內付清（以實際入帳為準）。期限後再給 60 分鐘可回報、庫存保留；下單後 2 小時沒回報才自動取消、釋出。已回報的訂單保留到 Jacky 核對（收款或取消），不再 24 小時後釋出。超過 2 小時才回報、確認是期限內付款的：款項有效，有貨照出，沒貨退款或換貨（人工，經 LINE）。
- 依據：正式站 23 筆台灣付款訂單，有回報的 15 筆全在 10 分鐘內回報（最慢 9.4 分）；6 筆沒回報被取消。3 小時 Jacky 嫌長，定 2 小時。
- 資料庫（supabase/review/payment-grace.sql；canonical self-checkout.sql 同步）：新增 private.checkout_report_until(meta)＝hold_until＋report_grace_minutes（下單時記在訂單上；8591／海外 0；舊訂單沒有欄位＝0 照舊）。checkout_held、checkout_expire_due、self_checkout（回報期限、未付款計數）、checkout_snapshot（新增 pay_closed、report_until；已回報不算 expired）、admin_checkout（設定驗證）。設定 report_grace_minutes=60、max_unpaid_per_buyer 2→1（只在第一次補上）。30 天內同會員／Email 2 筆逾時未付款被自動取消 → 不能再自助下單（PT429，訊息改成含「請透過官方 LINE 聯繫」）。
- 前台：付款期限過、還能回報時，付款資訊改成橘框「付款期限已過，請勿再付款。若已在期限內付清，請於 HH:MM 前在下方回報…」，不再顯示帳號；回報表單照常。狀態「付款期限已過・已付清請於 HH:MM 前回報」。
- 後台設定：「付款期限分鐘」「期限後仍可回報分鐘（0–1440）」；「回報後預計核對小時」改說明為只顯示給客人。
- 測試：npm test 720 全過（新增 tests/payment-grace.test.mjs 10 項：修補檔＝canonical、可重跑、設定不覆蓋；61 分鐘不能付但能回報、最後一件不被別人買走、不自動取消；已回報 3 天仍保留；2 小時沒回報取消；逾時 2 次擋下單；8591 不受影響；舊訂單照舊）。舊測試改成「過期＝過了寬限」、每人 1 筆。正式庫 begin＋丟例外試跑成功並確認回滾；套用前只有 1 筆已回報待核對單（WJ-1211-4Z49），不受影響。沒有用瀏覽器實際看客人頁面的「期限已過」畫面。
- 沒做：已自動取消的訂單仍無法在網站回報（超過 2 小時改走 LINE）；條款文字還沒換（等 Jacky 給人審完）。
- 待驗收：用測試帳號下單 → 過 60 分鐘看到橘框、能回報；過 2 小時沒回報會取消。

## 2026-12-11 客人自己改資料要提醒（PR 待合併；正式資料庫待 Jacky 同意後套用 member-profile-changes.sql）
- Jacky：備註不要讓客人看到（本來就看不到：private schema，authenticated 無權限）；客人自己改名後台要顯示，不然會以為還是原名；LINE ID、FB 修改也要提醒。選「標籤到按知道了」，改名太多再想別的辦法。
- 客人在會員中心改 LINE 名稱／LINE ID／FB → 記到 private.member_profile_changes（trigger，只記客人本人改的、內容真的有變的；客人讀不到）。
- 名單卡片：改名標橘色「改名」＋灰字「原：舊名」（有備註名時「新名（原：舊名）」）；只改 LINE ID／FB 標「改資料」。會員頁橘框列出「12/11 11:00 LINE 名稱：🐱🐱 → 小明」＋「知道了」按鈕；按了標籤消失（member_admin_notes.changes_seen_at），之後客人再改會再出現。會員頁最下「修改紀錄」永久列出客人改的＋你改的。
- 資料庫：admin_members 'list' 多回 unseen_changes，新增 'history'、'seen'。正式庫 begin＋丟例外試跑（含模擬客人改 FB → 名單看到 1 筆 → 知道了 → 0 筆），已確認回滾（表、trigger、函式、客人資料都沒變）。
- 測試：npm test 710 全過（新增 tests/member-profile-changes.test.mjs；修補檔版本測試共用 tests/member-sql-versions.mjs）；build、check-site 通過；Playwright 假資料 375px 截圖看過名單與會員頁。
- 待驗收：套用＋合併後，用測試會員帳號在會員中心改名，後台名單出現「改名」，按「知道了」消失。

## 2026-12-11 客人名單：後台可編輯會員資料＋備註名（Jacky 同意：正式庫已套用 migration member_admin_edit_20261211，PR 已合併）
- Jacky：有些客人名字是表情符號、又沒加 LINE，怕認錯人；要能在後台編輯客人資料。選「兩個都要」：後台備註名／備註＋直接改客人資料。
- 會員頁新增「編輯資料」：備註名（50 字）、備註（500 字）只有後台看得到（存 private.member_admin_notes，客人讀不到）；LINE 名稱、LINE ID、FB 會改到客人自己的會員資料（客人之後也能自己再改）。Email 是登入帳號，不在這裡改。舊訂單上的名字不變。
- 名單卡片：有備註名時大字顯示備註名，旁邊灰字是客人原本名字；會員頁標題下「客人填的名字：…」。搜尋也找得到備註名、備註、FB 名稱。
- 資料庫：supabase/review/member-admin-edit.sql（canonical self-checkout.sql 同步）。admin_members 加 'update'，只改有送的欄位，前後資料寫 audit_logs（member_admin_edit）。正式庫先 begin＋丟例外試跑、確認回滾，Jacky 同意後正式套用；讀回：管理員名單 18 筆都有 admin_nickname 欄位，authenticated 讀不到備註表。
- 客人自己改（Jacky 12/11 要求確認）：會員中心 profileForm 本來就能改 LINE 名稱／LINE ID／FB；正式庫 authenticated 只能 UPDATE 這三欄、只能改自己（customer_accounts_own_update）。客人改不會動到後台備註名（測試涵蓋）。
- 測試：npm test 707 全過（新增 tests/member-admin-edit.test.mjs：修補檔與 canonical 相同、可重跑、只有管理員能改、客人讀不到備註、只改有給的欄位、留紀錄、搜尋）；npm run build、check-site 通過。沒有用瀏覽器實際操作後台（需登入）。
- 待驗收：合併＋套用 SQL 後，Jacky 手機開客人名單 → 點會員 → 編輯資料 → 存檔，看卡片顯示備註名＋原名。
- 之後可做（未做）：訂單詳情也顯示會員備註名。

## 2026-12-11 進站延遲：「立即購買」晚跳出、首頁件數晚出現（PR 待合併；不動資料庫）
- Jacky：進網站先顯示原本畫面，過一下才跳出「立即購買」；首頁「350+ 件商品 · 283 筆背景紀錄」也是先顯示舊的才換上。
- 原因 1：checkout-entry.mjs 固定先等 1.5 秒，再問一次自助下單設定，才把商品卡換成「立即購買」。
- 改法 1：記住「自助下單有開」24 小時（localStorage wj_checkout_open_v1）。回訪客人第一次畫商品卡就有「立即購買」，背景再確認；確認是關的就收回。沒記錄（第一次來）不再多等 1.5 秒，直接問設定。
- 原因 2：index.html 寫死舊數字「200+ 件商品 · 285 筆背景紀錄」，JS 讀完目錄才換。
- 改法 2：新增 scripts/stamp-hero-counts.mjs，在 build 和 catalog-snapshot 工作流程把快照件數、背景筆數直接寫進 index.html（data-products／data-backgrounds），頁面打開就是正確數字；之後只有數字真的變了才更新。
- 測試：npm test 703 全過（新增 tests/hero-counts.test.mjs、checkout-entry 記住開啟測試）；npm run build、check-site 通過。
- 待驗收：合併部署後 Jacky 手機回訪商店頁，「立即購買」不再晚跳；首頁件數一打開就是正確值。第一次來的客人仍要等一次設定回應（約一次網路往返）。

## 2026-12-10 野外紋樣襯衫皮卡丘上架＋售罄留原位（PR 待合併；正式資料 Jacky 同意已改）
- 正式站：WJ-0382 皮卡丘-野外紋樣襯衫 NT$50 庫存 2；WJ-0383 皮卡丘-野外紋樣襯衫（大師球）NT$100 售罄；排序 1、2；分類色違、皮卡丘、裝扮、背景（0383 加大師球）。一張圖一件商品，原圖不裁。
- 上架規則（Jacky 12/10）：上架商品預設是異色；不是異色時 Jacky 會先說。圖片照原圖用，不要自己拆成公母／尺寸。
- 同日：新上 6 件（WJ-0376～0381）移到冠軍色背最後一件與紫黑第一件之間。
- 程式：product-sort-groups.mjs 售罄留原位規則加「野外紋樣襯衫」（原本只有冠軍色背）。npm test 全過。
- 待驗收：合併後賣場推薦排序，WJ-0383 售罄仍在最上面第 2 位。
- 命名規則（Jacky 12/10）：名稱格式跟既有同款商品一樣（例：WJ-0040、冠軍色背的「（大師球）」），不自己加「色背」「異色」等標注。
- 改名（Jacky 12/10 同意，正式資料已改）：活動是 Pikachu's Indonesia Journey 2026（印尼限定 12/10～12/20；商品圖看起來有雅加達地點背景，未確認）。WJ-0382 改「皮卡丘（野外紋樣襯衫）-印尼之旅2026」，WJ-0383 改「皮卡丘（野外紋樣襯衫）-印尼之旅2026（大師球）」；英文「Batik Shirt Pikachu - Pikachu's Indonesia Journey 2026」（0383 加 (Master Ball)）。別名移除「印尼色背」「野外紋樣色背」，加「印尼之旅」「Pikachu's Indonesia Journey」「蠟染服飾」；說明不動。同日 Jacky 看前台截圖後，別名再加回「印尼色背」「野外紋樣色背」，並加「雅加達色背」「Jakarta Background」。「印尼之旅2026」為自譯，官方中文名未確認。
- 這是單次例外：只限 WJ-0382、0383。上面的命名規則不變，WJ-0040「皮卡丘-野外紋樣襯衫」不跟著改。新名仍含「野外紋樣襯衫」，售罄留原位規則照常生效。

## 2026-12-10 客人名單改成會員名單（PR 待合併；正式資料庫待合併時套用 member-stats.sql）
- Jacky：客人名單要簡化，手機上字被切掉；目前只經營站內會員。正式資料：會員 14 位、24 張單全是會員單，舊「依訂單名稱統計」12 個名稱是同一批人；歷史購買 0、客人資料 1、Threads CRM 0。
- 改法：客人名單最上面只剩會員卡（一張兩行：名字＋成交金額；「n 次・最後 12/9（昨天）」或「未成交・n 張單」「還沒下單・註冊日」；停權／待改密碼小標籤），搜尋＋排序（最近成交／消費最多／新註冊），摘要「n 位會員・成交過 n 位・回購 n 位」。點卡片開會員頁：Email、LINE ID、FB、註冊、成交；訂單（點進訂單）；重設臨時密碼、停權。管理員縮成一行。舊版名單、匯入／匯出／備份、Threads CRM 收進「更多」（功能沒刪）。
- 資料庫：supabase/review/member-stats.sql（canonical 同步）admin_members('list') 多回 paid_orders、paid_total、last_paid_at（已收款以上；金額＝小計＋調整－退款，同客人名單）。只改函式；正式庫丟例外試跑成功並確認已回滾。前端在舊函式下也能顯示（退回訂單數）。
- 測試：npm test 699 全過（新增 tests/member-roster.test.mjs）；check-site 通過；admin.html＝cloud-admin.html；Playwright 假資料 390px／320px 截圖，名字太長會「…」不換行。
- 待驗收：合併後 Jacky 手機看客人名單、點會員頁、重設密碼／停權按鈕仍可用。

## 2026-12-10 經營範圍：只經營站內用戶，不匯入 Threads
- Jacky：目前只經營網站會員（站內用戶），不上傳 Threads ZIP；正式 CRM 維持 0 筆。
- 因此「Threads CRM 客人分類修正」交接（feature/crm-features-phase1 的 11 項：遮蔽、交付／欠回覆／幣別／圖片付款／棄單誤判、source_key 等）擱置不做。其中同名歸戶、跨商品報價、合併衝突 12/01～12/03 已修並合進 main（#57）。
- 客人名單、客人頁照舊以網站訂單、會員與手動資料為主。舊的「待上傳 ZIP」待辦已標作廢。
- 另記：自助下單交接（PR #35、github.io、388 項測試那份）已過時，自助下單 12 月初已上線；唯一仍有效的未做項是 Email 通知（12/07 決定先不開，需先接寄信服務）。

## 2026-12-08 冠軍色背上架 9 件＋售罄留原位＋拿掉商品視窗提示（PR 待合併）
- 正式站資料（Jacky 同意）：烈咬陸鯊、轟擂金剛猩移到排序 1、2；新增 WJ-0322 雷丘（大師球）200、WJ-0323 雷吉鐸拉戈 100、WJ-0324 涼脊龍（大師球）200、WJ-0325 火斑喵（大師球）200、WJ-0326 寶貝龍（大師球）200、WJ-0327 烈咬陸鯊（不標球）150、WJ-0328 雷吉鐸拉戈（大師球）150；皆異色、庫存 1、排序 3～9。照片放 assets/products/champion-*.jpeg（已直接推 main）。涼脊龍是否異色由截圖未能確認，依 Jacky「一樣」。
- 早上兩件新增時 manual_sort_order 為 2850／2860（未走後台新增表單的「放最前」規則，原因未查）。
- 程式（PR）：名稱含「冠軍色背」的商品售罄後在「推薦排序」與後台商品排序都留原位（product-sort-groups.mjs keepsPlaceWhenSoldOut）；商品詳情視窗拿掉「已售罄商品可以加入購物車詢問補貨；即將推出的商品暫時不能加入。」（含 9 語言翻譯）。
- 測試：npm test 682 全過；npm run build 後打包檔已更新。

## 2026-12-07 今日總覽漏了海外單＋改列全部進行中訂單（PR #128 待合併；不動資料庫）
- Jacky 實測：PayMe 單（WJ-1207-F4KK）在後台看不到。查證：資料庫與自助訂單分頁「待聯繫報價（1）」都有，是 PR3（#120）時今日總覽沒加海外狀態（我的疏漏）。
- 修正：今日總覽加「海外單待聯繫報價」卡片（有單時標紅）、待處理清單加「待聯繫報價」（排在 8591 之後），付款方式顯示「港幣 PayMe」；「已聯繫・待付款」併入「待付款」卡；營運手順加海外單一行。
- Jacky 再要求：平常只看總覽，所有還沒結束的單都要列。待處理清單改為列出全部進行中的單：付款待確認→待交付→待開 8591 賣場→待聯繫報價→已聯繫・待客人付款→已開賣場・待客人付款→待客人付款→其他；已完成／取消／逾時取消不列。
- 測試：npm test 668 全過（admin-today 新增一則）。

## 2026-12-08 無卡存款戶名改選填＋按鈕簡稱
- 原因：12/07 19:55 存設定時兩家無卡存款戶名都空白 → private.checkout_methods 要求戶名 → 中信、國泰都「暫不開放」。
- 修補 supabase/review/cardless-holder-optional.sql（只改兩行無卡存款，戶名 ≤100 字、可空白，跟轉帳一樣）；canonical self-checkout.sql 同步。
- 客人按鈕：兩家都開時顯示簡稱「無卡存款（中信）」「無卡存款（國泰）」（英文 CTBC／Cathay United）。
- 後台設定：拿掉「朋友代收」、戶名標「選填」、上線檢查不再要求無卡戶名。

## 2026-12-07 轉帳／無卡存款也改成 ①②③ 步驟
- 客人反映找不到銀行：第一步標題直接寫「轉帳到國泰世華帳戶」／「到國泰世華 ATM 選「無卡存款」」，銀行名稱＋代碼同一行（複製鍵複製代碼）、帳號、戶名。
- 第二步金額，第三步「付款後在下方回報」列出要交的東西（轉帳：截圖＋末五碼；無卡：收據或 ATM 明細照片）。

## 2026-12-07 結帳頁精簡（上市前）
- LINE Pay 拿掉「朋友代收」；付款區改成 ① 加 LINE 好友（LINE ID、名稱）② 直接轉帳（應付金額）③ 上傳 2 張截圖（轉帳聊天室、您的 LINE 個人檔案主頁），最後橘框提醒「此帳號僅供收款，不回覆客服問題，請聯繫官方 LINE」。
- 付款回報：只有轉帳／匯款要帳號末五碼；截圖說明依付款方式（轉帳完成畫面／存款收據或 ATM 明細／LINE Pay 兩張）。8591、海外單本來就不用回報。
- 付款回報送出前不顯示「我的訂單／繼續逛商品」（8591、海外單照常顯示）；「聯絡官方 LINE」保留。
- 訂單摘要只留編號・狀態・付款方式，付款期限改成每秒倒數計時器（剩 10 分鐘變紅）。

## 2026-12-07 退款按鈕細節
- 退款處理中的單，按鈕改名「標記為已退款」（原本寫「退款（改為退款處理中）」會誤導）。
- 退款處理中／已退款／已取消不再顯示「目前尚待收款」（會把退掉的錢誤算成要再收）。
- 之後再簡化退款步驟（目前要：改退款處理中 → 記錄一筆退款 → 標記為已退款）。

## 2026-12-07 下單後清空購物車＋完成畫面加按鈕（PR 待合併；不動資料庫）
- Jacky 測第一單回報：下單後購物車沒清空（商品頁購物車數字還在，可能重複下單）。修正：下單成功後清空購物車（預覽頁不動）。
- 完成畫面「訂單已成立／已收到付款回報」下方加按鈕：「📋 我的訂單」（登入會員才出現，到 account.html）、「🛍️ 繼續逛商品」（shop.html）。
- 測試：npm test 667 全過；Playwright 手機預覽下單（轉帳）：完成畫面顯示按鈕、無 JS 錯誤。

## 2026-12-07 上市（社群 @all 宣布）準備：Supabase 承載評估＋待辦三分類（宣布時間待定）
- 承載評估（查正式 pg_stat_statements、edge_logs；無法從開發環境做真實壓測：代理注入的金鑰被拒）：
  - 每位訪客開頁＝1 次 storefront_snapshot_version（約 100 bytes）＋從 GitHub 讀商品備份；圖片 192 張由 GitHub 提供。流量（5 GB／月）不是問題。
  - 瓶頸：storefront_snapshot_version 每次重算整個目錄（正式平均 153 ms、最高 772 ms）。大量同時開頁會先吃滿免費版資料庫 CPU；逾時後頁面改讀完整目錄（更重），可能連鎖變慢。
  - 修正（PR #126 已合併；migration snapshot_version_cache_20261207 已套用，Jacky 同意）：supabase/review/snapshot-version-cache.sql，結果存 20 秒、過期只讓一個連線重算。正式 dry-run（回滾）：答案與原本相同，56 ms → 0.8 ms。
  - Supabase 掛掉時：商品目錄／圖鑑仍可看（GitHub 備份），登入、下單不能用。
- 上市前必做：①✅ 套用指紋快取（anon 角色實測可呼叫）②Jacky 測 3 張單（銀行轉帳、PayMe 全流程、8591 台灣區）③Jacky 手機看首頁／頁首／頁尾 ④宣布文案（Claude 擬）。
- 上市後 1–2 天：補圖 14 件（在賣）；盯 Discord 新單、其他 10 種付款方式由客人實際使用；每日摘要低庫存≈37、/en 預覽；宣布後查 Supabase 負載（Claude）。
- 不急（可拖一週以上）：後台美化、國泰無卡存款資料、CHECKOUT_ALLOWED_ORIGINS 重填、有貨沒建庫存 18 件、其他無圖 32 件（詢問品）、舊 PR #83／舊分支、ChatGPT 存取權提醒、越南文語言選單擠、320px 窄機、停權實測、Email 驗證／寄信服務。

## 2026-12-07 頁首「會員」移到品牌名稱同一列右上（PR 待合併；不動資料庫）
- Jacky：商品目錄頁首語言選單被擠成「繁體中」，建議會員移到官方 LINE 上面。
- 首頁、商品目錄：會員按鈕移到「Wu Jacky」同一列右上；手機語言選單 390px 可顯示完整「繁體中文」。電腦版靠右、與按鈕列底部對齊。320px 窄機另縮小愛心／購物車／LINE 按鈕間距（語言選單仍只露國旗＋部分字，屬既有限制）。
- 會員按鈕：文字改「會員登入」（日ログイン、韓로그인、越Đăng nhập、泰เข้าสู่ระบบ、印Masuk、西Iniciar sesión、葡Entrar、英Sign in）；手機與下面「官方 LINE」同寬（取兩者較寬者，contact.mjs syncMemberWidth；9 語言 320／390px 實測）；顏色維持原本米色（Jacky：換色怪）。背景圖鑑、世界地圖拿掉導覽列「會員」（查資料頁；Jacky 12/07 同意，會員入口留在首頁、商品目錄）。
- 測試：npm test 666 全過；Playwright 320／390／768／1280px、中英越，皆無橫向捲動。

## 2026-12-07 首頁小修（PR 待合併；不動資料庫）
- Jacky：首頁 LINE 按鈕拿掉「🌟建議🌟」→「官方 LINE ↗」（9 語言一起改；翻譯表刪掉舊字串）。
- 入口卡片說明改成在逗號處換行（word-break:keep-all），不再出現「購／物車」「背／景」被拆開；「9 種語言」改「9種語言」避免 9 單獨留在上一行。
- 首頁、商品目錄頁尾的匿名統計列改靠左排在一起（原本被拉散到整行兩端）。
- 頁尾「聯絡 Wu Jacky」改「LINE @WuJacky ↗」（看得出是 LINE，跟 IG／FB 寫法一致，9 語言同字）；頁尾連結不在中間斷行（↗ 不會單獨掉到下一行）。Jacky 定：手機兩行「LINE @WuJacky · Facebook」／「Instagram」，寬螢幕（≥640px）一行。
- 測試：npm test 666 全過；Playwright 390px 中文、日文首頁卡片與頁尾截圖確認，無 JS 錯誤。

## 2026-12-07 低庫存只算真的快賣完的＋語言短網址分享預覽（PR #123 已合併；migration low_stock_count_20261207 已套用，Jacky 同意）
- 低庫存（方案 A；套用後查證兩個函式都已改、目前 37 件）：每日摘要與報表／今日總覽的「低庫存」原本＝庫存 ≤ 門檻就算，含庫存 0 的詢問品 11 件、已售罄 6 件，共 54 件。改為另外要求供貨狀態＝可供貨／庫存偏低且庫存 > 0 → 37 件。單件商品降到門檻的即時提醒不改。
  - 修補檔 supabase/review/low-stock-count.sql（DO＋replace，已套用就跳過）；canonical supabase/production/reporting.sql、maintenance.sql 同步。
  - 正式站 dry-run（丟例外回滾）：錨點兩個函式都對上，舊 54 → 新 37；之後查證函式未改（已回滾）。
- 語言短網址 wujacky.com/zh、/en、/ja…（共 9 個）原本沒有分享預覽，貼到 Threads／LINE／FB 只顯示「Wu Jacky Pokémon GO」、沒有圖。改為各語言自己的標題、說明、大圖（store.jpg）。非中英文為我翻譯，未經母語者校對。
- 測試：npm test 666 全過（新增 tests/low-stock-count.test.mjs、tests/lang-pages-og.test.mjs）；npm run build 通過。
- 待驗收：合併後在 LINE／Threads 貼 https://wujacky.com/en/ 看預覽（部分平台不跟轉址，預覽以頁面本身的標籤為準）。

## 2026-12-07 待辦總表（依順序；Jacky：「照順序開工」）
1. ✅ 結案：防外洩密碼為 Pro 方案限定（免費版開不了，不升級）；最短密碼長度已是 8，與網站註冊頁一致。
2. Jacky：驗收 #122 ③（看頁面）＋全部付款方式跑一次＋停權測試（驗收 ①②併入）。
3. ✅ 低庫存方案 A：已套用、#123 已合併。待驗收：明天每日摘要的低庫存數字約 37。
4. 無圖 46 件：上架中仍可買 14 件優先補圖（曠野地帶 2026 全球 8、維羅博士 3、洛杉磯顫弦蠑螈 2、公路之旅科隆 1）；其餘 32 件為紫黑詢問品 27、花伴 2、曼谷 1（即將推出）、怪力、美錄坦。
5. 後台美化：待 Jacky 說哪幾頁先。
6. ✅ 語言短網址分享預覽：#123 已合併。待驗收：LINE／Threads 貼 https://wujacky.com/en/ 看預覽。
7. ~~CRM Threads 匯入~~：12/10 Jacky 決定不匯入（目前只經營站內用戶），正式 CRM 維持 0 筆。
- 其他仍開著：無卡存款第二家（國泰）代碼／帳號／戶名未填（客人看不到這顆按鈕）；CHECKOUT_ALLOWED_ORIGINS 有電腦時重填（目前靠容錯）；ChatGPT 存取權收回提醒（要到期日）；客服機器人觀察；目錄巡查 2-2「有貨但沒建庫存 18 件」未決；舊 PR #83（12/03～04 PROGRESS 記錄，已過時）與分支 feature/order-reservations-sheet-sync 建議關閉／作廢，待 Jacky 確認。

## 2026-12-07 客人端小修 4 項＋安全掃描（PR #122 已合併、已上線；不動資料庫）
- 部署：合併後第一次部署在 GitHub 端偶發「找不到上傳檔」失敗，重跑又遇到同名檔兩份；改從 main 手動觸發部署成功（同一版 a0a2157，內容未改）。正式站確認：首頁有「會員」、結帳／會員頁載入新打包檔（200）、重點第 3 條新文字。
- 結帳頁、會員頁改載入打包檔＋內容雜湊版本號（assets/checkout.bundle.js、assets/account.bundle.js、checkout.css?v=），部署後手機不再用舊程式；CI 檢查打包檔是否最新。
- 客人訂單頁、確認視窗、會員訂單列表的海外付款方式帶幣種：「港幣 PayMe」「PayMe (HKD)」（跟後台、Discord 一致）。
- 後台按「📞 已聯繫」後跳出 LINE 報價訊息（中英），填外幣金額即時帶入，含保留期限；之後可按「再次複製 LINE 報價訊息」。
- 頁首加「會員」入口：首頁、商品目錄在購物車旁；背景圖鑑、世界地圖在導覽列最後（七種語言已翻譯）。不偵測登入狀態，不多連 Supabase。390px 不換行、不橫向捲動。
- Supabase 安全掃描：今天新增的函式沒有問題。舊項目：private 表格沒有 policy（刻意，外部無法存取）、pg_net 在 public、backup_health 可匿名讀（只回備份日期與狀態，給健康檢查用）、admin_* 內部都有檢查管理員；防外洩密碼未開（要 Jacky 到 Supabase 後台開）。
- 測試：npm test 663 全過；Playwright 手機寬度：結帳預覽（打包檔）送出海外單、四頁頁首、後台報價訊息。

## 2026-12-07 條款第 5、14 條與結帳頁重點第 3 條改寫＋開啟海外付款（Jacky 選 A）
- 第 5 條加：選港幣、人民幣、令吉、美元者，12 小時內透過 LINE 聯繫報價，聯繫後保留 24 小時；逾時未付款皆自動取消。第 14 條改：海外付款可直接下單，頁面金額為新台幣參考價，實際以本店報價為準。條款版本 2026-12-07（存在正式站設定）。
- 結帳頁重點第 3 條：「台灣付款方式需於下單後 1 小時內付款，逾時自動取消（8591、海外付款依本店聯繫時間）。」
- 後台設定 payment_methods.overseas.enabled=true。

## 2026-12-07 PR3：海外幣種直接送單＋確認收款可填實收金額（PR #120 已合併；migration overseas_orders_20261207 已套用；store-maintenance 第 15 版已部署）
- Jacky 定案：港幣（Alipay 香港／PayMe／FPS）、人民幣（支付寶／微信）、令吉（TNG）、美元（PayPal／Wise／Binance）比照 8591：送單後保留庫存、不自動取消；Jacky 12 小時內用 LINE 聯繫報價，後台按「📞 已聯繫」後保留 24 小時，逾時未付款自動取消。客人不用回報付款。後台設定新增「海外付款」開關（預設關＝照舊請先聯繫）。
- 客人訂單頁文字：「已收到訂單！Wu Jacky 會在 12 小時內透過 LINE 聯繫你，告知〔幣種〕的應付金額與付款方式。聯繫後保留 24 小時，逾時未付款會自動取消。頁面金額為新台幣參考價，實際以 Wu Jacky 報價為準。」想改用 FB 的客人自己說（不加選項、不加提示）。
- 確認收款（所有付款方式）改成視窗：實收金額預設＝總額，可打 345 或 350-5；−／＋ 短按 1 元、長按連續；差額選「手續費（預設）／折讓」。差額 5 元以上跳確認、列表顯示「實收 345｜手續費 5」；不到 5 元照實記帳不吵。手續費→orders.fee_twd（收款記總額）；折讓→private_adjustments_twd（收款記實收）；都不留尚待收款。算式寫進收款備註；詳情顯示「實收金額」「手續費／折讓（確認收款時記錄）」。
- 「收款參考」「收款交易參考」改名「收款備註」。
- 資料庫（supabase/review/overseas-orders.sql；canonical self-checkout.sql 同步）：checkout_methods、self_checkout、checkout_8591_reminders、checkout_snapshot、checkout_order_guard、admin_checkout、admin_complete_order_and_deduct_stock。正式站 dry-run（丟例外回滾）錨點全對上，已確認回滾。
- 通知（supabase/production/store-maintenance 第 15 版）：海外付款方式名稱（例「港幣 PayMe」）、新單提醒按「已聯繫」、新提醒「海外單待聯繫」。
- 測試：npm test 全過（新增 tests/overseas-orders.test.mjs、tests/overseas-ui.test.mjs）。Playwright 手機寬度：預覽頁選 PayMe 可直接送出、訂單頁文字／步驟正確、不顯示回報表單；後台假資料：已聯繫、確認收款視窗（350-5、−／＋、長按、折讓）送出參數正確。
- 待做：條款第 5、14 條改寫（先給 Jacky 看）；後台美化另開 PR。

## 2026-12-07 手機驗收結果與決定
- Jacky 手機驗收通過：#111～#113（會員編輯資料、結帳聯絡資料鎖定、條款收合、送出前確認視窗）、#114／#115（幣種分組、其他幣種收起、8591 香港區：結帳頁、後台狀態與金額、Discord 通知「8591 香港區」）、#118／#119（後台成本拿掉、版本號更新後手機不再看到舊畫面）。
- 測試單 WJ-1206-6D5Q、WJ-1207-ZD42：Jacky 取消。
- Email 驗證：先不開（Jacky 12/07）。原因：Supabase 內建寄信只寄給組織成員，開了客人全收不到驗證信；現有防護＝Turnstile、每人最多 2 張未付款、1 小時未付自動取消。出現假帳號或常打錯 Email 時，再接寄信服務（如 Resend，需 Cloudflare DNS）後開啟。

## 2026-12-07 後台程式版本號自動更新（PR 待合併；不動資料庫）
- 起因：#118 部署後 Jacky 手機仍看到「庫存成本」按鈕。正式站檔案已是新版，是後台網頁一直用固定版本號 ?v=20261116-override-fields，手機沿用快取。
- 修正：scripts/stamp-asset-versions.mjs 加入 assets/cloud-admin.bundle.js（cloud-admin.html、admin.html），改用內容雜湊；每次 build 自動更新，CI 的 asset-versions 測試會檢查有沒有漏改。
- 測試：npm test 647 全過；Playwright 手機寬度開後台頁，載入 cloud-admin.bundle.js?v=h59e0263d1c，無錯誤。
- 未做：客人端結帳頁、會員頁（checkout.mjs、account.mjs、checkout.css）也沒有版本號，靠 GitHub Pages 10 分鐘快取過期；要改需另外處理（模組 import 也要跟著換）。

## 2026-12-07 後台成本全部拿掉（Jacky 選 A；migration no_cost_manual_orders_20261207 已套用）
- 起因：12/05 Jacky 說「成本全部拿掉」，#96 只拿掉自助單的成本必填，畫面上還有「每件成本 待確認」。
- 後台：訂單詳情拿掉「每件成本」「其他成本」；手動新增訂單不再顯示成本欄（隱藏欄位保留原值）；商品列表拿掉「庫存成本」按鈕；報表「成本與利潤」區塊改「更多金額」，只留退款、收退款淨額、手續費、營運費用；警示拿掉成本未確認；Excel 總覽拿掉銷貨成本、其他成本、估算淨利。
- 資料庫（supabase/review/no-cost-manual-orders.sql；canonical finance.sql、operations-v1.sql 同步）：手動訂單推進到待付款／已付款待採購只要求售價。正式 dry-run 通過後套用。
- 未動：資料表的成本欄位與舊資料、採購模組。
- 測試：npm test 647 全過。

## 2026-12-07 8591 會員編號提示：✅ 後面加「格式正確」（PR 待合併；不動資料庫）
- Jacky 手機驗收 8591 香港區時提出：6–7 位數時原本只顯示 ✅，改成「✅ 格式正確」（英文 Looks right）。
- 測試：npm test 647 全過。

## 2026-12-06 正式站通知文字跟上網站（store-maintenance 第 14 版；Jacky 同意「晚點直接部署」）
- 發現：repo 的 supabase/functions/store-maintenance 含 R2 備份（已取消、不部署），正式站第 13 版是「R2 之前的備份程式＋每日一次清理」，兩邊本來就不同。
- 正式站實際部署的版本存到 supabase/production/store-maintenance/（以後部署以這份為準）；用 git 歷史重建第 13 版並逐項比對正式站內容後，只改通知文字：「台幣轉帳」→「轉帳／匯款」、加「無卡存款（第二家）」、8591 顯示台灣區／香港區。備份程式未動。
- #114、#115 已上線（12/06 晚）：migration p8591_region_20261206 已套用；網站部署成功。正式站斷 Supabase 實測：商品頁 237 張圖全部正常（196 張來自 GitHub）。
- 測試：npm test 647 全過（新增 tests/store-maintenance-production.test.mjs）。

## 2026-12-06 8591 分台灣區／香港區（PR 待合併；要套 migration p8591_region_20261206，尚未套用；store-maintenance 要重新部署）
- Jacky：「8591」改名「8591 台灣區」；港幣組加「8591 香港區」，流程同台灣區（12 小時內開賣場、保留 24 小時、手續費約 6%）。兩區會員編號可能同號，怕開錯區。
- 做法：付款方式仍是 'p8591'，訂單多存 p8591.region（'tw'／'hk'）；畫面上香港區是 'p8591_hk'，送出時轉成 p8591＋p8591_region 'hk'。舊訂單沒有區別＝台灣區。
- 資料庫（supabase/review/p8591-region.sql，canonical 同步）：下單檢查區別只能 tw／hk、存進訂單；通知帶 p8591_region。正式站 dry-run（丟例外回滾）錨點都對上，正式資料未變。
- 前台：香港區只在後台有開 8591 時出現；選香港區時會員編號欄搬進港幣組、標題「8591 香港區會員編號」；確認視窗、訂單頁、會員訂單列表顯示區別。
- 後台：列表狀態、待開／已開賣場、確認開賣場、LINE 訊息（中英）都帶區別；Discord／LINE 通知付款方式顯示「8591 台灣區／香港區」。
- Jacky 確認：8591 香港區賣場也用新台幣開價（同台灣區），金額與手續費不用改。
- 同 PR：刪掉「其他幣別（需先聯繫，點開選擇）」那行，改成「其他幣種（港幣／人民幣／令吉／美元）▾」整組收起；選到裡面的方式時保持展開。「請先聯繫」提示仍在選到需聯繫的方式時出現。
- 條款第 5、14 條先不改，等 PR 3（海外送單）定案後一起改。
- 下一步 PR 3（要動資料庫，#114／#115 上線後再做）：海外幣種也能直接送單保留庫存。Jacky 選 A＝比照 8591：送單後保留，Jacky 12 小時內聯繫並在後台按「已聯繫」，之後保留 24 小時，逾時未付自動取消；客人端不顯示回報付款表單，由 Jacky 確認收款。未定：外幣報價／換算、後台收款怎麼記（新台幣）。
- 測試：npm test 646 全過；npm run build 通過；Playwright 手機寬度預覽：港幣組出現「8591 香港區」、欄位搬移、切回台灣區欄位正常（修掉一個切回時欄位消失的 bug）、確認視窗與訂單頁顯示「8591 香港區」。

## 2026-12-06 結帳付款方式按幣種分組（PR 待合併；不動資料庫）
- Jacky：付款方式按幣種分；eBay、USDT、加密貨幣不收了（刪）；Binance 放美元。
- 🇹🇼 新台幣（TWD）照舊展開；其他幣別（港幣 Alipay 香港／PayMe／FPS、人民幣 支付寶／微信、令吉 TNG、美元 PayPal／Wise／Binance）各自收合，預設收起，仍需先聯繫。
- 下一步（PR 2，要動資料庫）：「8591」改「8591 台灣區」、港幣組加「8591 香港區」（流程同台灣、手續費約 6%；會員編號兩區可能同號，後台／通知要標區）；舊 8591 訂單算台灣區；條款第 14 條要改。海外直接送單之後再定規則。
- 測試：npm test 643 全過；npm run build 通過；Playwright 手機寬度預覽：分組顯示、點開港幣選 PayMe 出現「請先聯繫」正常。

## 2026-12-06 結帳送出前「請確認訂單」視窗（PR #112 已合併；不動資料庫）
- 同 PR 加：交易條款上方固定露出 3 條重點（Jacky 定稿：買到的是什麼／保證什麼／付款前須知，第 3 條補「8591 依專屬賣場時間」），完整條款收進「查看完整條款（共 N 條）」；「我已詳閱並同意條款」改黃底粗框，勾選後變綠。Jacky：重點不寫「帳號等級、隊伍顏色」，改成「其他數值皆為隨機」；完整條款第 2 條待補「帳號等級、帳號隊伍顏色」（中英文，改後條款版本會換）。
- Jacky：原本只確認 Email，改成整張單最後確認：聯絡資訊（Email 放大）、備註、💳 付款方式、💰 總金額（8591 顯示含手續費應付）、訂單明細；明細 5 件以內預設展開、超過收起（選 A）。按鈕固定在視窗底部。
- 正式站實測（12/06）：#110、#111 已合併；測試單 WJ-1206-6D5Q（NT$100、LINE ID 留空存成「（未填）」、回報 NT$99 後台紅框正常）先保留，新視窗上線後再決定取消或 ✅📦 後補庫存。
- 回報金額不同「第一次擋、第二次放行」是設計（手續費、合併付款），後台紅框把關；Jacky 未要求改。
- 測試：npm test 639 全過；npm run build 通過；Playwright 手機寬度預覽模式：視窗內容正確、按「確認無誤，送出」可下單。
## 2026-12-06 會員下單聯絡資料「伺服器端鎖定」（PR #113 已合併；migration member_contact_lock_20261206 已套用）
- Jacky：怕有人亂填找不到人。結帳頁的唯讀（#111）只鎖畫面，伺服器原本照網頁送來的資料存訂單，繞過畫面就能改。
- 改法：self_checkout 會員 create 時，line_id／line_name／email／fb_name 一律用 customer_accounts，網頁送來的不採用；備註照舊。舊訂單不動、不用改前端。
- 檔案：supabase/review/member-contact-lock.sql（DO＋pg_get_functiondef＋replace，錨點＝停權那行，已套用就跳過）；canonical self-checkout.sql 同步。
- 測試：npm test 640 全過（新增 tests/member-contact-lock.test.mjs：修補檔與 canonical 一致、重跑不改；亂填的名字／Email 被換成會員資料、備註保留）。正式站 begin…rollback 試跑成功，確認已回滾（函式未改）。
- 仍未解決：註冊本身可亂填（Email 目前註冊即自動通過、沒有驗證信）。Jacky 未決定是否做 Email 驗證（需先接寄信服務）。

## 2026-12-06 會員結帳鎖定聯絡資料＋會員頁「編輯資料」（PR #111 已合併；不動資料庫；包含 #110）
- Jacky：結帳時鎖定成會員資料，「同時更新會員資料」勾選框拿掉；照 Claude 建議改成客人自己到會員頁改，不增加 LINE 工作量。
- 結帳頁（含 checkout-review.html）：會員登入後 LINE 名稱、LINE ID、Email、FB 名稱改唯讀（灰底虛線框），拿掉勾選框，加「聯絡資料使用你的會員資料。資料有誤？到會員頁修改 →」。備註仍可填。
- 會員頁：「我的資料」加「編輯資料」，可改 LINE 名稱（必填）、LINE ID、FB 名稱；Email 是登入帳號不能改（寫明找官方 LINE @WuJacky）。沿用既有 members.updateProfile；正式資料庫已確認 authenticated 只能 UPDATE 這三欄、RLS 限本人，不用 migration。舊訂單的聯絡資料是下單當下存的，不會跟著變。
- 實測（Playwright＋假資料）抓到一個問題已修：編輯資料表單被人機驗證檢查擋住、按「儲存」沒反應（profile 不需驗證）。
- 測試：npm test 638 全過；npm run build 通過。待驗收：合併後手機登入→編輯資料→儲存→結帳頁看到鎖定與新資料。

## 2026-12-06 會員頁購物車空時加「去逛商品 →」＋排程網址改 wujacky.com（PR #110 已合併；不動資料庫）
- Jacky 正式站實測：直接開會員頁註冊完，購物車空的時候只剩「登出」，不知道怎麼回商店（「繼續下單」只在購物車有東西時出現）。
- 改法：購物車空時顯示「去逛商品 →」（連 shop.html），有東西時照舊顯示「繼續下單」。從結帳頁來註冊的會自動跳回結帳，不受影響。
- 測試：npm test 637 全過（password-eye.test.mjs 加一則）；npm run build 通過。待驗收：合併後手機登入狀態看按鈕。
- 排程網址：Claude 每日／每週背景查核已改 wujacky.com；Grok 比價、bug 巡檢改 https://wujacky.com/（內部用小寫）；Grok 客服小幫手 5 處改 https://WuJacky.com/（給客人看的用大寫），LINE 單次測試成功：連結可點、預覽正常。
- 客服小幫手待辦：發送時帶連線名稱「Wu Jacky @128wpoft」會找不到帳號，已請它拿掉；這次測試走 push（超過 50 秒），之後觀察真客人是否多能用 reply。
- ChatGPT 已解約（Jacky 12/06），3 個開啟中的排程已暫停（背景每日查核由 Claude 接手、第05項已結案、監控的是已暫停的舊專案 uhwhh）；下週交接，到期後提醒撤銷 ChatGPT 的 GitHub 等存取權。
- 小建議未做：商品分享頁的 LINE 預覽說明是英文（Dynamax Magikarp…），之後可改中文。

## 2026-12-06 後台「客人名單」整理：少用的收合（PR #109 已合併；不動資料庫）
- Jacky：東西太多，不會用到的縮起來放下面，之後有需求再改回來。
- 「網站會員」移到最上面，點進「客人名單」就自動讀取（按鈕改「重新整理會員」）：管理員在上，會員照註冊時間新的在上（Jacky 選 A）；停權標籤可換行。客人名單只留「重新載入」「新增客人」，匯入／匯出／備份／還原和長說明收進「更多」；搜尋保留，其他 4 個篩選收進「更多篩選」；Threads CRM 收合放最下面。功能、按鈕 id 都沒刪，要改回來只要拿掉 <details>。
- members Edge Function 補記：v7 用的是舊版 _shared/origins.mjs（沒有 #88 的容錯），wujacky.com 會被擋（後台「重設臨時密碼」在新網域其實不能用）。12/06 部署 v8 時誤傳舊檔，約 1 分鐘後以 repo 版本部署 v9，wujacky.com 401（需登入＝正常）、陌生網址 403。

## 2026-12-06 會員停權＋後台名單列出管理員（PR #108 已合併；資料庫 migration member_suspend_20261206 已套用；members Edge Function v9 已部署）
- Jacky：後台要看到全部帳號（含管理員），之後客人有狀況可以停權。選 A：名單加管理員＋停權／解除停權。
- 後台「客人名單 → 網站會員」：上方列管理員（Email、建立時間；不能下單、不能被停權）；每位會員多「停權／解除停權」按鈕，停權可填原因（只有後台看得到），列表顯示「⛔ 已停權（時間）：原因」。
- 停權＝members Edge Function 先呼叫 member_suspend_mark（只有管理員能做、管理員不能被停權、寫 audit_logs），再用 Supabase Auth 封鎖登入（ban 876000h；解除＝none）。self_checkout 也擋停權會員（PT403，客人看到「找不到會員資料，請聯絡官方 LINE」）；登入時被封鎖顯示「這個帳號已停權，如有疑問請聯絡官方 LINE」。舊訂單不動。
- 順手修：註冊錯誤訊息「請填寫 Email、密碼、LINE ID 與 LINE 名稱」改成「請填寫 Email、密碼與 LINE 名稱」（LINE ID 已選填）。
- 上線順序：1. 資料庫 migration member_suspend_20261206（supabase/review/member-suspend.sql）→ 2. 部署 members Edge Function → 3. 合併 PR。
- 測試：npm test 全過（新增 tests/member-suspend.test.mjs：修補檔與 canonical 一致、權限、停權擋下單、解除恢復、名單含管理員、登入被封鎖的訊息；checkout.test.mjs 加 Edge Function 停權流程）。正式資料庫 begin…rollback 試套用成功（2 位管理員、2 位會員都未停權），已還原。未驗證：Supabase 封鎖登入的實際錯誤字樣（程式比對 banned）、後台畫面沒截圖。

## 2026-12-06 註冊頁與結帳頁 LINE 名稱移到 LINE ID 前面（PR #107 已合併；不動資料庫）
- Jacky：必填的 LINE 名稱放前面、選填的 LINE ID 放後面。會員註冊頁、結帳頁、結帳預覽頁一起改（Jacky 選一致），訂單頁聯絡資料顯示順序也跟著；錯誤提示順序跟著畫面。
- 忘記密碼流程（已存在）：客人找官方 LINE → 後台「客人名單」→「網站會員」按「重設臨時密碼」→ 臨時密碼只顯示一次，用 LINE 轉交 → 客人登入後被要求先改新密碼才能下單。members Edge Function 已部署（v7）。正式站尚未實際跑過一次重設。

## 2026-12-06 LINE ID 改選填（PR #106 已合併；正式資料庫已套用 migration line_id_optional_20261206）
- Jacky 12/06：官方 LINE 後台看不到客人的 LINE ID，ID 只是同名客人移交時備用；很多人沒設 LINE ID 會卡在註冊。真的遇到同名再想辦法。主線是宣傳上線前優化。
- 註冊、結帳、結帳預覽頁「LINE ID（必填）」改「LINE ID（選填）」；LINE 名稱、Email 仍必填。空白存 null；訂單私人聯絡欄寫「LINE ID: （未填）」；會員頁、訂單頁、後台會員名單沒填就不顯示。
- 資料庫：customer_accounts.line_id 拿掉 not null；create_customer_account 與 self_checkout 不再要求 LINE ID（supabase/review/line-id-optional.sql，canonical 同步 self-checkout.sql）。
- 順序：先套正式資料庫（舊前台照樣會送 LINE ID，相容），再合併前台；反過來客人留空會被伺服器擋。
- 測試：npm test 全過（新增 tests/line-id-optional.test.mjs：修補檔套在舊版後與 canonical 相同、重跑不改）；正式資料庫 begin…rollback 試套用成功（not null 拿掉、兩個函式都換到新寫法），已還原。

## 2026-12-05 頁尾加 Facebook（PR 待合併；不動資料庫）
## 2026-12-06 會員頁密碼欄加 👀 顯示密碼、「還沒有會員？免費註冊 →」（PR #105 已合併；不動資料庫）
- Jacky 實測時發現：手機打密碼看不到打了什麼。會員頁（account.html）登入、註冊、改密碼共 5 個密碼欄右邊加 👀，按一下顯示（圖示變 🙈）、再按一下藏起來（變回 👀；Jacky 選 A，參考主流「圖示跟狀態換」做法）；送出表單時一律藏回去。
- 新檔 password-eye.mjs；樣式在 checkout.css（.pw-wrap／.pw-eye）；按鈕有中英文 aria-label（顯示密碼／隱藏密碼）跟著語言切換。
- 後台登入與備份密碼欄沒加（Jacky 只講會員那邊）。
- 同 PR：會員頁登入按鈕下方加「還沒有會員？免費註冊 →」、註冊按鈕下方加「已經有會員？登入 →」，點了切換分頁（Jacky 以新客人角度提的；原本新客人要自己發現上方「註冊」分頁）。
- 測試：npm run build 通過、npm test 630/630；Playwright 手機尺寸實測：5 個 👀、切換 password↔text、送出後變回 password、無 JS 錯誤。待 Jacky 手機驗收。
- 另記：自助結帳在送出付款回報時就會擋「付款時間早於下單 5 分鐘以上」，所以後台「付款時間早於下單時間」警告只會出現在舊單；實測紅框改用「金額填錯」觸發。

## 2026-12-05 頁尾加 Facebook（PR #104 已合併、已上線；不動資料庫）
- Jacky：FB 也是做生意用的，一起放。首頁、商品目錄、背景圖鑑、世界地圖頁尾在 Instagram 旁加「Facebook ↗」，連結 https://www.facebook.com/share/19uhjiGR8j/ （Jacky 提供的分享連結，去掉追蹤參數 mibextid）。

## 2026-12-05 官方 LINE 改 @WuJacky、海外加 Instagram @jacky_wu1204（PR #103 已合併；不動資料庫）
- 網站原本只有 LINE，歐美／巴西／印尼客人多半沒 LINE。Jacky 提供 IG @jacky_wu1204（QR code 截圖）。
- Jacky 12/05：FB 是個人帳號不放；所有語言看到的一樣（不偏心）；買了官方 LINE 進階 ID @wujacky，宣傳統一寫 @WuJacky，新連結 https://lin.ee/ZN3AanG（實測轉到同一個官方帳號，基本 ID @128wpoft 仍有效）。
- 全站 LINE 連結改 https://lin.ee/ZN3AanG；會員頁、結帳頁「@128wpoft」改「@WuJacky」；首頁 LINE 按鈕改「官方 LINE 🌟建議🌟 ↗」（9 語翻譯）。資料庫查過沒有寫死舊 ID。
- 首頁、商品目錄、背景圖鑑、世界地圖的頁尾加「Instagram @jacky_wu1204 ↗」（不放首頁大按鈕，避免跟 LINE 搶）。連結 https://www.instagram.com/jacky_wu1204/ ，新分頁開啟。
- 測試：npm test 629/629；check-site；Playwright 390px 日文手機：首頁三顆按鈕不溢出、頁尾正常、背景圖鑑頁尾有連結、無錯誤。
- 舊待辦對照（12/05）：自助下單資料、條款、Turnstile、朋友後台截圖、LINE ID、馬拉松／熊寶寶／倫敦顫弦蠑螈上架、11/16 曠野結案排程均已完成；CRM 仍未匯入（0 筆，待 Threads ZIP（12/10 Jacky 決定不匯入，作廢））；分支 feature/order-reservations-sheet-sync（9afb429）建議作廢，待 Jacky 確認。

## 2026-12-05 可疑付款提醒（PR #102 已合併；正式資料庫已套用 migration checkout_payment_checks_20261205）
- 來源：Jacky 朋友的店說付款明細要人工審核，防客人拿舊明細填新的單。另外 3 點不改：狀態只往前（我們已是）、無限庫存（Jacky 商品一件一件，不做）、毛利（成本不齊時本來就不顯示利潤）。
- 後台訂單詳情在付款資料上方顯示紅框「⚠ 可疑付款提醒」（只提醒、不擋單、不改資料）；訂單列表該筆多一個「⚠ 付款待核對」標籤。檢查：
  1. 付款時間早於下單時間超過 10 分鐘（舊明細）；2. 付款時間晚於回報時間 5 分鐘以上；3. 回報金額≠訂單總額；
  4. 同一張截圖（storage eTag 相同）用在其他訂單，列出訂單編號；5. 末五碼＋金額＋付款時間（±2 分鐘）與其他訂單相同，列出訂單編號。
- 資料庫（supabase/review/checkout-payment-checks.sql）：新增唯讀 private.checkout_payment_checks；admin_checkout 的 detail、list 多回 checks（DO 區塊 replace，已加過就跳過）。canonical 同步 self-checkout.sql。
- 正式資料庫試跑（begin…rollback，已確認未留下）：WJ-1202-MX8H／WJ-1202-PD4A 互相標「同一張截圖」（12/02 測試重複上傳，屬實）；WJ-1205-B739 被標「付款時間早於下單」，查證是誤報：結帳頁在「打開頁面」時就帶入付款時間（14:11），訂單 14:14:59 才送出。
- 因此一併修正：①結帳頁付款時間改為「付款步驟出現時」才帶入現在時間（客人自己改過就不覆蓋）；②伺服器判斷給 10 分鐘寬限（手機時鐘誤差）。修正後 B739 不再被標。
- 測試：tests/payment-checks.test.mjs（PGlite：誠實回報無警告、早 4 分鐘不標、舊明細、未來時間、少付、同截圖、同末五碼雙向標示、未回報、列表、非管理員拒絕、patch 與 canonical 一致）；checkout-one-click 一致性測試改為忽略本次新增；npm test 629/629；check-site；Playwright 預覽結帳頁：14:11 開頁、4 分鐘後送單，付款時間帶 14:15。
- 待驗收：後台警告框實機畫面（我這邊無法登入正式後台）。

## 2026-12-05 商品短連結＋語言短網址（PR #101 已合併；不動資料庫）
- Jacky 想縮短對外網址。前提：PR #100（依手機語言自動選 9 種語言）已合併。
- 商品：「複製商品連結」改成 https://wujacky.com/p/前8碼（原本 71 字的 p/完整ID.html?lang=xx）。短碼＝商品 ID 前 8 碼，正式 273 件不重複；建置時重複會直接報錯。長網址頁面全部保留，舊連結不壞。分享連結不帶語言，由收到的人手機語言決定。預覽 og:url 改為短網址。
- 語言：wujacky.com/zh、/en、/ja、/ko、/vi、/th、/id、/es、/pt → 首頁對應語言（保留 src 等參數）。scripts/build-lang-pages.mjs，併入 npm run build。
- 測試：npm test 625/625；check-site 通過；Playwright 本機：日文手機開商品短頁→日文商品頁、繁中→中文、/ja/→日文首頁、/ko/?src=threads→韓文且保留 src。
- 待驗收（合併部署後）：LINE 傳 wujacky.com/p/短碼 給自己，看能否點、預覽圖、語言；GitHub Pages 無副檔名網址實測正式站 p/完整ID 已 200（同機制）。

## 2026-12-05 第一次進站依手機語言自動選 9 種語言（PR #100 已合併；不動資料庫）
- Jacky 問網址不加 ?lang= 會怎樣。原本（第 17 項的決定）只自動判斷中文／英文，日文手機第一次打開會看到英文。
- 改為：依手機語言清單順序，第一個網站有支援的語言就用它（zh/en/ja/ko/vi/th/id/es/pt；印尼舊代碼 in 也認得）；都不支援才用英文。網址 ?lang= 與使用者自己選過的語言仍優先。
- 好處：對外只要貼一條 https://wujacky.com/ 就好。
- 測試：tests/localization.test.mjs 更新；npm test 625/625；check-site 通過；Playwright 模擬手機語言開 shop.html：ja-JP→日文、ko-KR→韓文、zh-TW→中文、fr-FR→英文、ja-JP 加 ?lang=en→英文。
## 2026-12-05 報表加「分類銷售」（PR #99 已合併；正式資料庫已套用 migration category_sales_20261205）
- 參考別家後台的「依分類銷售」。報表明細最上方多一張表：分類、訂單數、件數、佔商品收入、金額。
- 計算：期間內已完成交付（fulfilled_at，台北日期）訂單的品項；一件商品可在多個分類（正式有 256 件），所以各分類都算、加總會超過 100%（畫面有註明）；沒分類或已刪商品歸「未分類」；未填售價品項以 0 計並提示筆數。
- 資料庫（supabase/review/category-sales.sql）：新增唯讀 private.category_sales，admin_business_query 加 'category_report'（DO 區塊 replace，已加過就跳過）。canonical 同步在 supabase/production/reporting.sql。
- 前端在函式未套用前會自動略過這張表，不會壞掉，可先合併前端。
- 正式資料庫試跑（begin…rollback，已確認未留下）：可正常回傳；目前正式「已完成交付」訂單為 0 筆，所以表會是空的，要等之後訂單按「完成交付」才有數字。
- 測試：tests/category-sales.test.mjs（PGlite：多分類重複計、未分類、期間邊界含台北跨日、未交付不算、非管理員拒絕、patch 與 canonical 一致）；npm test 627/627；check-site 通過；build 後 admin.html＝cloud-admin.html。

## 2026-12-05 後台今日總覽＋報表以銷售額為主（PR #98；不動資料庫）
- Jacky 參考別家後台：一打開就看到今天要處理什麼。
- 新分頁「今日總覽」（登入後預設開這頁）：付款待確認、已付款待交付、待開 8591 賣場、待付款、今日已完成銷售額、今日實際收款、低庫存；待處理訂單依急迫排序（付款待確認→待交付→待開賣場），可直接開啟；營運手順 4 行。
- 報表：上方只放銷售額、已完成訂單數、實際收款、尚待收款；成本與利潤收進可展開區塊，成本未填時不顯示利潤（避免誤導）。
- 未做：依分類的銷售統計（需新增資料庫查詢），之後再評估。
- 測試：tests/admin-today.test.mjs；npm test 615/615；check-site 通過；本機假資料截圖 390px。

## 2026-12-05 無卡存款第二家銀行（PR #97 已合併；正式資料庫已套用 migration checkout_cardless2_20261205，國泰帳號待 Jacky 在後台填）
- Jacky：無卡存款要國泰、中信分開兩顆按鈕（對帳時知道錢進哪個帳戶）。正式目前 cardless＝中國信託。
- 新付款方式 cardless2：規則同 cardless（銀行名、3 碼代碼、5–20 碼帳號、戶名必填）；未填完整時客人看不到第二顆按鈕。兩家都開時按鈕顯示「無卡存款（中國信託）」「無卡存款（國泰世華）」。
- 資料庫（supabase/review/checkout-cardless2.sql，正式待同意才套用）：checkout_methods 加 cardless2；config 多回 cardless_banks（只有銀行名，不含帳號）。
- 後台設定多一組「無卡存款（第二家銀行）」欄位；Discord 通知標籤 store-maintenance worker 加「無卡存款（第二家）」（Edge Function 需重新部署才生效，未部署）。
- 測試：tests/cardless-second-bank.test.mjs（按鈕顯示、後台檢查、PGlite 驗 SQL 與 patch 一致、公開設定不含帳號）；npm test 通過；本機截圖確認兩顆按鈕。
- 套用後 Jacky 要在後台「自助下單設定」填國泰的代碼 013、帳號、戶名並儲存。

## 2026-12-05 後台訂單一鍵流程（PR #96 已合併；正式資料庫已套用 migration checkout_one_click_20261205）
- Jacky：參考別家後台，訂單改按鈕切狀態；成本全部拿掉（查證：正式 inventory_valuations 140 筆成本全空、purchase_batches 0 筆、9 筆訂單成本全空）。
- 發現的阻礙：自助訂單成本是空的，而「待審核→待付款」與「完成交付」都要求成本 → 原本後台無法把自助單推到收款／交付。
- 資料庫（supabase/review/checkout-one-click.sql，Jacky 12/05 同意後套用，正式以 rollback 交易實測收款→完成→庫存 5→4 後還原；self-checkout.sql 同步）：admin_checkout 新增 confirm_payment（一鍵記全額收款→待交付）、complete（扣庫存完成）、cancel（必填原因、釋出庫存）；ready 的成本改選填；清單新增 to_deliver／completed／closed；complete_order_before_checkout 不再要求成本（未知成本維持 null，報表利潤顯示未知，不捏造 0）。
- 後台：自助訂單詳情加狀態色標、商品縮圖與總額、付款截圖點開放大、大按鈕「✅ 確認收款／✖ 取消訂單／📦 完成交付」（皆先確認）；部分收款、退款等收進「進階」。
- 測試：tests/checkout-one-click.test.mjs（PGlite：一鍵收款只記一次、重按無副作用、無成本可完成且扣庫存一次、取消需原因並釋出、已付款不可直接取消、patch 與 self-checkout.sql 內容一致）、tests/owner-status.test.mjs；npm test 616/616。
- 未做：手動建立的訂單（非自助）仍要求成本；無限庫存待 Jacky 決定。

## 2026-12-04 下午：網域 wujacky.com 上線
- 網域：Cloudflare 購買（Apple Pay），註冊到 2029/12/4（3 年），**自動續約關閉**（12/4 13:16 確認信為準），到期前要手動續約。電子發票 HP08251534。
- DNS（Cloudflare，全部 DNS only 灰雲）：A ×4 185.199.108–111.153、AAAA ×4 2606:50c0:8000–8003::153、CNAME www → wujackypokemongo.github.io。GitHub Pages 自訂網域 wujacky.com、Enforce HTTPS 已勾；www 與舊網址都 301 到 https://wujacky.com/。
- Turnstile「Wu Jacky 自助下單 正式站」主機名：wujacky.com、www.wujacky.com、wujackypokemongo.github.io。
- Supabase secrets（Jacky 在後台手動改）：CHECKOUT_ALLOWED_ORIGINS、CHECKOUT_TURNSTILE_HOSTNAME 各加入 wujacky.com、www.wujacky.com。
- 事故：wujacky.com 結帳預檢一直 403。暫時紀錄（v9，已移除）查出正式值存成 `https//wujacky.com`（少冒號），手機重貼仍失敗。處理：分支 claude/origins-invisible-chars 讓允許清單容錯（去隱形字元、全形逗號、補回少掉的冒號或斜線；瀏覽器送來的 Origin 仍原樣比對），self-checkout v12 已部署正式並驗證：三個 https 來源 200，http 與外部網址 403。Jacky 手機實測 wujacky.com 自助結帳到 Turnstile 打勾通過（未送單）。
- Supabase Auth URL Configuration（Jacky 12/4 改）：Site URL https://wujacky.com/、Redirect URLs 加 https://wujacky.com/**，舊網址保留。
- 分支 claude/domain-wujacky：分享頁（bg/、p/）、canonical、hreflang、og、sitemap、README、背景日報 runbook 的網址改為 https://wujacky.com/。
- 待辦：
  - 有電腦時重填 CHECKOUT_ALLOWED_ORIGINS（現在靠容錯通過）；正式送第一張單前驗證 CHECKOUT_TURNSTILE_HOSTNAME 沒打錯。
  - Google Search Console（若有用）新增 wujacky.com。

## 2026-12-04 同系列排在一起＋後台商品排序（正式資料已排；程式在分支 feature/series-sort-20261204，未合併）
- Jacky：「全部 run 一下把相同的排一起，做一個簡略的讓我調整順序」；XXL／XXS 不用放推薦前面。
- 規則 product-sort-groups.mjs：名稱含活動關鍵字（紫黑、曠野地帶2026全球、曠野週2026、遠古復甦、寶可夢之夜倫敦／洛杉磯、亡靈節、萬聖節、十週年全球調查、地平線、Mega背景、ESA、維羅博士、公路之旅、印度、舊金山、水墨、平昌、汝矣島、台北花伴、時裝週、ANA、PokéXciting、組合包、集章、月光）歸同系列，否則以寶可夢名歸組。自動排列：有推薦（hot_rank）的系列先、照最好名次；其餘系列新上架在前；組內套組先，再圖鑑號、名稱。
- 正式已寫入（migration product_sort_by_series_20261204）：242 件上架商品 manual_sort_order 改 10、20…2420；舊值全 0，曠野地帶全球 22 件原為 1000（含 5 件未上架、不動）；audit_logs 一筆 product_sort_regrouped 記舊值與新順序。現行前台仍先排 hot_rank 37 件、再把無圖／售罄往後，所以畫面上同系列仍會被拆開，要等下列程式合併。
- 分支程式（依 Jacky 12/04 第二版想法改）：①前台「推薦排序」改用 sortStorefrontManual：完全照後台順序，售罄排最後；hot_rank、無圖不再影響前台順序。②後台商品管理加「商品排序」：畫面跟正式站一樣是商品格子（手機 2 欄、桌機 4～5 欄，正式站縮圖），按住卡片左上「≡」拖曳換位置（滑鼠、手指都可；點 ≡ 後方向鍵也可）；上架中、售罄分兩區，售罄固定在下面；「依系列自動排列」「還原」；按「審核」列出「第 X → 第 Y」位置變動，再「確認儲存」。③新 RPC admin_set_product_sort_order（supabase/review/product-sort-order.sql，管理員限定、清單不可重複／不可含不存在商品、間隔 10、寫 audit_logs）——尚未套用正式。
- 上傳免填順序（Jacky 12/04）：商品表單拿掉「顯示順序」欄（改隱藏欄）；編輯照舊保留原順序；新增商品自動放在目前第 1 件之前（最小值 −1，不小於 0），之後到「商品排序」拖。排序工具儲存為間隔 10，兩次儲存之間約可放 9 件新商品不重複，超過會同為 0（同值時順序不固定）。CSV 匯入仍可帶順序欄。
- 測試：tests/product-sort-groups.test.mjs 6 項（含 PGlite 驗 RPC 權限）；npm test 596/596；npm run build、check-site 通過。後台排序視窗的瀏覽器實測被執行環境擋下未做，待 Jacky 驗收。
- 待 Jacky 同意：套用 product-sort-order.sql 到正式、合併分支；之後後台實測 390px／桌機。

## 2026-12-03 世界地圖地點勘誤

- PR #79 共修正 49 筆。ESA 核對延伸出的首批 3 筆為 BG-0206 紐倫堡（ESA）、BG-0083 雅加達（無車日）、BG-0145 東京（Pokémon GO Lab）。其餘為日本人孔蓋 43 筆（改按都道府縣歸屬）、沖繩寶可夢中心 1 筆（北中城村）、坦帕灣光芒隊 2 筆（2025 坦帕、2026 聖彼得堡）。
- 224 筆地標背景中，219 筆有地圖對應。以下 5 筆僅收錄於圖鑑：
  - BG-0189 紅色寶可夢彩繪機：適用多座機場，無單一地點。
  - BG-0195 綠色寶可夢彩繪機：適用多座機場，無單一地點。
  - BG-0287 藍色寶可夢彩繪機：適用多座機場，無單一地點。
  - BG-0276 球場背景素材：對應活動與球場待確認。
  - BG-0277 城市夜景素材：對應活動與城市待確認。
- 山梨、廣島、熊本、大分 4 縣是否有可取得的人孔蓋背卡，尚待實物佐證，本次不調整這 4 縣的圖鑑與地圖。

## 2026-12-03 晚上：ESA／維羅博士拆單、庫存補填、異色分類
- 拆單（migration esa_willow_split_20261203）：WJ-0010 改「皮卡丘-ESA世界太空週（太空裝・6國套組）」450 元、WJ-0052 改「皮卡丘-維羅博士助手（三隊長背景・3款套組）」600 元，兩者說明清空；新增單隻 WJ-0257–0262（ESA 英國、德國、法國、荷蘭、比利時、西班牙，各 80）、WJ-0263–0265（維羅博士藍隊布蘭雪、紅隊坎德拉、黃隊史帕克背景，各 230），分類複製自套組，尚無圖。庫存：兩套組各 1、單隻各 2；公路之旅 0173–0177 各 10。
- 曠野地帶2026全球（migration wild_area_shiny_stock_20261203、wild_area_stock_low_threshold_20261203）：19 件加「色違」；庫存大師球 0133、0135、0148 各 1，白球 0137、0139、0144 各 5，套組 0140、0147 各 1（剩 1 的照預設顯示「庫存偏低」，Jacky 交 Claude 決定：保留，屬實且有助成交）。WJ-0027 超夢十週年庫存 2、WJ-0046 小火龍 FC 首爾 30；WJ-0126 嗡蝠萬聖節髮箍改售罄（無庫存紀錄）。
- ESA／維羅博士 11 件 low_stock_threshold 改 0（不顯示庫存偏低）。
- migration shiny_and_new_stock_tag_20261203：WJ-0095、WJ-0125 加「色違」；「最近新庫存」10 件全移除（該分類目前 0 件）。WJ-0247 確認為 XS，不改。
- 待 Jacky：補圖（平昌 2 → ESA／維羅單隻 9 → 曠野全球 8 → 顫弦蠑螈 LA 2、公路之旅科隆 → 紫黑 28）；平昌補圖後 Claude 排回推薦第 1、2；購買 wujacky.com（建議 2 年、不自動續約、付款後刪卡）後由 Claude 改 DNS、Pages、結帳 Origin、Auth、Turnstile、分享網址。

## 2026-12-03 傍晚：首頁減重、目錄巡查、推薦排序、日報排程
- PR #74 已合併：手機開場影片 577→357 KB（地球 4G 卡頓）、首頁不再下載 180 KB 的 backgrounds.json（背景筆數改讀 activity-feed.json 的 background_count）、首頁頁尾拿掉下單說明（商品頁保留）。待 Jacky 用 4G 驗收速度與地球。
- 補記：#67 曼谷皮卡丘英文翻譯修正、#68 排程推送衝突修正（排隊後從最新 main 開始）皆已於 12/03 早上合併；WJ-0153 英文名為「Bundle 1」（中文「組合包-1」）。
- 目錄巡查（221 件上架）。已寫入正式（migration catalog_fill_20261203）：WJ-0141/0142/0143/0150/0151 圖鑑編號、WJ-0051 補 653/656；曠野地帶2026全球 8 件（0132、0141–0143、0148–0151）補搜尋別名；0047–0053、0082、0083 補編號別名；0057、0248、0249 英文名空格；0153 補分類（色違、背景、超極巨化/極巨化）。
- 紫黑詢問供貨 9 件庫存歸零、維持詢問（Jacky 選 A；0160、0163、0164、0168、0171、0196、0198、0210、0240）：每件 1 筆 manual_adjustment，原因「2026-12-03 Jacky：紫黑詢問供貨商品不追蹤庫存數量，歸零」；觸發 9 則 Discord 庫存通知。
- 推薦排序（migration hot_rank_20261203）：清除舊 hot_rank（11 月中設的，含 4 件無圖詢問品排前），改 1–35：曠野週 2026 極巨化 4 隻 → 蒼響／藏瑪然特 → 曠野地帶2026全球 → 倫敦之夜 → 印度光之祭典 → 世錦賽舊金山 → 亡靈節 → 水墨烈空坐 → 十週年超夢 → 國民信託、寶可夢中心套組。舊值在 Claude scratchpad catalog.json。平昌 2 件補圖後建議排回第 1、2。
- 每日用量報告：GitHub 排程 12/02、12/03 都沒跑；改由 pg_cron `wu-jacky-usage-report` 每天 08:47（台北）觸發 workflow（supabase/review/usage-report-dispatch.sql），workflow 拿掉 schedule 避免重複。12/03 手動跑一次：USAGE_AVG_IMAGE_KB=40 生效，本月圖片流量估 1.05 GB／5 GB（21%）。
- 巡查待 Jacky：2-2 有貨但沒建庫存 18 件（數量或歸零）；2-3 曠野地帶2026全球系列是否異色（無「色違」分類）；2-4「最近新庫存」過期（10/23–11/02 的 10 件）；2-5 無圖 46 件（含 WJ-0250、WJ-0256）；2-6 WJ-0247「XS」是否為 XXS。
- 其他待 Jacky：CRM 後台上傳 Threads ZIP（12/10 Jacky 決定不匯入，作廢）；C8 內容待確認；「C 題回覆」內容在另一視窗，未記。

## 2026-12-03 下午：管理登入連結移除、#28 關閉、#57 CRM 上線
- PR #73 已合併：首頁、商品頁頁尾拿掉「管理登入」（admin.html 仍需管理員帳密；noindex）。
- #28 LINE 規則回覆：關閉，分支保留（現行 Grok＋20 秒合併已在運作，避免兩套並存）。
- #57 CRM：正式套用 migration crm_features_phase1（新增 crm_cases、crm_deals、crm_stock_waits、crm_settings、crm_customer_meta、crm_tasks 與 2 個匯入函式；只新增、不動既有資料）。驗證：6 表 RLS 開啟、各 1 條管理員 policy、anon 無 select；2 函式 security definer、anon 不能執行。客人名單「匯出目前名單」本來就只輸出平台名稱並遮蔽敏感字，不需再改。
- 待 Jacky：後台上傳 Threads ZIP 匯入、接受成交建議、兩份 CSV 匯出抽查（見 docs/review/CRM-LAUNCH.md 第 5、6 步）（12/10 Jacky 決定不匯入，作廢）。

## LINE Channel access token 重發（2026-12-03，完成）
- 舊 token 重新發行（LINE Developers，舊 token 延後 1 小時失效，約 14:10）。
- token 存在 **Composio**（LINE 連線），不在 Cloudflare Worker；Worker 只有 GROK_WEBHOOK_URL、GROK_WEBHOOK_AUTH、LINE_CHANNEL_SECRET 三個 secret，都沒動。
- 新 Composio 連線 line_tat-araca 已啟用並設為預設，連 Wu Jacky（@128wpoft）；舊連線 line_illeck-kilt 已由 Grok 刪除，Composio 現在只剩新連線。
- 驗收：測試帳號 13:16「耿鬼有嗎」→ 13:17 自動回覆；刪除舊連線前後 13:19「…紫黑…」→ 13:20 自動回覆（搜尋「紫黑」連結）。
- 注意：之後重發 token 要改 Composio 連線，不要改 Cloudflare 的 LINE_CHANNEL_SECRET；token 不貼到任何聊天。

## 客服小幫手與 Grok 規則確認（2026-12-03，Jacky 轉問）
- 結帳頁條款 Jacky 手機實看：2026-12-03 版第 1、10、15、16 條正確，第 15 條已無 100 公尺。
- 客服小幫手：Supabase 正常優先讀即時資料；出錯才讀備份，新鮮度看 checked_at（無則 generated_at）。402／連不上：備份 48 小時內自動回；其他錯誤：6 小時內；超過或無法判斷改擬草稿；兩邊都讀不到轉人工。風險：402 期間站外成交不會反映在備份，需人工留意庫存。
- #66 把網站複製到 LINE 的清單開頭從「Wu Jacky Pokémon GO 詢價清單」改成「…購物清單」；小幫手原本只認舊開頭，12/03 已改成兩者都認，固定回覆「已收到你的清單…」不含「詢價清單」，並新增規則：提到清單一律稱「購物車」。驗收通過：12/03 12:53 測試帳號貼「Wu Jacky Pokémon GO 購物清單」（皮卡丘-寶可夢之夜倫敦 ×1），12:54 收到「已收到你的清單…（此為自動回覆）」。
- Grok 主管：比價看 checked_at，超過 24 小時仍照跑但報告註明備份時間；先讀即時、失敗才讀備份。
- LINE Worker：最新程式為同一客人 20 秒內訊息合併（舊版 600 秒→60 秒），另有「#我來／#接手」暫停轉發 30 分鐘、「#交給你」恢復；12/03 實測確認線上已是 20 秒合併：測試訊息 13:00:00／04／06 進 Worker，13:00:28 一批 3 則轉給小幫手（200）；線上版本 ID 開頭 fa505fb4，Cloudflare 最後部署約 11/29。f7a1 帳號為真實客人、非測試帳號（測試帳號仍為 f3a9），不加入測試名單。
- LINE Channel access token：Grok 在聊天與電腦檔案未找到明文；建議有空時重發並立刻貼進 Cloudflare LINE_CHANNEL_ACCESS_TOKEN（可選）。
## 下單條款改版 2026-12-03（正式已寫入）
- Jacky 確認中文、同意後，Claude 以 SQL 更新正式 app_settings.self_checkout：terms_version 2026-12-01→2026-12-03，terms_zh／terms_en 第 1（帳號＋密碼）、10（48 小時確認＋7 天）、15（交換到買家帳號，刪面對面 100 公尺）、16（僅限圖鑑已登錄此異色、好朋友 20,000 星塵）條；其他條不變。
- 驗證：以正式站來源呼叫 self-checkout config，回傳版本 2026-12-03，中英文新句皆在、「100 公尺／100 m」已移除。未截下單頁畫面（條款要放商品進購物車後才顯示）。
- 注意：改版當下正在填單的客人送出會因版本不符被擋（PT412），重新整理即可。
- 條款上限修正（12/03，Jacky 同意方案 a）：正式 private.admin_checkout 的 terms_zh／terms_en 上限 2000→4000（migration checkout_terms_limit_4000，只改這兩處數字，權限與 security definer 不變，已查證）。repo 同步改 supabase/review/self-checkout.sql 與後台輸入框上限（checkout-admin-ui.mjs，重建 cloud-admin.bundle.js），新增測試：3500 字可存、4001 字拒絕；改回 2000 時該測試會失敗。npm test 565/565、build 通過。後台程式要合併 main 才上線；資料庫端已生效，未改英文時後台儲存已不會被擋。
## 待辦清點（2026-12-03 Claude 整理）
- 已完成：圖片瘦身結案；#59 驗收通過；A9 選 (b)；曼谷皮卡丘「詢價清單」已清除；LINE Channel Secret 11/29 已重發；LINE 客服小幫手已重新開啟（Jacky 回報）；記帳表多算 100 元（Jacky 記得已修，Claude 未查證）。
- 待 Grok 回覆（Jacky 轉問）：新鮮度看 checked_at 或 generated_at、Supabase 恢復後是否優先讀即時資料、Worker 實際是 20 秒合併或 10 分鐘冷卻、LINE Channel access token 是否曾外露。
- 待 Jacky 同意：#22 合併（只加測試）、#25 關閉（已併入 #57）、#56 關閉（被 #66 購物車取代且衝突）。#57 CRM、#28 LINE 規則回覆先擱置。
## 購物車改名＋追蹤清單 v1（2026-12-03，A7，草稿 PR；正式資料未動）
- 「詢價清單」全站改叫「購物車」（9 國語言、商品分享頁 p/*.html、後台預覽文字、分析報表標籤）；結帳第 1 步改「確認購物車」。localStorage 鍵仍是 `wj_live_inquiry_cart_v1`，客人原本放的東西不會不見。
- 新增追蹤清單（`watchlist.mjs`，鍵 `wj_watchlist_v1`，最多 200 筆）：商品卡右上愛心、詳情頁按鈕、頁首愛心＋數字；清單內可直接加入購物車，下架商品顯示「已下架」。明講只存在這台裝置。追蹤清單和購物車互不影響。
- 測試：tests/cart-watchlist.test.mjs 5 項；npm test 557/557；check-site 通過；320／390px 截圖無橫向捲動、愛心 44×44。
- ~~剩一處「詢價清單」在曼谷皮卡丘商品說明~~ 已處理：12/03 查正式 products 全表 0 筆含「詢價清單」。與 #56、#65 有重疊（#65 改首頁 285 筆），後合併的要 rebase。
## 本輪已上線（2026-12-02～03）
- #39 地圖 `>` 修正、#62 「轉帳／匯款」改名＋台灣分組標題、#63 首頁地球回前景自動續播＋計數徽章一起出現、#64 戶名改選填（正式與測試專案已套 SQL，正式開放 bank、cardless、p8591、linepay）。Discord 付款方式名稱要等 store-maintenance 重新部署才會跟著改。
- #57 CRM 已合併 main 解衝突（568/568），仍是草稿；正式還沒建 crm_* 表。
- #65（C1）BG-0280 併入 BG-0008：已合併 925c521（Jacky「合併 65」），558/558，背景 285 筆，舊網址轉址到 BG-0008，正式資料不用改。
- #59 商品資料備份自動更新：Jacky 建 fine-grained 權杖（只限本 repo、Actions 讀寫，2027-12-01 到期）並自己存進 Vault `wj_github_actions_token`；Jacky「開始執行」後正式專案套用 catalog-snapshot-dispatch.sql（cron `wu-jacky-catalog-snapshot` 每 5 分鐘），手動觸發 GitHub 回 204，catalog-snapshot.json checked_at 更新為 2026-12-03 08:12（台北）；#59 已合併 2518df9，部署成功。驗收通過（12/03 Claude 查證）：商品 01:57:16 UTC 異動 → 02:00:22 UTC 出現 Refresh catalog snapshot（約 3 分鐘），cron `wu-jacky-catalog-snapshot` 啟用中。
- GitHub Variable `USAGE_AVG_IMAGE_KB=40` 已由 Jacky 設好；電腦上的 `image-slim-out` 已於 12/03 刪除（見圖片瘦身段）。
- A9 網址 404：站內連結、sitemap、README 都用完整路徑；只有網域的地方是來源檢查（應如此）。方案 (a) 另建使用者頁轉址 vs (b) 已等同完成：12/03 Jacky 交由 Claude 決定，選 (b)，不另建轉址頁，C13 結案。
## 商品資料備份排程漏跑：原因與可靠更新（2026-12-02，分支 fix/catalog-snapshot-reliable-20261202，草稿 PR；未合併、未套用 SQL）

- 原因：GitHub 排程不可靠，整個 repo 的排程都被漏跑（30 分鐘的備份 11/28 起只跑 9 次、全部成功；12/01 16:22 UTC 後所有排程都沒跑）；工作流程未被停用、沒有失敗。讀不到 Supabase 時只是黃色警告，執行仍顯示綠色。
- 修法：保留排程；新增 supabase/review/catalog-snapshot-dispatch.sql（pg_cron 每 5 分鐘偵測商品／庫存／圖片／公開縮圖／分類／背景變動，等 2 分鐘、最多每 10 分鐘用 workflow_dispatch 叫 GitHub 更新，未被接受會重送；需 Jacky 建 GitHub 權杖存 Vault）；每日分享同步照舊也更新；備份程式讀不到 Supabase 或部署啟動失敗時執行顯示紅色（保留上一份）。
- 測試：npm test 425/425（新增 5 項）。步驟：docs/review/CATALOG-SNAPSHOT-DISPATCH.md。
## 正式站圖片瘦身（2026-12-02 晚～12-03 早，已完成刪舊檔）
- **12/03 11:08 結案**：Jacky 刪除電腦上的 `C:\Users\user\Desktop\slim\image-slim-out`，再搜尋確認已無此資料夾。刪前核對 Google Drive「我的雲端硬碟」有 `image-backup-20261202T124757Z.zip`（315 MB，修改時間 12/02 20:56，與本機備份同名同時間）。資源回收筒是否清空由 Jacky 自行處理。
- Jacky 用自己 Windows 電腦（Python 3.15.2、pillow 13.0.0）跑 `scripts/image-slim.py`，本人輸入管理員帳密，密碼未經聊天。
- plan：531 檔 319.0 MB；做輕量版 143、只換原圖 35、可刪 462 檔 314.7 MB。
- backup：`image-backup-20261202T124757Z.zip`，462 檔 314.7 MB（zip 315.0 MB），sha256 6a7538f264cee77950dc44fd1104f4440b93cbc7718a0d0cad7e85de5fb9bff7；已上傳 Jacky 的 Google Drive（Jacky 回報「備份好了」）。
- apply：更新 178 筆、跳過 0；輕量版 143 張、平均 38.6 KB、最大 97.3 KB。之後誤重跑 apply 兩次，皆 0 筆變更（無害），但 `restore-rows.sql` 被覆蓋成空檔；還原改用 zip 內的 `rows-before.json`。
- 驗證（Claude 從資料庫獨立核對，取代 verify）：184 筆商品圖片 0 筆缺檔；公開 WebP 抽 22 張皆 200。
- 12/03 早上刪舊檔：Claude 加臨時刪除權限 `tmp_image_slim_admin_delete_20261203` → Jacky 跑 `delete --backup-in-drive` → Claude 移除權限並查證 storage DELETE 政策數為 0。刪後 product-images 178 檔 7.6 MB、storefront-thumbnails 175 檔 7.4 MB（原 815 檔 329.7 MB）；184 筆商品圖片 0 筆缺檔。
- ~~待 Jacky：GitHub Variable `USAGE_AVG_IMAGE_KB=40`；刪電腦上的 `image-slim-out`~~ 兩項皆已完成；Supabase Usage 的 Storage 數字幾小時後才更新。
- （前一晚紀錄）刪舊檔還沒做：臨時刪除權限 `tmp_image_slim_admin_delete_20261202` 已加上又移除（storage DELETE 政策數查證為 0）。舊 462 檔仍在、沒有商品使用，不影響網站。
- 下次接續：重開 PowerShell 設定環境變數 → Claude 加臨時刪除權限 → `py image-slim.py delete --backup-in-drive --login`（遠端操作時剪貼簿未同步，指令要手打）→ Claude 移除權限並查證 → GitHub Variable `USAGE_AVG_IMAGE_KB=40` → 刪電腦上的 `image-slim-out`（Drive 已有備份）。
## 自助下單正式上線進度（2026-12-02，正式專案）
- 第 1～7 步已完成：Turnstile 正式網域 widget、3 個 Edge Function Secrets、Auth 設定（密碼最短 8 碼、關閉 Confirm email、Redirect URL）、正式專案套用 `self-checkout.sql` 與 `self-checkout-cron.sql`（先試跑後回滾，再正式套用）、部署 `members` 與 `self-checkout`（verify_jwt=false）、PR #54 合併（ec71d10）、後台自助下單設定已儲存（4 種付款方式、8591 6%／最低 NT$6）。
- 第 8 步正式站自測通過（Jacky 實測）：註冊會員 → 開啟 `enabled` → 下單 WJ-1202-PD4A（NT$200）→ 付款回報上傳截圖 → 後台點開截圖 → 取消訂單；測完已把 `enabled` 關回 false（資料庫已核對）。
- 預計週五（2026-12-04）正式開放；開放前要做的優化另列。
- iPhone 預覽站只驗過付款回報；註冊、下單、取消改由第 8 步正式站實測涵蓋。
- Discord 下單通知（2026-12-02 晚，Jacky 同意）：正式站 store-maintenance 第 6 版＝原第 5 版＋3 種自助下單通知文字，備份程式未改（R2 版不部署）。正式站原本從未設定 Discord：Jacky 新建「訂單通知」頻道 webhook（存 Vault）並啟用；11/2～11/27 累積的 25 則舊 system_alert 標記略過（attempts=3、last_status=skipped_stale_20261202，未刪除）。實測 WJ-1202-MX8H 新訂單、付款回報與每日摘要 3 則皆送達。額度通知仍用原本的 webhook，不動。通知每 15 分鐘一輪。
- `backup-files` 不部署（R2 已取消）。
- 暫不開 Supabase Auth CAPTCHA：後台登入沒有送驗證碼，開了會無法登入後台；之後另開 PR 修好再開。
- 待確認：Auth 的 Site URL 是否已從 localhost 改成正式網址。
## 後台 SKU 排序與數字搜尋（2026-12-02，PR #60 已合併 06584c1，已部署）
- 商品排序新增「商品編號（小到大／大到小）」：只有 WJ-數字算編號，沒有編號或舊格式一律排最後。
- 搜尋 187、wj187、WJ-187、wj 0187 都找到 WJ-0187；純數字時結果分「商品編號相符」「圖鑑號相符」兩組，WJ 開頭只找編號；WJ-1870、名稱含 2187 不算 187。
- 沒有編號的商品只在文字真的相符時出現（修掉舊分支空字串比對全中的錯誤）。
- 測試：tests/sku-search.test.mjs 11 項；npm test 432/432；check-site 通過。後台畫面需登入，未做瀏覽器實測，待 Jacky 在正式後台驗收。

## 客人名單匯出套用遮罩（2026-12-01，PR #57 草稿）

- Jacky 同意：「匯出目前名單」CSV 聯絡方式只寫平台名稱（一欄「聯絡平台」），不匯出帳號；名稱、其他名稱、買過什麼、備註套用與 CRM 匯出同一套遮罩；勿發廣告照舊標示。
- 測試 npm test 436/436；瀏覽器 customer-page-check 16/16（390px、1280px，含實際下載兩種匯出檔）。

## CRM C3 單一客人頁、C6 匯出（2026-12-01，PR #57 草稿；未合併、未部署、未動正式）

- C3：客人名單與 CRM 卡片開同一個客人頁（統計＋時間軸：詢問、報價、付款、訂單、交貨）。統計合併為一份（buildRoster），三處數字一致：已收款以上網站訂單＋歷史購買＋已接受的 Threads 成交（同天同金額只算一次）；名稱歸戶與 CRM 同規則，共用別名列待確認。
- C6：CRM 匯出 CSV，勿發廣告預設排除（可選包含並標示），帳密、電話、e-mail、LINE ID、長數字遮罩，不匯出聯絡帳號。另修：帳號／密碼標籤換行後的值一律遮罩。
- 測試 npm test 435/435；瀏覽器 customer-page-check 14/14（390px、1280px）、crm-ui-check 10/10。

## CRM 客人分類：整合舊分支＋修 3 個問題（2026-12-01，分支 crm/customer-classification，草稿 PR；未合併、未部署、未動正式資料）

- feature/crm-features-phase1（1ca608f）與 main 無共同歷史，從最新 main（703cd7d）開新分支逐檔移入；保留正式站 C4「問過沒買」、C5「營運摘要」。admin.html 與 cloud-admin.html 一致。
- 修正（各有回歸測試，tests/crm-regressions.test.mjs）：同名歸戶（每筆訂單最多一位客人、同名列待確認）、報價串單（依交付品項對應報價，不確定留空）、摘要遮蔽（密碼另起一行、短英文、純數字）。
- 假資料驗證 A 層 119 位；歷史成交 60 筆全部存成建議、不計入、不建立訂單。後台瀏覽器檢查 10/10。測試 npm test 全過。
- 未完成：C3 客人頁、C6 匯出。詳見 docs/review/CRM-FEATURES.md。

## 付款回報「按了沒反應」修正（2026-12-02，PR #54 草稿；正式未動）
- 原因：轉帳的「付款帳號末五碼」必須是 5 位數字，iPhone 實測填了「2」被擋下，但錯誤只寫在頁面最上方的訊息區，手機看不到，看起來像按鈕沒反應。付款回報本來就不用 Turnstile（伺服器只在下單時驗證；回報靠查詢碼或會員登入＋頻率限制），所以表單上沒有驗證元件是正常的。
- 修正：回報前先在瀏覽器檢查（金額正整數、轉帳末五碼 5 位、付款時間、截圖），原因用紅字顯示在「送出付款回報」按鈕正下方並標紅該欄；金額和訂單應付不同時先紅字提醒，再按一次才送；送出中按鈕顯示「送出中…」並擋住重複按；伺服器或網路錯誤也顯示在按鈕下方。
- 測試：`checkReport` 單元測試 5 項；驗收腳本新增 4b（重現 iPhone 輸入：連按 3 次只出紅字、不送出；改好末五碼→金額提醒→再按一次送出一次）；npm test 531/531、checkout-acceptance 25/25、form-errors-check 9/9、check-site 通過。
- 待驗收：Jacky 在 iPhone 預覽站重測。

## 截圖 1280px、密碼 8 字元、欄位紅字提示（2026-12-02，PR #54 草稿；正式未動）

- 付款截圖上傳前縮到最長邊 1280px（原 2000px）。
- 會員密碼最短 8 個字元（原 10）：註冊頁、改密碼、會員服務、members 函式一致，訊息「密碼至少 8 個字元。」；members 函式已部署到**測試專案**（version 4）。Supabase Auth 自己的「最短密碼長度」設定須 ≤ 8。
- 新增 form-errors.mjs：註冊、登入、改密碼、下單欄位不符時在欄位下方紅字＋紅框，送出時捲到並聚焦第一個錯誤欄位，改了該欄就清掉；沒勾條款也能按下單，會在條款旁提示。
- 排程：12/7 一週快取流量檢查、12/14 半月快取流量檢查搬到本視窗（內容照舊），舊視窗兩個已停用（未刪除）。
- 測試：npm test 526/526；本機下單驗收 24/24；手機寬度欄位檢查 9/9（320／360／390）。

## 預覽站 ERR_FAILED 修正與功能清單（2026-12-02，PR #54 草稿；正式未動）

- 原因：Edge Function 的允許網址要「一字不差」，Jacky 填的值（推測有結尾斜線、空白或大小寫差異）對不上，預檢回 403 沒有跨網域標頭，瀏覽器顯示 net::ERR_FAILED，下單頁因此暫停、Turnstile 沒有載入。
- 修正：新增 supabase/functions/_shared/origins.mjs（忽略空白、結尾斜線、大小寫；*. 代表一層子網域；萬用只限 https），self-checkout、members、backup-files 共用；Turnstile 主機名稱同一規則。已部署 self-checkout、members 到**測試專案**（version 3），https://wujacky-preview.pages.dev 預檢回 200。
- 預覽站實測（Chromium 模擬 iPhone）：下單頁讀到設定、4 種付款方式、購物車合計；Turnstile 腳本載入。登入與下單要先過驗證，Claude 環境連不到 Cloudflare 驗證伺服器，未能完成真實下單；暫時測試會員已刪除。
- 功能清單：docs/review/SELF-CHECKOUT-STATUS.md。測試：npm test 全過（新增 4 項網址規則）。

## iPhone 上架也存成輕量 WebP（2026-12-01，PR #54 草稿）

- Jacky 同意加 @jsquash/webp 1.5.0（固定版本），只用在不能產生 WebP 的瀏覽器：順序為瀏覽器自己的 WebP → 網站內附 WebAssembly 編碼器（assets/vendor/webp/，與套件檔案逐位元相同，測試會檢查）→ PNG。
- 瀏覽器實測（scripts/webp-fallback-check.cjs，Chromium 模擬 Safari）：1600×1200 測試圖 455 KB → WebP 58 KB、800×600；一般 Chromium 不載入編碼器（73 KB）。4/4。

## 圖片瘦身正式專案：準備（2026-12-01，PR #54 草稿；正式只讀，未寫入、未刪除）

- Jacky 決定：縮圖＋原圖都換輕量版；原圖備份放 Jacky 的 Google Drive；刪檔用執行當次暫時加權限、做完移除並查證；用 Jacky 本人登入；後台上架直接存輕量版；Discord 拿掉 Storage、不加 Database：Read。
- 第 6 項：每日 Discord 改 3 行（狀態、圖片流量估、今天補輕量版），報表只讀 Logs。
- 第 5 項：後台上架只存一份輕量版（最長邊 800px、目標 100 KB），同時當原圖與縮圖；電腦／Android 為 WebP。iPhone Safari 無法存 WebP，要加 @jsquash/webp 套件，自動安全檢查擋下，待 Jacky 同意。
- scripts/image-slim.py 拆成 plan／backup（只讀）／apply／verify／delete；--login 在終端機輸入帳密、不存檔；delete 需 --backup-in-drive；apply 需備份涵蓋全部要刪的檔、產生還原 SQL。
- 只讀 plan：173 張要處理（138 張做輕量版、35 張只換原圖），可刪 447 個檔 309.2 MB，未使用 0；預估 Storage 57%→約 27%。執行步驟：docs/review/IMAGE-SLIM-PROD-RUNBOOK.md。
- 測試：npm test 全過、Python 9/9、發布前檢查通過。

## 巡查（2026-12-01 晚上，PR #54 草稿；沒有用 Execute SQL、沒有動正式）

- PR #54 與 main 衝突（只在自動產生的檔案），已合併 main 並重新打包；PR 現在 clean，GitHub 自動檢查通過。
- 驗收：自助下單 24/24、後台 8/8、Supabase 讀不到時商店 6/6；Supabase 全斷時商品圖 171/171 由 GitHub 載入；232 頁 0 壞連結；npm test 連跑 7 次全過。
- 建議待決定：iPhone 縮圖改 WebP（要新增套件 @jsquash/webp，安全檢查擋下）、付款截圖壓小、51 個商品沒有照片。細節：docs/review/PATROL-2026-12-01.md。

## 商品圖輕量化、Storage 縮減、每日排程 4 行（2026-12-01，PR #54 草稿；正式只做唯讀查詢）

- scripts/image-slim.py（plan/apply/verify/delete；先備份再刪、刪前再查有無商品使用、正式需 SLIM_ALLOW_PRODUCTION=yes）。商店圖片：GitHub 輕量版 → 讀不到改用 Supabase 輕量版 → 都沒有才顯示整理中。
- 測試專案實跑：建立圖片 bucket 與權限（supabase/review/staging-images.sql，多一條僅測試專案的刪除權限），放 30 張仿正式測試圖＋3 個未使用檔案；產生 24 張輕量版（平均 35 KB、最大 84 KB），換掉 6 張已有輕量版的原圖，刪 81 個檔案；24.7 MB → 2.0 MB；verify 與 Chromium 顯示 31/31 正常。臨時管理員已刪。
- 正式只讀估算：需要輕量版 138 張（123.2 MB 縮圖），原圖 173 張 186.1 MB，未使用 0。只換縮圖約 57%→46%；連原圖約 57%→27%。細節與待決定事項：docs/review/IMAGE-SLIM.md。
- 每日排程：先跑 sync-thumbnails（800px、100 KB）補 GitHub 輕量版並提交，再送 4 行 Discord（狀態、圖片流量估、Storage、今天補輕量版）。Storage 需 Database：Read，目前權杖沒有，會顯示讀不到。無 push 觸發。
- 測試：npm test 513/513、python 單元測試 4/4、發布前檢查通過。

## R2 第 1 階段程式：每日備份改寫到 Cloudflare R2（2026-12-01，PR #54，未部署；正式資料未動）

- 新增 supabase/functions/_shared/r2-store.mjs（SigV4，AWS 文件範例兩組簽名一致）、backup-files Edge Function（管理員讀 R2 備份）；store-maintenance 依 R2 secrets 決定寫 R2 或 Supabase，中途切換會補齊、完成前逐檔確認；後台還原先找 Supabase 再找 R2。舊 app-backups 不動，刪除要 Jacky 同意。
- 測試：npm test 510/510（新增 tests/r2-backup.test.mjs 8 項），連跑 5 次通過；其中更早一次出現 2 項失敗未能重現。發布前檢查通過，後台打包已重建。
- 待 Jacky：開 R2、建 bucket 與權杖、在測試專案設 4 個 secrets（步驟見 docs/review/R2-MIGRATION-PLAN.md）；之後 Claude 在測試專案實測。

## 圖片搬到 Cloudflare R2：調查與計畫（2026-12-01，PR #54，只寫計畫；正式站只做唯讀查詢）

- 計畫：docs/review/R2-MIGRATION-PLAN.md。正式 Storage 約 0.56 GB：product-images 250 MB、storefront-thumbnails 63 MB、app-backups 260 MB（商品圖完整第二份＋29 天清單），沒有孤兒檔。每日備份在來源超過 512 MB 時會失敗。
- 三階段：1 備份搬 R2（56%→約 30%）、2 付款截圖直接放 R2＋壓小＋保存天數、3 原圖與縮圖搬 R2。每階段刪 Supabase 舊檔前要 Jacky 同意。待 Jacky：開 R2、決定順序與截圖保存天數。

## 每日 Discord 通知改成只盯圖片流量（Cached Egress），2 行（2026-12-01，PR #54，草稿未合併；正式資料未動）

- 依 Jacky 指定：第一行 ✅ 圖片流量正常／⚠️ 圖片流量偏高；第二行「圖片流量（估）：本月約 X GB / 5 GB（Y%）」，Y ≥ 80% 才 ⚠️。估算＝昨日公開圖片請求次數 × 平均圖片大小（預設 389 KB，可用 GitHub 變數 USAGE_AVG_IMAGE_KB 改）× 本月天數。資料庫、Edge Function、一般流量、API 請求、舊專案都拿掉；程式只剩記錄查詢一個 endpoint。
- 臨時 push 觸發仍維持已移除（84657cf 起），測試也檢查 workflow 沒有 push 觸發。
- 測試：npm test、發布前檢查。新格式尚未實跑（排程要等合併到 main）。

## 每日額度 Discord 通知改成 4 行（2026-12-01，PR #54，草稿未合併；正式資料未動）

- 依 Jacky 指定只送 4 行：狀態（✅ 用量正常／⚠️ 有項目超過 80%：哪項）、資料庫：正式 %｜測試 %、流量 %（本月估）、Edge Function %（本月估）；超過 80% 的項目後面加 ⚠️，讀不到寫「讀不到」，詳細原因只寫在執行紀錄。其他說明行、舊專案行、儲存空間提醒都拿掉。臨時 push 觸發已移除（84657cf），這次沒有再加。
- 測試：npm test 502/502、發布前檢查通過。尚未實跑新格式（排程要等合併到 main）。

## 每日額度通知加入資料庫磁碟用量、舊專案顯示已暫停（2026-12-01，PR #54，草稿未合併；正式資料未動）

- Jacky 重建權杖，多加 Disk Config：Read（不給 Database：Read）。報表新增每個專案的「資料庫磁碟用量（接近資料庫大小）」：GET /v1/projects/{ref}/config/disk/util 的 fs_used_bytes，對 500 MB 算 %，80% 以上 ⚠️。儲存空間不顯示，訊息最後一行固定「儲存空間請每週看 Usage 頁」。
- 專案：正式 wu-jacky-pokemon-prod（wlrwlqchlxehlvkyesnj）、測試 wujacky-staging；已暫停的舊專案 WuJackyPokemonGo（uhwhhdtwtzmuodvltijw）讀不到時只寫「舊專案：已暫停」，不算失敗、不進合計。
- 第一次實跑（12/01 19:31 台灣，push 觸發，run 46637270632）：成功、紀錄顯示「已送出 Discord。」；報告日 11/30。正式磁碟 326.3 MB（65.3%）、測試 306.9 MB（61.4%）、Edge Function 96 次、流量估算 48.6 MB/日、舊專案已暫停。push 觸發已在下一個提交移除。
- 注意：測試專案幾乎沒資料卻用了約 307 MB，表示磁碟用量含約 300 MB 的系統基本占用（Postgres 系統檔、交易記錄），比實際資料庫大小高很多；80% 警告（400 MB）可能在資料庫還遠低於 500 MB 時就出現。
- 測試：npm test 502/502、發布前檢查通過。

## 每日額度通知改用 Logs＋Usage analytics；備份檔 11/27 原因（2026-12-01，PR #54，草稿未合併；正式資料未動）

- Jacky 已設定 GitHub secrets SUPABASE_USAGE_TOKEN（Logs Read＋Usage analytics Read，約 2027-03-01 到期）與 DISCORD_USAGE_WEBHOOK。報表改為：記錄查詢（Edge Function 呼叫、流量估算、公開圖片請求）＋ usage.api-counts（REST/Auth/Storage/Realtime 請求次數），正式＋測試合計。Supabase API 規格確認 Usage analytics 只有請求次數；資料庫大小、儲存空間需 Disk Config Read 或 Database Read，訊息會註明，未要求更大權限。
- workflow_dispatch 無法在 PR 分支觸發：GitHub 只認得 main 上的 workflow 檔（目前未登記），待 Jacky 決定。
- 備份檔 generated_at 停在 11/27 是設計如此：generated_at＝商品資料最後變動時間，checked_at＝最後確認時間。main 上 checked_at 為 12/01 04:36Z；12/01 07:18Z 排程（Supabase 恢復後）讀到即時資料、內容相同，故只記「unchanged」。另：排程設每 30 分鐘，GitHub 實際每天只跑 2–4 次。

## Supabase 免費額度保障：每日用量 Discord 通知＋讀不到時的備份提示（2026-12-01，PR #54，草稿未合併；正式專案資料與設定未動）

- 每日額度通知：.github/workflows/supabase-usage-report.yml（每天台北 09:00）＋ scripts/supabase-usage-report.mjs。只讀：Management API 唯讀查詢（資料庫大小、儲存空間）與記錄查詢（昨日 Edge Function 呼叫、流量）。Supabase 沒有公開的用量頁 API，流量是估算並在訊息註明；80% 以上標 ⚠️。Secrets：SUPABASE_USAGE_TOKEN（限定權限權杖：Database Read＋Logs Read）、DISCORD_USAGE_WEBHOOK，由 Jacky 自己設定（步驟 docs/review/USAGE-REPORT.md）；沒有 webhook 只顯示不送出。GitHub 排程只在 main 上執行，合併前不會跑。
- 測試專案實測：兩句查詢都在 wujacky-staging 實際跑過；用實際數字乾跑訊息（未送 Discord）。單元測試 8 項（百分比、80% 警告、時間範圍、權杖只送 Supabase 且不出現在輸出、沒 webhook 不送、讀不到時仍回報缺什麼、webhook 格式、排程時間）。
- 讀不到 Supabase 時：商店頁原本就會改讀 data/catalog-snapshot.json；這次把提示改成「目前暫停下單，請用 LINE 聯絡。現在顯示的是備份商品資料（日期 24 小時制），價格與庫存以 LINE 確認為準。」，並在頁首下方加醒目橫幅與官方 LINE 按鈕（原本提示在清單上方、要往下捲才看得到）。自助下單頁讀不到時顯示「目前暫停自助下單，請先透過官方 LINE 洽購」且隱藏表單。scripts/catalog-fallback-check.cjs 以 iPhone 13 實測 402／逾時／500／斷線＋英文＋下單頁 6/6。
- 測試：npm test 502/502、check-site、下單頁驗收 24/24、後台驗收 8/8。
- 注意：data/catalog-snapshot.json 的 generated_at 仍是 11/27（每 30 分鐘的備份排程在 main 上跑，Supabase 恢復後應會更新，待確認）。

## 測試專案：後台「開啟訂單」詳情可用（2026-12-01，PR #54，草稿未合併；正式專案完全未碰，連只讀也沒有）

- 新增 supabase/review/staging-admin-orders.sql（測試專用替身，依前端用法寫）：補後台讀取需要的欄位與關聯、purchase_batches／order_payments 兩張表、管理員可讀的 RLS；admin_store_operation 只實作自助下單用得到的 transition_order（→待付款／已收款／取消）、record_payment（收款）、complete_order，同一個 request id 重送只執行一次。看截圖與「已開專屬賣場」沿用 admin_checkout。已套到 wujacky-staging，函式雜湊與本機一致。
- 實測（真後台 admin.html 連測試專案、iPhone 13 390 寬）：看付款截圖（5 分鐘連結）、8591 開賣場 NT$372 與 LINE 訊息、LINE Pay 訂單取消、轉帳訂單 待付款→記錄收款→標記待交付→完成交付扣庫存（全新訂單從頭跑兩次都通過）；只連到測試專案。本機 tests/staging-admin-orders.test.mjs 7 項（含非管理員／未登入不能操作也讀不到、重送安全、過期頁面、超收、退款不支援）。
- 實測找到並修正 2 個正式站也會有的前端問題：①按「標記待人工交付」後重新開啟訂單用的是舊清單，看不到「完成交付」按鈕（cloud-admin.mjs 傳 openOrder 時吃掉 fresh 參數）；②前一個動作還在背景更新時按下新的送出會被默默忽略，現在會顯示「上一個動作還在處理中…」。
- 測試：npm test 492/492、check-site、下單頁驗收 24/24、後台驗收 8/8、真實後台實測。臨時管理員已刪除；測試專案留 11 筆假訂單。
- 尚缺：其他後台功能（退款、更正費用、退回入庫、採購、報表）在測試專案仍不能用；Turnstile、Discord、真實註冊、經由函式下單與上傳截圖仍待 Jacky 填設定。

## 自助下單：8591 官方算法＋測試專案實際驗收（2026-12-01，PR #54，草稿未合併；正式專案未動）

- 8591 手續費改為官方計算機算法：P = max(小計 + 最低手續費, floor(小計 ÷ 0.94))，手續費 = P − 小計；比例 6%、最低 6 元都在後台設定並存進訂單。官方實測值 110→117、120→127、350→372、5000→5319，另 80→86、94→100 都進測試。
- 測試專案 wujacky-staging（qhebuuydevjgpjhqeoxm）已套用：staging-base、self-checkout（分 3 段，28 個函式與 repo 雜湊逐一相同）、staging-extra（公開商品目錄、管理員檢查、其餘表全開 RLS、假商品與假付款設定）、cron、staging-discord（只處理通知的測試版，正式 maintenance.sql 寫死正式網址所以不能用）。已部署 self-checkout、members、store-maintenance。
- 真實環境測試（scripts/staging-real-check.mjs）24/24：真 Auth 登入、錯密碼被拒、會員 A/B 只讀得到自己的會員資料、改不了別人和密碼旗標、訂單／設定／商品原始表三種身分都讀不到、管理員讀得到；8591 訂單 350→372 且不套 60 分鐘、LINE Pay 讀到 pkft4567；截圖 B／未登入／A 本人都不能列出、取連結、下載，管理員能取 5 分鐘連結，bucket 非公開。註冊觸發器在真 Auth 建立會員資料。函式擋未知來源 403、store-maintenance 實際執行 200、錯 token 401。測試帳號已刪除，保留 3 筆假訂單。
- 未測：真實註冊表單（需 Jacky 關 Confirm email）、Turnstile、經由 Edge Function 的下單／上傳截圖／重設密碼（需 Jacky 填 CHECKOUT_ALLOWED_ORIGINS 等 secrets）、Discord 實際送達（需 webhook）、iPhone 實機。後台「開啟訂單」詳情在測試專案不能用（依賴正式站未進 repo 的訂單系統）。

## 自助下單：8591 手續費與會員編號位數提醒（2026-12-01，PR #54，草稿未合併、未部署）

- 8591 手續費 6% 由客人負擔：刊登金額 P = round(小計 ÷ 0.94)，若 P − round(P × 6%) < 小計再 +1（前端與伺服器同一套整數算法）；350 → 372、手續費 22（8591 官方計算機實測）。比例在後台「自助下單設定」可改（預設 6，0–29.99），下單時連同金額存進訂單，改設定不影響舊單；訂單總額仍是商品小計，其他付款方式不變。
- 下單頁（選 8591 時）、送出後訊息、我的訂單、後台詳情、Discord 新訂單、開賣場的 LINE 訊息都顯示商品小計／8591 手續費／8591 應付金額；開賣場對話框標示「8591 開立金額」。
- 會員編號：伺服器仍 1–12 位數字；6–7 位直接送出，其他位數跳中英提醒，客人按「確認無誤，送出」才送；後台清單與詳情標示「編號位數異常，請核對」。
- 修正：後台訂單詳情在 320 px 時欄位被擠成直條，窄螢幕改為上下排列並加入寬度檢查。
- 測試：npm test、check-site、下單頁驗收 24/24、後台驗收 8/8；320／390 截圖。尚缺：真實 Supabase、iPhone 實機、Discord 實際送達、在 8591 實際開立同金額賣場核對。

## 自助下單：8591 專屬賣場與 LINE Pay 朋友代收（2026-12-01，PR #54 提交 f6ff30f，草稿未合併、未部署）

- 8591：會員編號必填且只收數字；不顯示銀行資料、不需截圖、不套 60 分鐘取消；後台按「已開專屬賣場」後保留 24 小時、逾時自動取消；客人狀態同步，後台跳出可複製的中英 LINE 訊息；Discord 與後台顯示 8591 編號；後台有「開放 8591」開關（預設關）。
- LINE Pay：代收人 LINE ID／名稱改為後台設定（預設 pkft4567／威），選擇時顯示說明；保留 60 分鐘、截圖必附。
- 修正：後台設定「開放 8591」與「開放自助下單」欄位同名造成無法儲存（新驗收抓到）；驗收腳本登入前未等假驗證完成的時序問題。
- 測試：npm test 479/479、check-site、下單頁本機驗收 24/24（連跑 3 次）、後台本機驗收 7/7；手機 320／390 截圖。尚缺：真實 Supabase、iPhone 實機、Discord 實際送達、8591 真實會員編號長度確認。
- 12/01 Jacky 驗收通過並決定：條款第 4 點中英改為含 8591 規則（版本維持 2026-12-01）；英文第 2、5、7 條修正；8591 開關預設關、LINE Pay 隨自助下單開放；8591 待開賣場不自動取消，超過 12 小時發 Discord 提醒（訂單編號、LINE 名稱、已等候時數），之後每 12 小時最多一次；會員編號維持 1–12 位數字。

## 自助下單 v2 驗收補充（2026-12-01，PR #54，草稿未合併、未部署）

- 使用者驗收第 3–5 批（本機假資料）。決定：付款截圖先永久保存、不自動刪除（保留 delete_after 欄位）；舊的暫停專案不動；英文條款由使用者自行核對；Turnstile 用只限預覽網域的免費金鑰，由使用者自建自填；預覽站等額度重置後由使用者依 PREVIEW.md 開。上正式站每一步另外同意。
- 從此 PROGRESS.md 只更新在 PR #54 分支 self-checkout/20261201；claude/dreamy-hopper-yep9w6 不再使用。
- Supabase 專案：uhwhhdtwtzmuodvltijw「WuJackyPokemonGo」（10/01 建立，已暫停）；wlrwlqchlxehlvkyesnj 名稱為「wu-jacky-pokemon-staging」（10/18 建立）但實際是正式站資料庫；qhebuuydevjgpjhqeoxm「wujacky-staging」（11/30 建立）是新的測試專案。三者是不同專案。
- 排程「客服備份確認時間自動更新」（每 2 小時，會推送 main）因新規則「只推 PR #54」先停用，未刪除；是否恢復由使用者決定。
- 新測試：會員 A 的付款截圖，會員 B、未登入者、A 本人都讀不到，只有管理員可讀（放寬存取規則時測試會失敗）；截圖檔名預設為隨機 UUID，不含原始檔名。
- PREVIEW.md：iPhone 清單加「320 px 按鈕文字完整」「海外付款只能聯繫 LINE、送不出訂單」；Discord 兩個開關與 Vault 位置寫清楚。

## 自助下單 v2 第 3–5 批（2026-12-01，PR #54 提交 5e609d9，草稿未合併、未部署）

- 第 3 批付款截圖與 Discord：回報必附 1–3 張截圖（伺服器依檔頭判斷 JPG／PNG／WebP，HEIC 由手機先轉 JPG，每張 ≤5 MB），先確認訂單本人才上傳到私有 bucket payment-proofs，管理員用 5 分鐘簽名網址查看；Discord 新訂單／付款回報通知（預設關，不含 Email、查詢碼、帳號、截圖），沿用 store-maintenance＋Vault webhook（正式站的 store-maintenance 日後要重新部署，須同意）。
- 第 4 批後台：自助下單設定（付款方式、Turnstile、上線檢查清單）、訂單清單（狀態篩選、計數、以訂單編號／LINE 名稱／LINE ID／Email 搜尋）、訂單詳情（截圖、聯絡資料、條款同意時間與版本）、會員清單與重設臨時密碼（只顯示一次）。SQL 未套用前顯示「尚未設定」，不影響現有後台。
- 第 5 批環境切換：site-config.mjs 只有 wujackypokemongo.github.io 連正式專案，其他網域一律連測試專案（瀏覽器實測兩種網域各只呼叫對應專案）；staging-config.mjs 移除。docs/review/PREVIEW.md：Cloudflare Pages 預覽設定、測試專案 SQL／Auth／函式／金鑰步驟、iPhone 10 步驗收清單；由 Jacky 自己發布。
- 測試：npm test 467/467、check-site、下單頁本機驗收 22/22、後台本機驗收 6/6。尚缺：真實 Supabase（兩專案仍 402）、真實 Turnstile、Edge Function 部署、iPhone 實機。
- 待 Jacky 決定：英文條款、已暫停舊專案去留、銀行資料、Turnstile 金鑰、截圖保存期限。

## 自助下單 v2 第 2 批：會員（2026-12-01，PR #54 提交 f9f171b，草稿未合併）

- 測試專案 wujacky-staging（qhebuuydevjgpjhqeoxm）已建立、空白、未複製正式資料或金鑰；Auth 與 API 同樣回 402 exceed_cached_egress_quota（額度以組織計）。只做過一次權限預設值探測（建空表、查、刪）。組織另有一個已暫停的舊專案 WuJackyPokemonGo（10/01），未動。
- 第 1 批小修：海外 12 種付款方式收進預設收起的區塊；表單 320／360／390、下單後 320–1280 自動檢查按鈕不截字、不重疊、≥44px。
- 會員：Supabase Auth（Email＋密碼）、customer_accounts（RLS 本人、只能改 LINE ID／名稱／FB）、註冊觸發器、會員可在訪客關閉時下單、我的訂單、會員訂單不需查詢碼、臨時密碼（members Edge Function，僅管理員、只顯示一次、不存不記錄）與強制改密碼、account.html。
- 2-2：正式專案唯讀權限檢查無漏洞（docs/review/AUTHENTICATED-AUDIT.md）；後台恢復非管理員登入時自動登出。
- 測試：npm test 455/455、build、本機驗收 22/22（含會員 5 項）、資料庫 RLS 測試 A 讀不到 B。尚缺：真實 Auth、Turnstile、Edge Function 部署、iPhone 實機（待額度重置）。
- 下一批：第 3 批付款截圖上傳與 Discord 通知。

## 自助下單 v2 第 1 批（2026-12-01，PR #54 提交 547aa15，草稿未合併）

- 依 Grok 轉交「PR #54 修正指令 v2」分 5 批進行。第 1 批完成：聯絡欄位（LINE ID／LINE 名稱／Email 必填、FB 選填）、Email 確認框與 02 唯讀摘要、四種台灣付款方式（資料不齊不開放、海外僅聯繫且伺服器拒絕）、新版七點條款與伺服器記錄同意時間、保留 60 分鐘且逾時真的改為已取消（checkout_expire_due＋選用 pg_cron）、WJ-MMDD-XXXX 隨機編號、回報欄位依付款方式、未來／早於下單兩種時間錯誤、每人未付款上限 2、訪客與客人取消開關（預設關）、限流改 private.checkout_rate、只信任 X-Forwarded-For 最後一段、查詢碼只存 sessionStorage、24 小時制。
- 測試：npm test 440/440、build、diff --check、本機驗收 17/17、原生 PostgreSQL 16 多連線搶購全數符合。fixture 改為比照 Supabase 預設授權＋RLS。
- 使用者決定：不升級 Pro、等額度重置；NT$1 不擋。待決定：是否建立獨立 Supabase 測試專案。
- 下一批：第 2 批會員（Supabase Auth、customer_accounts、我的訂單、authenticated 權限全面檢查）。

## 自助下單第一輪：本機完整驗收（2026-12-01，草稿 PR #54，分支 self-checkout/20261201，未合併）

- 依使用者轉交的兩份交接文件開工；兩份方向一致（沿用 Supabase 骨架、先隔離環境驗收、不碰正式）。文件中 #33／#34「待審」已過時（11/30 已合併）。
- 盤點：前端 checkout.*、審查 SQL、Edge Function 程式皆在 main；正式 DB 無任何 checkout 函式、未部署 self-checkout 函式、無 Supabase 分支（免費方案不能開）。#35 接最新 main 後 421/421。
- 使用者指示：NT$1 不擋（當晚自行補價）。發現既有前端與 SQL 皆只擋 ≤0 元，未改。
- 下單頁改進：應匯金額／銀行代碼／帳號一鍵複製（44px、剪貼簿失敗退回選取）、保留期限旁「剩約 N 分鐘」、未來匯款時間的明確錯誤訊息。
- 新增 scripts/checkout-acceptance.cjs（PGlite＋fixture＋審查 SQL＋假資料、真實 worker、iPhone 13 跑真實 checkout.html，攔截所有正式 Supabase 請求）：14/14 通過，含 320–1280px 版面檢查。
- 帶入 scripts/checkout-race-test.sh（#22）：原生 PostgreSQL 16（以 postgres 使用者於 /var/lib/postgresql/wj-race 暫建、跑完即刪）多連線全數符合預期。
- 尚缺：真實 Supabase 環境（402）、真實 Turnstile、iPhone 實機、Email 通知（未實作，待選寄信服務）。

## 上線前調整（2026-12-01，PR #53 已合併 ae17d92，部署成功）

- 慢速 4G 手機模擬：首頁首屏 1.5 秒、商品目錄與背景圖鑑約 2.7 秒，速度不需調整。
- sitemap.xml 改列首頁、商品目錄、背景圖鑑、世界地圖 × 9 語言共 36 筆（原 18 筆、缺 shop.html 與 map.html）；正式站已確認 36 筆。
- 世界地圖 og／twitter 標題、說明與 meta description 改為世界地圖內容（原為背景收藏圖鑑）；正式站已確認。
- 新增 trf（storefront-locale.mjs）；backgrounds.mjs、backgrounds-map.mjs、activity-feed-ui.mjs 剩餘 22 處樣板字串翻譯改為帶 {參數} 的鍵值並補 7 語言，另補「進行中 {a}・即將開始 {b}」。測試確保三檔不再出現 tr(` 樣板字串，且每個帶參數鍵值皆有 7 語言。npm test 418/418；本機 ja／ko／th／zh／en 三頁無殘留 {n}、無溢出、無 JS 錯誤。
- 仍待使用者：Supabase 恢復（後台、流量統計、客服小幫手穩定）、51 件商品實拍圖、38 張外連背景示意圖。

## 網站公開前檢視與世界地圖標題／翻譯修正（2026-11-30）

- 正式站四頁 390／1440px 檢視：無版面溢出、無破圖（商品頁 4 張為延遲載入的地區桌布）、JS 錯誤僅 Supabase 401／402 與自助下單函式 CORS。商品 222 件中 51 件無實拍圖、23 件無價格；38 張背景示意圖外連 pokexperience.com／assets.dittobase.com。評估「現在大範圍公開」5/10：建議先給現有客人試用，Supabase 恢復並補圖後再宣傳。
- PR #52（已合併 94e29bc，部署成功）：世界地圖分頁標題不再被改為「背景收藏圖鑑」；補 9 個圖鑑／地圖固定文字與 4 個數量文字（款寶可夢、全球特殊背景、樣商品在售中、日期待核對）的日韓越泰印西葡翻譯。npm test 417/417。正式站中／日標題與按鈕文字已確認。
- 未處理：其餘 23 處含數字的動態字串（地圖說明、活動快訊計數等）在 7 種語言仍顯示英文。

## 紫黑實拍圖現況（2026-11-29 查正式 DB）

- 紫黑商品 78 件，49 件已有圖片（47 件為使用者 11/17–11/26 從後台上傳、2 件為 10/29 網站內建 assets/）；29 件無圖（上架 27：WJ-0184、0186–0189、0194、0195、0204、0206、0207、0209、0213–0216、0218、0219、0222、0234–0239、0241、0250、0256；下架 2：WJ-0221、0242）。先前「59 件」為舊數字。
- 使用者決定等 Supabase 恢復後自行從後台上傳補齊，不經聊天室代傳。

## Messenger 私訊無預覽圖：結案（2026-11-29）

- 使用者實測：同一連結在 Messenger 群組有預覽、私訊沒有。正式站 shop.html 預覽設定完整（og:title／description／url／image 1200×630，圖片 200、image/jpeg、約 140 KB），以 Facebook 爬蟲 User-Agent 取得正常。判定為 Messenger 私訊端對端加密由手機端產生預覽的限制，網站端無需修改。
- #28（LINE Worker 規則回覆）經使用者授權由 Claude 判斷：暫不合併、保留 PR；現行 Grok Worker 運作正常，合併只增加兩套設計並存的混淆。

## 網站畫面 PR 依序合併：#37、#38、#34（2026-11-29）

- 經使用者同意逐一合併，每個合併前接上最新 main 並重建（衝突皆僅版本戳記／打包檔），發布前檢查與部署皆成功。
- #37（最新上架排序）：測試 408/408；正式站選項存在、預設推薦排序，最新上架前三名與 first_published_at 一致；使用者手機驗收 OK。
- #38（背景圖鑑在售篩選／結果數字／快訊 44px）：測試 411/411；正式站 390px 勾選框在搜尋框下方 44px、「273 張背景卡／部分款式合併顯示」、快訊控制項 44px、勾選後 95 張；使用者手機驗收 OK（含 PR #16 的 iPhone 實機待驗收項目）。
- #34（世界地圖展開活動切換背景）：測試 411/411；正式站 map.html 載入新版 backgrounds.bundle（ha766a8994f）、無 JS 錯誤；使用者手機驗收 OK。
- #33（首頁活動快訊入口與多語文案）：合併 main 時 index.html 保留本分支首頁描述／分享標題，backgrounds.html、map.html 保留 main（#38）的在售篩選位置；測試 411/411，部署成功。正式站 390px 中／英／日首頁皆無 JS 錯誤、無橫向捲動，活動入口顯示「目前 8 個活動進行中／8 events in progress／開催中のイベント 8 件」。待使用者手機驗收。
- #25、#35、#28 已接上最新 main（各自 npm test 432／414／422 全過、發布前檢查通過、重建無差異），未合併。#25、#35 需 Supabase 恢復後在後台驗收並套用 SQL；#28 僅程式碼（未部署 Cloudflare），已確認無金鑰或帳號 ID。

## 合併背景資料 PR #21、#26（2026-11-29）

- 經使用者同意合併。合併前各自接上最新 main 並重建（#26 資料版本改 20261129-national-trust-official-names），背景資料逐筆核對無遺失（#21：本分支 1 筆＋main 10 筆；#26：本分支 9 筆＋main 11 筆；均 285 筆）。npm test #21 402/402、#26 406/406，發布前檢查通過。
- 發布流程（deploy-pages）兩次皆成功（f11e065、9cd94fa）。正式站：資料版本已更新、285 筆；BG-0240 六尾取得途徑已顯示；BG-0164／0177 等改為官方名稱，搜尋舊名「Lyme Park」仍找到「英國國民信託－Lyme」。

## LINE Channel Secret 已重新產生；客服備份確認時間手動更新（2026-11-29）

- 使用者在 LINE Developers 重新發行 Channel Secret，Cloudflare Worker wu-jacky-line 的 LINE_CHANNEL_SECRET 已 Rotate 並 Deploy；LINE Webhook Verify 成功，09:26 測試訊息正常轉給客服小幫手。Channel access token 是否曾外露未確認。
- 小幫手因 catalog-snapshot.json 的 checked_at 停在 11/28 19:25（Supabase 402，排程無法確認）而只擬稿不自動回。以 Supabase 管理連線查正式 DB：products、inventory_balances、inventory_movements、product_images、product_categories 最後異動皆早於 generated_at（11/27 15:04 台北），經使用者同意直接在 main 只更新 checked_at 為 2026-11-29T01:35:31Z（提交 81ed835，商品內容未動）。效期 6 小時，Supabase 恢復前需重複查核更新。
- 排程「客服備份確認時間自動更新」（trig_0185v9Q3hoZGSqRLHdxcoBr7，每 5 小時於 :46 UTC，首次 11/29 13:46 台北）：Supabase 仍被擋時查 DB 無變動才更新 checked_at；有變動則停下回報；Supabase 恢復即自行刪除排程。
- PR #27（先檢查再發布）11/29 經使用者同意合併（486d5f0）：先補四頁改版的檢查（shop.html 版本號、landing 打包檔、四頁資源）與 catalog-snapshot 排程觸發部署，npm test 401/401。使用者已把 Pages Source 改為 GitHub Actions；合併時的自動執行與切換後手動執行（run 46212801003）檢查與部署皆成功。正式站 390px 實測首頁、商品目錄（222 件，備份資料 11/29 09:35）、背景圖鑑、世界地圖皆 200 且無 JS 錯誤。
- 使用者決定不升級 Pro，等免費額度重置；重置日期需到 Supabase Organization → Usage 確認。額度被擋期間後台無法登入，資料修改改由 Claude 經管理連線代改、逐筆經使用者確認。

## 背景圖鑑活動快訊尺寸複查與圖鑑三項優化（2026-11-28）

- 複查 PR #16（11/16 合併）：正式站 390px「活動快訊」捷徑 48px 仍符合；但 #29 改版後的新活動快訊「展開／收起」、分頁、歷史活動僅 40px，#16 規則對新元件無效。
- PR #38（分支 feature/atlas-quick-filters，未合併）：新快訊手機控制項補回 ≥44px；「只看有在售商品的背景」移到搜尋框下方（backgrounds.html、map.html）；結果數改「N 張背景卡」＋有合併時「部分款式合併顯示」；取得條件未確認的卡片加「取得條件待核對」（僅 BG-0072／0276／0277）。npm test 402/402、build 通過；本機 Playwright 390／1440px 實測通過；iPhone 實機待驗收。
- 單隻與套組共用庫存（使用者優化順序第 1 項）：repo 與正式 DB 尚無套組組成或 SKU 對應可交付單位的資料表，需資料庫設計並改正式資料，尚未開始。

## 待辦清單整理與 PR 清理（2026-11-28）

- 依 11/23 待辦清單逐項核對：美觀版已由 #29 合併（之後 #30～#32）、Duolingo 截止已改當地時間（11/24）、首頁輪播已隨 #32 移除、WJ-0163 已換圖（14dc213），均結案。
- #25（CRM 第一段）、#26（National Trust 官方地名）合併最新 main：衝突僅在自動產生的打包檔、版本戳記與資料版本字串，取 main 後重建；#26 資料版本改 20261128-national-trust-official-names。npm test：#25 420/420、#26 403/403，npm run build 通過，admin.html 與 cloud-admin.html 一致；兩分支與 main 已無衝突。未合併。
- 經使用者同意關閉 #20、#23、#17、#18、#11、#6、#1、#8（各留言說明，可重新開啟）。
- #9 由使用者交我決定：功能不在 main，改在新版 shop.html 重做為「最新上架」排序選項、預設仍推薦排序（PR #37，分支 feature/newest-sort-option，npm test 401/401、build 通過；瀏覽器實測未做，待驗收），#9 已關閉。#21、#33、#34 亦已合併最新 main（#34 只有版本戳記衝突；#33 保留本分支首頁描述與分享標題；#21 背景資料自動合併，逐筆核對 285 筆：本分支 BG-0240 與 main 10 筆更新皆保留，資料版本改 20261128-community-day-routes）。npm test：#33 399/399、#34 399/399、#21 400/400，build 通過，五個分支與 main 皆無衝突，未合併。#26 背景資料亦逐筆核對無遺失。
- 仍待：LINE Channel Secret 使用者預計 11/29 重新產生（換完需同步更新 Worker secret）、Supabase 402 額度恢復後觀察增量備份。Supabase 11/28 晚間複查仍 402。

## 每日備份失敗警報（2026-11-28，SQL 已套用、已合併 main）

- 背景：11/21～11/27 每日備份連續失敗，但 Discord 未設定，沒有人收到通知。
- 新增 supabase/production/backup-health.sql：public.backup_health()（security definer、唯讀），只回傳 enabled、today、last_success_day、latest_day、latest_state、latest_error，不含路徑、檔案大小或備份內容；授權 anon／authenticated 執行。使用者同意後已套用（migration backup_health），anon 可執行、實際回傳 last_success_day=null、latest_state=pending。安全顧問對此函式提出「anon 可執行 SECURITY DEFINER」警告，屬刻意公開（僅摘要欄位），與既有 track_* 函式同類。
- scripts/supabase-health.mjs 新增 classifyBackup／probeBackup：最後成功早於昨天（台北日期）→ failing；未啟用 → ok；函式不存在、HTTP 錯誤或 Supabase 異常 → unknown（不警報，避免與 Supabase 警報重複）。
- supabase-health.yml 改為共用 alert 函式，分別管理 supabase-health 與 backup-health 兩種 issue（開立、每 6 小時最多補一則、恢復自動關閉）。
- 下單頁檢查：Supabase 讀不到時 checkout.mjs 已關閉下單並顯示「請先透過官方 LINE 洽購」，不需修改。
- 驗證：npm test 399/399（新增 3 項，含 PGlite 實際執行 SQL：anon 可呼叫、欄位僅 6 個、不外洩 document）；本機實測 Supabase 402 時備份檢查略過；以假 gh 模擬三種情境（持續異常補留言、備份失敗開 issue、備份恢復關 issue）皆符合預期；YAML 與 bash -n 通過。
- 注意：套用 SQL 並合併後，若當時仍無成功備份，會立即開 backup-health issue，直到新版增量備份成功一次為止。

## 自動化與排程總表建立（2026-11-28）

- 新增 docs/AUTOMATIONS.md：彙整 ChatGPT（2 個）、Grok 主管（2 個）、Grok 客服幫手（Worker＋擬回覆流程）、GitHub Actions（4 個）、Supabase（維護、備份、Discord）共 13 項，含負責者、時間、讀寫範圍與去留決定。結論：無刪除項目。
- Grok 主管已改：比價在 Supabase 失敗時改讀 catalog-snapshot.json，部分失敗須明確回報；巡檢遇到開著的 supabase-health issue 不重複回報 Supabase 問題。比價腳本本身未改（決定不改）。
- 待確認：Cloudflare Worker 的實際合併／冷卻規則（20 秒合併 vs 10 分鐘冷卻說法不一）。

## 商品備份加入 checked_at（最後確認時間），修正 6 小時新鮮度誤判（2026-11-28）

- 問題：catalog-snapshot.json 的 generated_at 只在商品變動時更新；商品沒動時即使每 30 分鐘都確認過仍顯示舊時間，LINE 客服小幫手「備份超過 6 小時不自動回」規則會一律轉人工。
- 修改：新增 checked_at＝最後一次與 Supabase 確認一致的時間（scripts/catalog-snapshot-core.mjs）。商品變動時兩者同步更新；未變動時 checked_at 至少每 3 小時才更新一次，避免每 30 分鐘提交。Supabase 讀不到時兩者都不變，因此會自然變舊。網站備份提示改顯示 checked_at（無則用 generated_at）。
- 初值：11/28 19:25（台北）以 SQL 直接核對 products、inventory_balances、inventory_movements、product_images、product_categories 最後異動皆早於 generated_at（11/27 15:04），故 checked_at 設為 2026-11-28T11:25:20Z。
- Grok 已回報完成改讀備份流程（Supabase 失敗→備份；超過 6 小時或無時間→草稿待處理；兩邊都失敗→轉人工），需改用 checked_at 判斷新鮮度。
- 健康警報驗收：手動觸發後已自動開 issue #36；商品備份排程手動執行成功（Supabase 被擋，保留未提交）。
- 驗證：npm test 396/396（新增 2 項）、npm run build、admin.html 與 cloud-admin.html 一致。

## Supabase 健康警報與流量查證（2026-11-28，分支待合併）

- 流量查證（edge_logs content_length，11/27 台北 00:00–24:00）：Storage 快取命中約 307 MB／日來自 store-maintenance（Deno）備份，客人看圖約 4.4 MB／日；證實每日備份是快取流量超標主因（已由增量備份修正並部署）。
- Discord 從未設定：vault 無 wj_discord_webhook、jobs 設定未啟用，近 7 天 6 則系統通知（含 11/21 起備份失敗）均未送達。
- 每日分享頁同步 11/28 18:03 失敗：list-public-thumbnails 讀 storefront_catalog 被 402 擋下即停止，未寫入任何資料；額度恢復後應自行恢復，不需修改。
- 新增 scripts/supabase-health.mjs（讀 1 筆商品；402 或 exceed_*_quota → quota，其他失敗 → down，失敗重試一次）與 .github/workflows/supabase-health.yml（每小時 27 分）：異常時開 GitHub issue（標籤 supabase-health，@ 擁有者），未恢復時每 6 小時最多補一則留言，恢復後自動留言並關閉。
- 驗證：npm test 394/394（新增 4 項 health 測試）；本機實測目前回 quota（402 exceed_cached_egress_quota）；workflow YAML 解析與 issue 步驟 bash -n 通過。GitHub 上實際開／關 issue 尚待合併後驗收。
- 限制：未接 Supabase 帳單用量 API（需 Supabase 存取權杖），因此只能在「被擋或失敗」時警報，不能在用到一半時預警。

## 商品資料備份：改為每 30 分鐘更新，供網站與 LINE 客服小幫手備援（2026-11-28，分支待合併）

- 現況核對：data/catalog-snapshot.json 已存在且已上線（222 件，generated_at 2026-11-27T07:04:59Z），storefront-service 在 Supabase 失敗（含 402）時已會改讀它。查正式 DB：products／inventory_balances 在該時間後 0 筆變動，目前備份內容即為最新。
- 新增 .github/workflows/catalog-snapshot.yml：每小時 13、43 分只跑 scripts/snapshot-catalog.mjs；有變動才提交 main 並請求 Pages 重建；Supabase 讀不到時保留上一份。與 product-shares-sync 共用 concurrency group main-data-writer，避免同時推送 main。預估 Supabase 非快取流量約 0.3 GB／月。
- LINE 客服小幫手（Grok）：建議 Supabase 失敗時改讀 https://wujackypokemongo.github.io/WuJackyPokemonGo/data/catalog-snapshot.json（欄位與 storefront_catalog 相同，外層為 {generated_at, products}），指令由使用者轉交 Grok 修改。
- 驗證：npm test 390/390；本機執行 snapshot 腳本，Supabase 回 402 時兩份備份皆保留不變；workflow YAML 解析通過。排程需合併 main 後才會生效，GitHub 上實際執行仍待驗收。

## Supabase 快取流量超標：每日備份改為增量（2026-11-28，Edge Function 已部署，分支未合併）

**狀態：使用者授權「照你的想法嘗試」後，store-maintenance 已部署為 version 2（verify_jwt 維持 false），部署後取回原始碼與分支內容一致；分支 claude/sharp-planck-l67f0i 未合併 main。未改資料庫、排程與 app_settings。**

- 事故：台灣 11/28 約 07:00 起正式專案 wlrwlqchlxehlvkyesnj 回 402 `exceed_cached_egress_quota`（免費版快取流量 5 GB／月），storefront_catalog 大量被擋，客人與 LINE 客服小幫手讀不到目錄。資料庫 45 MB、Storage 564 MB 未超標。
- 主因（推定，帳單未直接確認）：store-maintenance 每日備份每次都整批下載 product-images＋storefront-thumbnails 約 313 MB，雜湊檔已存在時又再下載一次比對，估每月 9～18 GB。客人看縮圖約 1.2 GB／月；客服小幫手查目錄屬非快取流量，量很小。
- 另發現：11/21 起每日備份全部失敗（REFERENCED_IMAGE_MISSING），因 4 筆 product_images 指向網站內建 assets/products/*，不在 Storage。
- 修改：worker 讀寫 app-backups/index/objects.json（大小＋updated_at＋sha256），未變更且備份副本仍在的檔案直接沿用、不下載；先列出 media/ 判斷副本是否存在，不再為比對而下載；每次最多下載 25 個新／變更檔。assets/ 路徑視為網站內建圖片，不列入 Storage 備份檢查（data-io 還原同步略過）。
- 預估：部署後第一次仍會完整下載一次以建立索引，之後每日只下載新增／變更圖片。
- 補：同一工作在中途存檔前已複製的檔案也寫入索引，避免隔天再下載。
- 驗證：npm ci、npm test 390/390（新增 5 項：沿用不下載、只下載新增／變更並偵測副本遺失、不為比對重新下載、assets/ 不致失敗而真正缺圖仍失敗）、npm run build、git diff --check 通過。
- 待辦：合併 main（repo 與正式 Edge Function 目前只在分支一致）；額度恢復後實際觀察一次排程（索引建立、manifest 完成）；第 2～4 步（縮圖改由 GitHub Pages、catalog.json 快照供網站與客服小幫手備援、流量警報）尚未開始。

## 背景圖鑑每日查核（2026-11-28）

讀取最新main ce5e95c、PROGRESS及實際共用資料來源；正式站backgrounds.json與activity-feed.json均與main一致。官方最新新聞仍為超極巨千面避役，ANA、Champions、Duolingo、熱帶樂園等背景相關規則未見需變更的差異。PokéXperience仍282/282，最新兩張先行圖樣均已於11/27寫入既有BG-0287／0288，未見新增背景或人孔蓋圖樣，不重建。

補齊今日皮可西既有活動卡的官方資訊：主對戰11/28各地14:00–17:00不變；加入皮可西與限時調查巨金怪（均未公告背景）、最多6張免費入場券、遠距參與與背景資格待確認。全球挑戰與每日遠距額度20採PST11/27 17:00–11/28 20:00（台灣11/28 09:00–11/29 12:00）；挑戰解鎖加成另為PST11/30 12:00–12/13 12:00（台灣12/1 04:00–12/14 04:00），不混入主活動開始／結束時刻。官方未給限時調查精確截止時刻，不自行補填。以官方現行頁取代舊來源連結：https://pokemongo.com/news/clefable-super-mega-raid-day-2026 。首頁活動資料依既有build同步產生，未另建活動或背景。

08:00台灣主活動仍即將開始，既有狀態程式於14:00轉進行中、17:00轉歷史；其他活動狀態無變動。群馬BG-0285仍未取得「實際入手＋正確推出日」兩者俱全的可核實證據，維持即將推出、日期空白，不另發通知。未重開其他專項，未更改商品、庫存、售價或既有285筆背景資料。

驗證：npm ci、385/385測試、npm run build通過；另以台灣08:00／14:00／17:00核對主活動狀態界線。背景285筆及活動46筆不變，共用活動資料重新產生；正式站發布後另驗證中英文與首頁同步。

## 背景圖鑑每日查核（2026-11-27）

先核對main 77d902c、PROGRESS與實際資料來源，正式站backgrounds.json和首頁activity-feed.json均與main一致。保留既有暗黑蒼穹豆豆鴿、妙喵及新版活動區／地圖修正，未重做其他專項。

PokéXperience本日282/282，較昨日新增pokemonjetblue、pokemon_champions兩張可辨識的先行圖樣；藍色飛機為ANA彩繪機與藍天雲海，Champions為室內對戰場。與官方資格及Serebii同名條目交叉核對後，補入既有BG-0287／BG-0288，不新增編號、不改為已推出；標catalogued-preview，公開取得說明及活動待確認區均註明名錄先行素材不等於實際發放。BG-0287直接遭遇仍僅傑尼龜，卡咪龜／水箭龜另列依現行規則推定進化繼承，與PokéXperience三款名單相符。BG-0288仍14直接＋6進化，與來源20款相符；背景遠距資格均待確認。來源：https://pokexperience.com/backgrounds/ 、https://www.serebii.net/pokemongo/backgrounds.shtml 及既有官方活動頁。

官方新公告超極巨千面避役極巨對戰日，更新原season-25-2026-12-05卡片（不重建）：12/5當地14:00–17:00，超極巨千面避役及異色首次登場，六星對戰；粒子探索加成00:00–17:00另註，不把主活動提早到午夜。遠距團體戰額度10→20為PST12/4 16:00至12/5 20:00，換算台灣12/5 08:00至12/6 12:00；此額度不直接視為本次極巨對戰遠距資格確認。公告未列背景，僅更新活動，不新增背景條目。來源：https://pokemongo.com/news/gigantamax-inteleon-max-battle-day-2026 。首頁精簡活動資料依既有build重新產生，同步圖鑑。

群馬BG-0285未見新的可核實實際入手與正確推出日兩者俱全證據，仍即將推出、日期空白；旅行原文仍無推出日期，賣場文字亦不當作實證。未見新的人孔蓋先行圖樣；其他官方背景公告未發現需另改的資格或時間。285筆圖鑑與46筆活動總數不變；商品、庫存與售價未更動。發布後正式站驗證見當日回報。

驗證：npm ci、382/382測試、npm run build、git diff --check通過；admin.html與cloud-admin.html相同。兩張PokéXperience先行圖樣已實際檢視，亦與Serebii的locationcard/th/pokemonjetblue.jpg及pokemonchampions.jpg逐圖比對一致。未將名錄預定日期改成已發放證據。

## 首頁、活動快訊、九大地區、背景地圖與大圖瀏覽：已合併上線，部分已被後續改版取代（2026-11-23 試作，11/29 結案整理）

**狀態（11/29 結案整理）：程式碼已上線，結案待使用者 iPhone 實機驗收。** 經 PR #29（c39e8fa，11/26）合併 main 並部署；之後 PR #30（2892d75）改回原品牌配色、PR #31（77d902c）改為銷售優先首頁與原黃色系、PR #32（0696578）改為影片首頁與四個獨立頁面。11/29 核對 main 與正式站：
- 仍保留上線：背景圖鑑的活動快訊（原地展開、分享連結、時間規則）、世界地圖（backgrounds.html 內與獨立 map.html）、大圖瀏覽 bgViewer；Duolingo 截止依各地當地時間（end_local）。
- 已被取代、目前不在任何頁面：首頁頂部快速搜尋、首頁活動區、九大地區縮圖入口與輪播、米黃＋墨綠＋金配色。11/29 更正：site-refresh.css 仍被 index／shop／backgrounds／map 四頁載入、home-refresh.mjs 仍由 storefront.mjs 引用，不可刪；只有 region-carousel.mjs 已無頁面使用，屬清理候選，未刪除。商品搜尋現位於 shop.html。
- 待辦：使用者以 iPhone 驗收正式站背景圖鑑地圖與大圖瀏覽，通過後本節結案。
以下為 11/23 試作當時的紀錄，保留供追溯： 依使用者 11/23 需求做可操作試作；附件草稿只作視覺參考，活動圖兩張未採用。

- 首頁：頂部「搜尋商品」與商品目錄搜尋同步，Enter 跳到結果；手機 390px 搜尋框由 y≈782 移到 y≈282。品牌改為米黃＋墨綠＋金（共用 site-refresh.css，低干擾花紋）。
- 活動快訊（首頁與圖鑑共用 activity-feed-ui.mjs）：收合列顯示小圖、名稱、進行中／即將開始／已結束、日期與地區；點圖片或名稱原地展開（aria-expanded），手機一次一個，收起後標題留在畫面。展開分段：重點、時間、登場寶可夢、背景、取得方式與限制、相關商品、更新時間與來源。活動狀態與「背景已推出／即將推出／待核對／未公布」分開顯示。分享連結 ?event=ID（首頁 index.html、圖鑑 backgrounds.html；已結束活動在圖鑑歷史區展開）。
- 時間：區分各地當地時間／全球固定時刻／只公布日期；加註訪客所在時區時間但保留原時間；倒數旁寫明倒數對象與時區；只有日期者不顯示倒數、不假設午夜。
- 資料：data/activity-feed.json 由 scripts/build-activity-feed.mjs 從 data/backgrounds.json 產生（npm run build；測試檢查同步），沒有另建活動資料。首頁活動圖沿用已連結背景圖，沒有背景者用品牌佔位圖並標「活動圖片待補」。
- 九大地區：預設收合為 9 張小縮圖（約 99KB），點選才載入原圖；手機單張完整原圖輪播（3 秒、手動後停 8 秒、暫停記住、切回分頁不覆蓋暫停）；桌機 9 張完整 3:8 原圖。**與 11/21 決議衝突**：11/21 改為「減少動態效果」仍自動播放；本次依新要求改為減少動態時預設暫停、按播放後記住，待使用者確認。
- 背景圖鑑：圖鑑列表／世界地圖切換，共用搜尋、年份、國家等篩選；地圖標記聚合、點聚合放大、＋／－／全圖、拖曳；地點清單可篩選；城市多款可逐款選；「全球特殊背景」入口。座標表 data/background-locations.json：216 筆對到 144 個城市／縣／場館城鎮代表點，8 筆（彩繪機 3、Car Free Day、GO Lab、Germany Space Center、待確認素材 2）只留列表；數字口徑為「背景紀錄筆數」。地圖底圖取自草稿內 Natural Earth 簡化陸地輪廓（data/world-land.json）。
- 大圖瀏覽：卡片圖片點擊放大，←／→、Esc、手機上一張／下一張與滑動；範圍＝目前篩選結果（地圖則為該城市）；顯示名稱、活動、日期、BG 編號、相關商品；關閉回原卡片與原捲動位置。BG-xxxx 詳情連結不變，詳情可「放大圖片」。
- 狀態保存：圖鑑篩選、檢視、頁數、城市寫入網址；返回上一頁恢復捲動；活動展開與分頁存 sessionStorage。商品狀態每分鐘更新時保留鍵盤焦點。
- 跨日：單元測試以墨西哥城活動（當地 11/08 18:00 結束＝台灣 11/09 08:00）確認台灣 07:30 仍進行中、08:30 已結束。
- 驗證：npm ci、npm test 370/370、npm run build 通過；admin.html 與 cloud-admin.html 未修改且一致（cloud-admin.bundle.js 因共用語系檔重建）。Playwright 本機驗收 55/55（320／390／1440、文字放大、展開收起、分享連結、返回恢復、語言切換、開始前／進行中／結束後、只有日期、地圖聚合與多款、列表地圖筆數一致、全球入口、大圖切換與焦點、零結果、活動與地圖讀取失敗重試、減少動態）。
- 11/24 補：查官方 pokemongo.com/news/duolingo-2026，開始為 JST 11/17 10:00（全球同一時刻），加入、完成課程、領獎三個截止都寫 local time。Duolingo schedule 加 end_local，倒數與訪客時間的截止改依訪客當地 12/31 23:59，開始仍為全球固定時刻；資料版本改 20261124-duolingo-local-deadline。減少動態效果維持預設暫停（使用者同意照建議）。
- 待確認：日韓越泰印西葡語的新增文字暫以英文顯示；地點座標為代表點，非場館精確位置；真實 iPhone 操作未測。

## 背景圖鑑每日查核（2026-11-26）

先核對最新main 93b49b1及正式站JSON一致，保留既有暗黑蒼穹妙喵修正。官方新增Pokémon Champions慶祝活動，新增BG-0288即將推出：12/8 10:00至12/14 20:00各地當地時間，14款團體戰捕獲有機會附特殊背景，另列六款進化繼承。圖樣未公布，不用宣傳圖替代。五星輪替為12/9–15，但背景僅活動期間至12/14；GO通行證領獎至12/16不延長團體戰背景。遠距參與依一般團戰規則標推定，遠距背景資格待確認。沿用原12/8未命名預告的活動ID，升級為圖鑑連動卡片，不重複建立。來源：https://pokemongo.com/news/pokemon-champions-celebration-event-2026 。

熱帶樂園既有卡片補12/1 10:00至12/7 20:00、拳海參登場與團體戰名單；官方未公告背景。另增四期Choose Your Path限時調查活動卡：12/15–21、2027/1/12–18、1/26–2/1、2/16–21，各10:00至20:00當地時間；截止依最初領取時區，獎勵因人而異，不推定背景。來源：https://pokemongo.com/news/tropical-paradise-2026 及 https://pokemongo.com/news/choose-your-path-daydream-destinations-2026 。既有黃昏心願、ANA、Duolingo、年終社群日無需改寫背景資格；活動狀態依既有時間程式計算，歷史保留。

本日PokéXperience成功載入，顯示280/280（與先前356屬來源計數差異，不能據此宣稱刪除76背景），最新仍17Nov Duolingo，群馬圖樣仍既有lc_pokelid_gunma，未見需新增的人孔蓋圖樣。群馬原始旅行紀錄仍未能證實正確推出日期，BG-0285保持即將推出、日期空白，不另發通知。其他專項未重開；商品、庫存與售價未修改。

驗證：npm ci、363/363測試、npm run build、git diff --check通過，admin.html與cloud-admin.html一致。285筆圖鑑＝278已推出＋4即將推出＋3待核對；46筆活動且Champions沿用原活動ID僅出現一次。正式站部署與中英文顯示另於發布後驗證。

## 背景圖鑑每日查核（2026-11-25）

讀取最新 main 與正式站資料，兩者一致。官方新增12月內容更新、12月GO通行證、Daydream Destinations對戰聯盟與付費贈禮公告；未確認新增背景。依官方12月行事曆在既有活動快訊新增四筆獨立預告：12/1–7 Tropical Paradise、12/8–14未公布名稱活動、12/22–28 Winter Holiday、12/29–2027/1/4 New Year’s 2027。僅有日期，時刻、時區、地區、寶可夢、背景及遠距資格明列待確認；不猜午夜或背景圖樣。既有12月社群日、小隕星雨及對戰／孵化日維持原有卡片，不重複新增。來源：https://pokemongo.com/news/monthly-content-update-dec2026 。黃昏時分的心願已依既有日期顯示進行中，巨大足跡主活動維持歷史紀錄。

複核ANA藍色飛機、年終社群日、Duolingo官方頁，背景資格未見需變更的差異。群馬BG-0285仍欠可核實的實際取得及正確推出日期兩者俱全證據；旅遊部落格的領取描述不等於推出日，維持即將推出、日期留空。PokéXperience搜尋版只顯示載入中，瀏覽器導航工具回覆「Browser Use could not read requirements.」，直接讀取亦回403，故本日無法完成即時圖樣比對，不能宣稱沒有新圖樣。未重開其他專項；未修改商品、庫存或價格。發布與驗證結果見當日回報。

## 背景圖鑑每日查核（2026-11-24）

BG-0286 Duolingo 改為已推出。已完整讀取 Reddit 原帖及作者 djgeneral 的回覆，作者明確表示第一頁調查取得附專屬背景的路卡利歐，同頁卡洛斯御三家是一般遭遇；與官方四款背景名單交叉核對。僅確認目前可取得，11/17 保留為任務開始日並在中英日期說明標明不是首次背景發放日；沒有將貼文發布日或查核日填成推出日。原始證據：https://www.reddit.com/r/TheSilphRoad/comments/1y2h4ne/duolingo_timed_research_is_live/ 。

官方最新新聞仍為11/20年終社群日與藍色飛機，玩法與背景資格未見修訂。群馬 BG-0285 仍缺實際取得與正確推出日兩者俱全的證據，維持即將推出、日期留空。巨大足跡主活動已於11/23各地20:00結束，GO Pass領獎至11/25各地20:00；活動區依既有程式移至歷史，背景紀錄保留。沒有新增商品、庫存或售價。

## 背景圖鑑每日查核（2026-11-21）

官方 11/20 新公告新增 BG-0287「ANA藍色寶可夢飛機」：2026/12/11 13:00（日本時間；台灣12:00）至2027/8/31 20:00，在中部國際、能登、廣島、岡山、大阪國際、關西及神戶機場的指定道館參加傑尼龜團體戰，每座道館每日一次；官方確認傑尼龜帶藍色飛機地點背景。遊戲內背景圖樣尚未公布，未拿宣傳飛機圖代替；限時調查是否附背景、遠距參加及遠距取得背景均未公告，保留待確認。

同日官方公布12/12–13年終社群日，改造既有「12月社群日」預告，連回年度背景 BG-0240。補齊14款直接遭遇、當地14:00–17:00野外背景機會、付費特殊調查、田野調查與社群大使報到限時調查；未把09:00–21:00的一般延長遭遇擅自視為背景保證。11/21駒刀小兵社群日於台灣14:00前仍為即將推出，網站依時間自動切換狀態。

PokéXperience仍為356項，最新仍是11/17 Duolingo，尚未收錄藍色飛機圖樣。BG-0285群馬仍缺可追溯的玩家實際領取證據及一致推出日期，維持即將推出、日期留空。本次未新增商品、庫存或售價。

## 背景圖鑑每日查核（2026-11-20）

官方新聞列表未發現 11/17「Pokémon GO × Duolingo」之後的新背景公告或既有公告修訂；PokéXperience 仍為 356 項，最新仍是 Duolingo，未新增圖樣。活動快訊沒有新的開始、結束或時間修訂，Duolingo 與巨大足跡維持進行中，11/21 駒刀小兵社群日維持即將推出。

BG-0285 群馬補入 Pokéらく更新頁：該頁記載 11/13 加入群馬集章並展示背景圖樣，但沒有可追溯的玩家原始領取截圖或影片；同時 PokéXperience 標 10/23、Dittobase 標 11/9，日期仍互相衝突。依專項規則只補來源與查核紀錄，維持即將推出、日期留空，不另發群馬通知。商品、庫存及售價未更動。

## 背景圖鑑每日查核（2026-11-18）

官方 11/17 公告「Pokémon GO × Duolingo」特殊背景，新增 BG-0286。官方直接遭遇為皮卡丘、喵喵、聒噪鳥、路卡利歐；PokéXperience 顯示 6 款，另 2 款依進化繼承規則分列雷丘、貓老大，未把進化款誤寫成直接遭遇。Duolingo 任務已開始，但兌換碼要求在七個不同日期完成課程，11/18 尚未到最早可領取背景遭遇的日期，因此圖鑑標示「即將推出」，活動快訊則依官方時程顯示進行中，待可核實的實際入手紀錄後再改為已推出。

官方最新公告未發現其他需新增或修正的背景；巨大足跡資料維持不變。BG-0285 群馬仍無同時可核實「實際取得」與「正確推出日期」的玩家證據，日期線索也互相衝突，依專項規則維持即將推出、日期留空。商品、庫存及售價未更動。

## 背景圖鑑每日查核（2026-11-17）

官方「巨大足跡 2026」已於各地當地時間 11/16 10:00 開始；活動快訊底層資料由預告改為已開始，名稱移除「預告」，並依 11/15 GO Pass 玩家實拍連回既有暗黑蒼穹 BG-0235，不另建重複背景。官方確認非傳說／非幻之既有極巨化寶可夢在活動極巨對戰捕獲有機會附特殊背景；逐款極巨對戰實證、遠距取得背景及妙喵仍待確認。

PokéXperience 未發現需另建的新圖樣。BG-0285 群馬新增線索稱第一批印章 11/13 實裝，但 Dittobase 標 11/9，且仍缺可核實的背景皮卡丘實際取得畫面；依專項規則維持即將推出、日期留空。商品、庫存及售價未更動。

## 永久商品 SKU WJ-0001：已正式上線（2026-11-16）

已核對 main 的正式賣場與後台都連到 Supabase `wlrwlqchlxehlvkyesnj`（專案名稱雖有 staging）。套用前建立私有 app_saved_backups 完整備份，內含當時 127 件商品；沒有把私密備份提交公開 GitHub。2026-11-16 已執行 Supabase migration `sku_permanent_wj_auto_number_20261116`，127 件正式商品依建立時間和 UUID 配號 WJ-0001～WJ-0127，0 漏編、0 重複。SQL 驗收交易回滾但 PostgreSQL 序列不回滾，已消耗 0128、0129，下一個新商品預計從 WJ-0130 開始，禁止為補洞倒退序列。正式 DB 驗收自動編號、禁止改號、空白 SKU 不清除原號通過，SQL 驗收資料已回滾；另外在交易回滾的模擬中驗證舊備份空 SKU 與還原高編號時不會重複。備份還原的完整 UI 端到端流程仍待實測。

後台 SKU 唯讀，CSV 新商品留空自動配號，單隻與套組各自有唯一編號；前台不顯示，未來自助下單訂單明細才顯示。商品 UUID、商品連結、價格與庫存不變。PR #12 已 squash 合併 main（04cc5eb3），GitHub Actions Store checks #43790684236、Pages #43790683642 均 success；後台唯讀 SKU 與 CSV 防改號程式已部署。正式站直接瀏覽器操作驗收尚待使用者實測；備份還原完整 UI 端到端流程亦待驗收。詳見 docs/SKU-ROLLOUT-2026-11-16.md。

## 客人多平台聯絡方式：已上線（2026-11-08）

依使用者需求，客人資料的單一「聯絡方式」改為多列「平台＋帳號」，可一直新增。預設平台依使用者指定：官方LINE、Messenger、IG、Threads、LINE社群、8591；也可直接輸入其他平台名稱，用過的名稱會出現在建議清單。客人名單可篩「有某平台」的客人，搜尋也比對帳號；匯出CSV改為每個平台一欄。沒有建立客人資料但訂單有填聯絡資料時，顯示為「訂單填寫」。修正其他名稱在名單與CSV重複出現。

SQL：supabase/production/customer-contacts.sql（新增contacts jsonb；舊contact_private內容搬成一列「其他」；觸發器檢查格式：最多20列、平台1–30字、帳號1–200字），使用者同意「套用並部署」後已套用正式資料庫（migration customer_contacts）；查核：contacts為jsonb、觸發器customer_profiles_check已建立、舊touch函式已移除、RLS仍開啟；格式錯誤的寫入被拒絕、正確寫入成功，驗證資料已刪除（剩0筆）。套用前正式表0筆，無舊資料需搬移。已rebase到main最新（含 #4 商品搜尋改進）後合併部署，測試315/315。舊版客人備份（無contacts）還原時自動轉換。分支 feature/customer-contacts-20261108，build通過；手機寬度390px編輯視窗無水平溢出。

## 客人名單（熟客統計）：已上線（2026-11-08）

依使用者需求：後台新增「客人名單」，合併後台訂單（已收款以上：已收款待叫貨、訂購中、已到貨待驗、已完成；扣除已退款金額）與匯入的歷史購買，依客戶代稱統計次數、合計金額、買過什麼、最後購買與距今天數。可篩「2／3／5 次以上」「30／60／90 天沒買」、搜尋客人／別稱／品項，匯出目前名單 CSV（以 ' 開頭避免試算表把 + - = @ 當公式）。客人資料可設其他名稱（例：許醫師併入許大哥）、聯絡方式、備註與「勿發廣告」（使用者決定不做逐一勾選同意；只在客人表示不要時勾，匯出可排除，符合個資法行銷拒絕即停止）。

歷史購買存在新表 customer_history_purchases，不寫入 orders：不扣庫存、不進營收報表。匯入格式「客人,日期,時間,品項,金額,管道,備註」，預覽檢查後才寫入；import_key 防重複匯入，可依批次名稱整批刪除。來源為使用者錄影聊天紀錄，由 Claude 整理匯入檔，使用者確認後再匯入。客人名單與匯入檔不得提交到公開 repo。

使用者2026-11-08同意「套用並部署」。SQL：supabase/production/customer-roster.sql 已套用正式資料庫（migration customer_roster）；查核：兩表RLS開啟、各1條管理員政策、anon無select權限、非管理員登入查詢結果0筆，安全顧問未對新表提出警告。分支 feature/customer-roster-20261108 已合併main並部署。測試 310/310、build 通過；新增 customers-service（含備份還原）（解析、統計、篩選、CSV、批次匯入）與 PGlite 資料庫權限測試。待辦：②每日系統備份（backup-v2／restore-v2）未納入這兩張表；改在客人名單頁提供「備份客人資料」（JSON 下載）與「還原備份」（只補回缺少的資料，以 id／import_key 判斷，不覆寫現有內容），由使用者定期下載保存。若要併入每日備份，需改 normalize_backup、app_backup_data、app_restore_plan 與還原套用函式，並相容舊備份，待使用者決定；③登入後手機實際操作驗收。

## 常設授權（2026-11-06）

使用者授權：查證確認後可直接修改、提交、推送main並部署，不必每次先問。仍維持先查證再寫入、跑測試與build、核對CI／Pages。價格、庫存、銀行資料等使用者才知道的資訊不自行填寫；刪除正式資料或啟用自助下單前仍先說明。


## 第13項最近幾週活動商品補上架：本站部分完成，其餘交GPT（2026-11-06）

逐項核對後台products與前台storefront_catalog，兩邊一致。已上架21件：萬聖節（皮卡丘帽子披肩、禮帽超音蝠、來悲茶贗品／真品分列，圖鑑854）、回歸裝扮（波加曼、隨風球、木木梟、耿鬼、呱呱泡蛙、偶像／硬搖滾皮卡丘）、異色墓仔狗（純色違，照破破舵輪格式不加活動名）、墨西哥背景（耿鬼、夜巡靈、卡拉卡拉、卡拉卡拉LV.1）、墨西哥摔角鷹人、仙台拉普拉斯、FC首爾小火龍。

已直接修正後台首次日期：摔角鷹人11/2→11/3（官方長期集章台灣11/3 08:00開放，與拉普拉斯同）；偶像／硬搖滾皮卡丘補2024/11/16（色違首次於2024曠野地帶福岡推出，原版2021 GO Fest無色違）。

依使用者決定交給GPT處理並視為本站完成：新增馬拉松遮陽帽皮卡丘、小隕星、FC首爾背景噴火龍、波士頓探險帽伊布；補萬聖節6件缺圖（超音蝠、波加曼、隨風球、木木梟、耿鬼、呱呱泡蛙）。

## 背景圖鑑活動快訊改為可收合（2026-11-06）

依使用者需求：活動快訊預設收合，只顯示標題、「進行中／即將推出」數量與最近3個活動的一行摘要，讓下方背景圖鑑為主；右上「展開／收起」切換完整內容，點摘要會展開並捲到該活動。展開狀態以localStorage記住（無法存取時預設收合）。卡片仍全部渲染，只隱藏內容區，分頁與詳情功能不變。手機版活動區高度1488px→254px。賣場首頁無活動區，未變更。

## 補充：活動區新增公告核對（2026-11-06，已完成）

比對pokemongo.com新聞列表（含發布時間）與LeekDuck活動總表。11/05之後新發布的公告只有：皮可西極致超級團體戰日（11/5發布，官方11/28當地14:00–17:00，資料與正式站「即將推出」分頁已正確顯示，官方未列背景獎勵）、墨西哥城曠野地帶週五現場體驗調整（11/6發布，不影響遊戲與背景）、亞太社群聚會（台灣11/5早上發布，無背景）。均無需新增。GO Tour：阿羅拉2027（高雄、洛杉磯2027/2/19–21，全球2/27–28）為9/23預告，僅有日期，待官方公布時間或背景後由每週一週查加入活動區。

## 第07～09項背景查證：已完成並移除待辦（2026-11-06）

**結案。** 可查證部分已完成；需等活動或官方公告的後續改由排程追蹤，不再列為待辦：①倫敦Night Out顫弦蠑螈→11/11 10:17（台灣）排程確認BG-0214；②曼谷集章補給站與未公布圖樣（如巨大足跡2026）→每週一09:43週查，至2027/2/14自動停用；③2026全球曠野地帶BG-0284結案→11/16 10:23排程。墨西哥亡靈節耿鬼場次與遠距資格：活動已結束且官方未說明，依現有證據維持「待確認」標示結案。已上架商品補連結：耿鬼、夜巡靈→BG-0280；卡拉卡拉（含LV.1）→BG-0278；摔角鷹人→BG-0213；拉普拉斯→BG-0212。

**第09項 與蒼響共用背景的新項目：已修正。** 官方長期集章公告寫明拉普拉斯附「Sendai • Tohoku Location Background」、摔角鷹人附「Mexico City Location Background」，與曠野地帶城市背景（含蒼響）同一張。原另列BG-0281／BG-0282屬重複計算，已併入BG-0212／BG-0213並轉向；兩個長期集章活動保留在活動清單並連到合併後背景。墨西哥城背景自11/2即可由摔角鷹人取得，BG-0213改為已推出。同批（長期集章公告）只有仙台、墨西哥城兩地，無漏列；去年長崎電龍亦併在BG-0070，寫法一致。現為282筆、已推出275筆。

**第07項 特殊背景取得資格：**①2025全球曠野：官方（LeekDuck轉載）只列團體戰與極巨對戰捕獲有機會取得，持票調查第5、6階段遭遇未列為背景來源，維持機率標示。②Night Out顫弦蠑螈：洛杉磯高調／低調依Serebii、Dittobase名錄及站長已上架實物確認；官方只明寫團體戰附背景；限時調查須在場館開啟遊戲才發放，無法遠距。倫敦11/10舉行，待活動後依實物確認。③遠距：特殊背景依GO Fest 2024官方視遠距拿不到背景為錯誤並補償，推定可遠距（BG-0284、曠野週）；地點背景在2026曠野地帶官方明寫遠距不提供，Night Out、墨西哥亡靈節官方未說明，維持待確認；曼谷集章須親自到場。

**第08項 近期活動背景資訊：**曼谷：pokemongo.com仍寫地點與日期待公布，寶可夢公司新聞稿確認2027/2/13起centralwOrld一帶開放，本地或跨國到場皆可集章，確切補給站待公告。四色頭髮：Serebii、Dittobase無顏色名稱；新加坡背景圖鑑寫深藍色、商品寫藍色，已加搜尋別名兩種都找得到。墨西哥亡靈節：官方未公布耿鬼固定場次，社群回報19:00–20:00無官方佐證；社群回報遠距不附背景，官方未說明。未公布圖樣：巨大足跡2026仍無圖樣。

**倫敦Night Out顫弦蠑螈（2026-11-12補查）：**11/11排程已查證但推送被拒（repo不在排程授權來源），11/12補做並上線。活動11/10已舉行，BG-0214改為已推出（276筆已推出、即將推出3筆）。高調、低調顫弦蠑螈：Serebii、Dittobase、PokéXperience三份名錄均列倫敦背景，改為reviewed（method_evidence: catalogs）；官方與LeekDuck只明寫團體戰附背景；遊戲內實物截圖未找到；同日站長確認持有倫敦高調、低調實物，兩種形態改為名錄＋站長實物，結案。

**圖鑑後台改為只存改過的欄位（2026-11-16，使用者同意「改」）：**後台存檔時另記「改過的欄位」清單（fields），網站只套用這些欄位，其餘照repo最新資料，避免舊快照蓋掉repo更新。資料庫函式已更新（migration background_override_changed_fields）；既有6筆依存檔當時的repo比對補上清單：BG-0124／0214／0283／0284／0285為關聯商品，BG-0235為中文名稱；關聯商品全數保留。原資料備份於app_settings鍵background_catalog_overrides_backup_20261116（僅管理員可讀）。

**曠野地帶2026全球結案（2026-11-16，本對話排程）：**BG-0284已為已推出（另一視窗先改，筆數已同步）。圖樣原收錄PokéXperience活動前版本（有湖面），與Serebii、Dittobase及站長曠野週極巨雷吉斯奇魯實物背景（天際線＋樹葉、無湖面）不同，改用Dittobase遊戲內圖；13款名單與兩份名錄一致；蒼響、藏瑪然特註明捕獲為百戰勇者形態；持票特殊調查超極巨鋁鋼龍官方明寫附背景；遠距取得官方未說明，維持推定；「曠野週2026新特殊背景」預告已為已推出。

**週查（2026-11-16，本對話排程）：**曼谷集章點官方仍寫待公布，不改；三份名錄最新款為倫敦Night Out，除群馬外皆已收錄；群馬人孔蓋（BG-0285）Serebii、Dittobase已列入（Dittobase標11/9推出），ポケらく仍標未登場、查無玩家實證，維持即將推出並補註記；官方新公告（吊燈靈超級團體戰日、由克等極巨對戰日、曼谷寶可夢中心開幕、TCG 30週年）均無背景或已結束，不收；12/5、12/19時刻只有LeekDuck推測，不加；GO Tour阿羅拉仍只有日期。

## 第05項歷年限定背景完整核對：已完成並移除待辦（2026-11-06）

**結案。** 依使用者2026-11-06逐項決定關閉：①釜山BG-0072、球場BG-0276、夜景BG-0277永久保留為待確認素材，不列入結案條件（owner_retained_pending_ids）；②舊金山BG-0190依Serebii閉幕後四星超級團體戰名單核對22款；另8款（胡地、七夕青鳥、大針蜂、暴鯉龍、化石翼龍、勾魂眼、大嘴娃、差不多娃娃）經使用者提供朋友帳號實物截圖確認（40隻全數帶舊金山背景，與本站40款逐一相符；截圖不公開），40款全部已核對；③全球曠野2025 BG-0238依機率標示結案；④電龍移出長崎人孔蓋BG-0077，列於曠野地帶長崎BG-0070；⑤三隊伍背景的「穿山王 ()」查無任何分享實物，已刪除；⑥群馬人孔蓋BG-0285開放日由使用者另行安排追蹤；⑦Clumber Park BG-0168依使用者確認，目前圖樣為草原與教堂景（打開時顯示），林蔭步道為先前版本列於下方；Serebii、Dittobase仍使用舊的林蔭步道。不要再重開本項；新活動背景依日常增量核對處理。

### 查核紀錄

281筆全查結構：ID不重複（唯一缺號BG-0270已轉向）、日期有效、統計數相符。9筆特殊形態中文名補官方形態名36處（起源／靈獸／攻擊／防禦／速度形態、蓋諾賽克特卡帶），英文名、日期、條件不變。名錄日期文字與本站不同43筆，其中10筆無官方來源者以搜尋查證，本站日期全部正確。BG-0257傳說之路萊希拉姆、捷克羅姆各兩筆完全相同；續查LeekDuck確認是7/6與之後再度登場重複計入，各保留一筆（94→92款）。原日期4筆補1、取得條件9筆補4，未全數補齊：剩BG-0072、0190、0238、0276、0277。外部網站在本工作階段被網路設定擋住，未能下載名錄全文做完整漏列比對。詳見docs/BACKGROUND-FULL-AUDIT-2026-11-06.md。測試259/259、build通過。

同日網路開放後完成三份名錄全文比對：PokéXperience 355素材、Dittobase 263筆、Serebii 274列。新增BG-0283光之祭典2026（已推出）、BG-0284曠野地帶2026全球（即將推出）、BG-0285群馬人孔蓋（即將推出，遊戲內開放日待確認），共284筆、已推出276筆。Clumber Park第二款只見於PokéXperience，不新增。第05項仍未結案：BG-0190、BG-0238取得條件待證據；釜山、球場、夜景待使用者決定；群馬待確認開放日。收據docs/background-source-recheck-2026-11-06.json。

逐筆寶可夢比對：Dittobase 263個詳情頁名單比對261筆，修正後254筆一致。補29個進化款、倫敦Night Out補顫弦蠑螈、合眾黑白版各移除一隻誤列傳說。兩處來源衝突已依使用者決定處理（見上方結案說明）。

## 2026-10-29 一件商品可填多個圖鑑編號

新增products.pokedex_numbers整數陣列，單一pokedex_number保留舊客戶端相容。後台欄位可輸入1,4,7,25或JSON陣列，自動去重、數字排序，允許留空。儲存RPC驗證1～9999、最多100個；公開目錄及預覽傳回dex_numbers，搜尋不依賴別名。CSV新增複數欄位，舊單值欄位相容；未提供時保留原數字。舊版頁面傳回未變動單值時，不抹去完整列表。舊備份缺少新欄位時由normalize_backup補入單值陣列，不覆寫新備份的列表。

依既有商品名單補入大阪萬博4隻、東京蓋章7隻、2024社群日12隻（小火馬兩形態共用77，實際11個編號）、2025曠野6隻、伊布8種進化。其他商品沿用原圖鑑編號。商品編號SKU仍選填且前台隱藏，先前清空的編號未恢復；價格、庫存、首次日期未更動。

multiple-pokedex-numbers.sql已分段套用，儲存／公開讀取／預覽／備份端點皆已查核。237項Node測試及build通過；資料庫回滾測試涵蓋去重排序、清空、不合法值、舊編輯器保護、公開輸出、舊新備份及匿名拒絕，測試商品未保留。

## 2026-10-29 商品編號暫停展示、改為選填

依使用者要求，前台商品卡／詳情、圖鑑相關商品及詢價文字不再顯示SKU。後台新增／編輯表單改為選填；資料庫sku允許NULL，已填值仍維持唯一。既有編號保留，未啟用WJ-0001自動流水號。內部UUID繼續識別商品與庫存、圖鑑、訂單、分享連結。

CSV可省略sku或留空；匯出包含選填product_id以便沒有SKU的既有商品安全更新，更新時保留並核對版本，不以空編號合併商品。舊SKU格式仍相容。optional-product-sku.sql已套用；其接受測試涵蓋多筆空SKU、清空編號、非空唯一、CSV新增／UUID更新、重試及匿名拒絕，測試資料全部rollback。原46筆商品與SKU快照一致。233項Node測試及build通過，管理入口保持一致。未更動價格、庫存、首次日期或啟用自助下單。

## 2026-10-29 巴黎小火龍三款共用商品

依使用者明確確認，BG-0037（GO Fest 2025巴黎重用圖樣）、BG-0062、BG-0063全部連至既有巴黎超級進化小火龍商品001，移除兩款精確識別待確認的過時備註。每張背景各顯示同一件在售商品；沒有複製商品或增加庫存。第17項關聯已勾選完成，其他未完成項保留。

## 2026-10-29 商品格式與背景圖鑑在售數同步

已實作背景卡片、活動合併卡與詳情的在售商品數；以商品ID去重，區分在售、供貨待確認、即將推出，已售罄或數量0不列在售。可供貨但不公開數量仍列在售。「只看有在售商品的背景」採相同規則。頁面可手動更新，前景每60秒、回到分頁時重新取得公開目錄；讀取失敗不沿用舊數字冒充最新狀態。中英文同步，圖鑑商品連結保留選定語言。

東京GO蓋章7隻合併商品已精確對應BG-0137／0138／0139；巴黎小火龍兩款背景仍待辨認，不猜測連結。ESA與大阪萬博已統一的價格說明補英文翻譯，金額保留。230項測試與build通過。本輪未改價格、庫存、日期，未啟用付款、自助下單或選款功能。

後續未完成：首次日期／分類／誤導別名核對、完整款式與商品說明、單隻／套組選項、7筆缺圖與圖片比例、巴黎背景關聯。完整勾選狀態見docs/INVENTORY-FORMAT-CHECKLIST-2026-10-29.md。

## 2026-10-29 官方公告增量核對

保留同日暗黑蒼穹／紫黑修正。新增Dynamax Trails及駒刀小兵社群日的即將推出預告；BG-0240沿用年度圖樣、補未來遭遇，BG-0212／0213補現場背景與集章限制。無圖片預告公開呈現，與278筆圖樣紀錄及已推出計數分開。222項測試通過；未寫入商品、價格、庫存或關閉待確認項。完整報告：docs/BACKGROUND-OFFICIAL-REVIEW-2026-10-29.md。

## 2026-10-28 補齊原四區背景圖鑑髮色

BG-0191～BG-0194 的中英文活動名稱與皮卡丘名稱補上藍綠／粉紅／深藍／紅的爆炸頭髮色，方便卡片、詳情與搜尋辨識；原圖片、日期、取得條件、狀態與商品關聯保留。

## 2026-10-28 泰國曼谷背景素材預覽

依使用者提供 IMG_6781.jpeg 的明確選圖，裁取右側拼圖左上橘色曼谷小圖（原圖座標338,868–461,990，123×122，未重繪或放大），保存至 assets/backgrounds/pokexciting-bangkok-preview.png。將原 additional_announced_events 曼谷預告移入 BG-0279，狀態維持 upcoming，不計入已發放數。中英註明素材預覽非捕獲實拍，實體活動日期不等於背景開放日，關聯已存在的泰國預告商品。

## 2026-10-28 PokéXciting! 髮色與泰國預告

商品 189 補上吉隆坡藍綠、台北粉紅、新加坡藍、馬尼拉紅的爆炸頭髮色與中英搜尋別名；原單區100／四款300與庫存保留。新增 POKEXCITING-TH（8d58e354-cc8c-4e2c-a5dd-3ce744b312df），泰國曼谷橘色款為 published / coming_soon，售價未定、無庫存或圖片推測、不能加入詢價；獨立於四色套組。官方曼谷活動2027/02/13–02/14。兩筆說明新增英文對照。209項測試與build通過。

來源：https://th.portal-pokemon.com/30th/topics/20261026_01/?lang=en 、 https://pokemongo.com/en/news/event-kuala-lumpur-30th-anniversary-2026 、 https://sg.portal-pokemon.com/30th/topics/20260812_01/ 、 https://tw.portal-pokemon.com/30th/topics/20260701_01/?lang=en 、 https://ph.portal-pokemon.com/30th/topics/pokexciting_news0/

## 2026-10-28 已售罄商品展示

已售罄商品卡保留彩色原圖，亮度 88%，深色已售罄標籤；商品卡與詳細頁改為中英文詢問補貨按鈕。預設推薦排序將已售罄排在其他商品後面，價格與名稱排序維持各自排序條件。商品資料與庫存未變更。

## 2026-10-28 商品目錄視覺更新

商品卡放大原圖、完整換行名稱、價格與真實規格標籤；手機兩欄，桌面三欄。商品卡可直接加入既有詢價清單，頁首提供清單入口及加入提示，中英文同步。保留搜尋、分類、排序、商品詳細資料及 LINE 詢價流程。未調整商品資料、價格、庫存或啟用自助下單。

驗證：209 項測試通過，build 成功。手機檢視頁：`docs/catalog-mobile-review.html`（320 / 390 / 430 px，載入實際公開商品）。

# Wu Jacky 背景圖鑑進度

## 目前有效待辦決議：第11～18項（2026-10-28）

本節為使用者最新決議，優先於下方歷史清單。保持原編號，不因移除項目重新編號。

- 第11項釜山煙火：使用者確認已解決，移出待辦，不再反覆追問。此次只更新待辦狀態，不刪除背景圖鑑紀錄。
- 第12項網站統一驗收：保留。手機版、中英文切換、跨語言搜尋、名稱／別名／圖鑑編號搜尋；商品全部上架後統一驗收。
- 第13項商品顯示驗收：保留。大阪萬博四隻合併搜尋、LV.1標籤、多寶可夢商品圖鑑編號。
- 第14項WJ-0001四位數商品編號：保留。自動流水號、永久唯一、前台搜尋、後台顯示及保留既有編號。
- 第15項自助下單：已核實完整待審版存在，符合「草稿完善、只待細節」條件，保留，不合併／啟用正式站。分支feature/self-checkout-review-20261026，提交ee64a04。**2026-11-11更新**：Codex（ChatGPT登入，唯讀）審查庫存保留三項，找到兩個超額保留漏洞並已修正：①同一商品UUID大小寫不同可繞過重複檢查→改為驗證格式後以UUID去重；②匯款回報續期用交易開始時間now()判斷期限且未鎖庫存→續期前依UUID順序鎖庫存、以clock_timestamp()重驗期限並重查可用量。提交cab8c93、80b3b0f（分支最新80b3b0f）；新增測試已確認在舊SQL失敗、新SQL通過，Codex三輪複查（工作階段01a1c882…、01a1c88a…、01a1c88c…）判定兩漏洞已修、測試有效；305/305通過。剩餘：逾期判斷仍以now()計算，長交易可能短暫多算已逾期保留（偏保守，不超賣）；雙連線真實併發未實測（PGlite單連線）。上線前資料清單（銀行、保留時間、件數上限、交付／取消／退款規則、Turnstile、通知、開放範圍）已於11/11交給使用者填寫。已準備選購、購物車、售價／庫存重核、庫存保留、聯絡／備註、銀行轉帳、匯款回報、人工核款及人工交貨。2026/10/28重跑222/222測試、build通過。仍待銀行名稱／代碼／帳號／戶名、保留期限與件數上限、交付／取消退款中英文規則、Turnstile金鑰／來源設定，以及正式環境競爭庫存、完整付款交貨與擁有人手機驗收。30分鐘／24小時／20件均為草案，不是使用者已確認規則。正式資料庫未部署self_checkout RPC，Edge Function未部署，現站仍為詢價。草稿說明：docs/review/SELF-CHECKOUT-REVIEW.md（位於待審分支）。
- 第16項營運／財務儀表板：確認已實作並部署，改列「待實際資料與登入／手機驗收」，不是未開發。正式後台cloud-admin.html及assets/cloud-admin.bundle.js與main逐位元一致。正式Supabase存在admin_business_query、admin_analytics_report及private.business_report，營收／退款、成本／淨利、庫存估值、對帳警示、通路／商品／每日報表、營運待辦、匿名訪客統計已接線。相關本機56/56測試通過。匿名不可呼叫報表；直接報表執行被管理員登入檢查拒絕，未繞過登入或冒稱此次完成實際登入報表驗收。詳細查核見docs/TODO-15-16-STATUS-2026-10-28.md。
- 第17項多語言：2026-11-06 已上線日文、韓文、越南文、泰文（賣場與背景圖鑑；越南文經使用者確認加入，取代原「暫不加入」決議）。瀏覽器自動只選中文／英文，其他語言手動切換。Claude驗收通過，三個小項已修：XXL/XXS分類已翻譯、首頁地區輪播名稱改為各語言、非中文詢價訊息附中文商品名。外國訪客：加入PokeAPI官方日文／韓文寶可夢名（1025隻，pokemon-names.mjs）與國家名稱翻譯（region-names.mjs），賣場與背景圖鑑可用當地語言名稱搜尋，背景詳情顯示當地寶可夢名與國家；泰文、越南文寶可夢名維持英文（無官方資料／遊戲用英文）。2026-11-06再新增印尼文、西班牙文、葡萄牙文（共9種），語言選單前加國旗；三種語言遊戲內寶可夢名皆用英文，只翻介面與國家名稱。德文、法文仍為評估中。
- 2026-11-06 背景連結：GPT 11/5 上架的烈空坐-水墨背景、烈空坐-水墨背景（畫龍點睛）經圖片比對與 GO Fest 2026 Global（BG-0254）及傳說之路（BG-0257）為同一水墨圖樣，兩張皆連結；淚眼蜥-極巨化社群日色背連結社群日 2026（BG-0240）。卡比獸牛仔帽、時裝週阿勃梭魯／泡沫栗鼠無對應特殊背景，不連結。首爾噴火龍、波士頓伊布商品尚未上架。
- 2026-11-06 背景→詢價路徑統計：新增匿名事件 background_product_click（背景詳情點商品）、background_referral（從背景抵達商品）、bg_cart_add、bg_line_click 與全站 line_click；資料庫允許清單已更新（migration analytics_background_funnel_events）。後台「網站統計」改為上方總覽數字＋熱門前五＋背景→詢價路徑，下方折線圖，完整明細收合於「完整點閱明細」。只記每日加總，不追蹤個人。
- 2026-11-06 雙向連結驗收：背景已連結的 52 件商品全部確認上架有效；29 件未連結商品逐一比對，新增卡洛斯御三家 Mega 背景 4 件→BG-0241、維羅博士助手 GO Lab 背景→BG-0145、三隊長背景→BG-0220/0221/0222。其餘（萬聖節裝扮、時裝週、偶像/硬搖滾皮卡丘、洛托姆、墓仔狗、韓服皮卡丘、極巨化拉魯拉絲、孵化日黑眼鱷、牛仔帽卡比獸、2025 歡樂時光伊布）無對應特殊背景。商品詳情新增「出現在這些背景」回查連結（含雲端覆蓋）。三支程式共用 background-data.mjs 的資料版本（修正後台背景編輯讀 10/23 舊快取網址）。
- 2026-11-06 手機體驗：商品列表顯示「目前篩選」並可逐項移除或一鍵清除，分類按商品數排序（最近新庫存固定第一）；手機版商品詳情的數量與「加入詢價清單」固定底部；背景詳情標題列固定頂端並含「複製背景連結」。GPT 負責的商品卡排版、標籤層級與後台批次上架未動。
- 2026-11-07 首次載入加速：手機版地區輪播只先載入目前與下一張（其餘輪到才載），電腦版 9 張並排改為頁面空閒後載入；加 Supabase 預先連線與主程式預先下載。本地慢速 4G 模擬：首次下載 1271KB→713KB、最大畫面元素出現 3.1 秒→1.3 秒、第一張商品卡 4.7→3.8 秒。待 GPT 補完全部商品圖片後，再做一次縮圖瘦身（新上傳圖片目前仍是原檔）。
- 2026-11-07 訪客來源統計（海外導流第 11 項）：連結加 ?src=threads／reddit／discord／facebook／instagram／line／x／youtube 即分開計算；沒加標記時依來源網站自動判斷（Reddit 等常隱藏來源，建議都加）。同一來源每次瀏覽只算一次。2026-11-07 補：從背景分享頁進來但判斷不出平台時，自動記為「分享連結（平台不明）」，不需手動加標記（migration analytics_source_share）。資料庫 migration analytics_source_visits；後台「網站統計」新增「訪客來源」表（到背景圖鑑／到庫存網站）。
- 2026-11-07 背景分享頁（海外導流第 12 項）：scripts/build-share-pages.mjs 為每張背景產生 bg/BG-xxxx.html（285 頁，含 3 個舊編號轉址），預覽顯示該背景圖片、英文名稱、日期、適用寶可夢數與取得方式，點入後轉到圖鑑詳情並保留 ?lang、?src（沒有 src 時依來源網站判斷）。分享頁設 noindex，不影響搜尋排名。背景詳情「複製背景連結」改為複製分享頁網址。npm run build 會重新產生；新增背景後要跑 build，否則測試會提示缺頁。
- 2026-11-07 英文貼文草稿（海外導流第 13 項）：每週一 09:43 排程改名「背景週查＋英文 Threads 貼文草稿」，新增任務四：挑未來 14 天的背景活動寫 500 字元內英文草稿，附 bg/ 分享頁連結（?lang=en&src=threads），只寫草稿不發文、不放商店連結。
- 2026-11-07 A1 庫存顯示修正：「可供貨」但未公開數量的商品（57 件）原本同時顯示「可供貨」與「庫存待確認」，改為「數量請洽詢」；「僅詢價」4 件改顯示「詢問供貨」。圖鑑相關商品列表同步。未改任何後台資料；57 件是否真的有貨由 A2（GPT／使用者）核對。
- 2026-11-09 B1 手機首屏（≤700px）：地區輪播改為 170px 橫幅裁切、品牌字縮小、分類標籤改單排左右滑動。iPhone 13 實測：搜尋框 789→577px 進入第一屏，第一張商品卡 1114→779px。桌面版未動。
- 2026-11-09 B4 搜不到的關鍵字：庫存網站與背景圖鑑搜尋無結果時（停打 0.7／0.9 秒後），記錄正規化後的關鍵字（小寫、40 字內）；含 @、網址、/、7 位以上數字者前後端都會丟棄，避免記到個資。後台「網站統計」新增「搜不到的關鍵字（前 20）」。migration analytics_empty_search_terms。
- 2026-11-10 實測回報五項修正：①詢價清單只在自助下單 config.enabled=true 時才出現「前往結帳」，暫停時只留「複製詢價」與「開啟官方 LINE」；②連寫中文關鍵字可拆兩段比對（櫻花四季鹿、櫻花鹿可找到），零結果時提示用空格分開；③推薦排序把沒圖片的商品排到有圖片商品之後（售罄仍最後）；④庫存↔圖鑑互連網址帶 ?lang=；⑤桌面輪播縮為 250px（搜尋框 812→661px 進首屏），手機分類只露 5 個常用＋「更多分類 +n」可展開。
- 2026-11-10 美觀①②③：①沒有實圖的商品若有連到背景，卡片與詳情改用該背景圖當封面並標「背景示意圖」；沒連背景的改用品牌色佔位圖。平昌冬季慶典 3 件（熱門 1–3 名）連到 BG-0084。②手機詳情底部固定列顯示價格。③語言提示每個瀏覽器只出現一次，10 秒後自動淡出，手機改為單行小字。
- 2026-11-10 GPT 盤點核對：伊布歡樂時光 8 進化套組經圖片比對為繽紛日子背景，連到 BG-0231（修正 11/6 判定為無對應背景）；搜尋加同義詞（世博↔萬博↔Expo、三藩市↔舊金山）。「Pikachu Los Angeles」實測可搜到；BG-0211 已顯示「數量請洽詢」（11/7 A1 已修）。

## CRM（2026-11-10 起）
分工：Claude 改程式／資料庫／後台／排程；GPT 定分類規則、暱稱清單、驗收；使用者決定、提供匯出檔、確認成交。已同意：整理後資料存資料庫（不存私訊原文）；成交須使用者在後台確認，系統只標「疑似」。
- 第一版（C1＋C2）：沿用 customer_profiles，新增 crm_import_batches／crm_identities／crm_inquiries／crm_tags／crm_followups（只有管理員可讀寫）與 admin_crm_import_threads()；migration crm_threads_v1。後台「客人名單」底部新增「Threads 客人（CRM）」：上傳 Threads 匯出 ZIP（瀏覽器端解析，原文不上傳）→ 預覽數量 → 確認匯入 → 核對報告；待追蹤（已處理／略過）；依名稱、寶可夢、關鍵字、標籤搜尋；詢問紀錄與原始對話位置。
- 驗證：真實匯出檔本機完整匯入兩次：1,114 對話＝1,109 客人＋5 群組略過、0 失敗；2,319 筆詢問、22–23 筆待追蹤；第二次 0 新增。瀏覽器 2 秒解析 25MB ZIP。正式資料庫以交易測試後回復。
- 待使用者：登入後台在「客人名單」上傳同一份 ZIP 完成正式匯入。待 GPT：G1 分類規則審修、G2 寶可夢暱稱清單（目前只有約 30% 詢問能辨識商品）。
- 2026-11-10 G2 暱稱清單（GPT 提供，92 行）存為 data/crm-nicknames.txt，匯入時自動載入：較長別名優先；第一欄含「＋」為組合稱呼，只在目錄中同時含所有成員的商品才連結，否則標「目錄無對應，待核對」；「藍狗」「黑白龍」保留原詞標待確認；原句的異色／背景／活動地點／球種／尺寸／等級／極巨化線索另存 cues。真實資料品項辨識 30%→42%，連到商品 30%→36%。重新匯入會刷新既有詢問的品項欄位（migration crm_threads_refresh_recognition），不重複新增。更新清單只要改這個檔案再重新匯入同一份 ZIP。
- 2026-11-11 CRM 已納入「備份客人資料」與還原（批次、身分、詢問、標籤、待追蹤；只補缺少的、不重複）。
- 2026-11-12 C4＋C5 已上線（使用者同意「部署」）：Threads CRM 區新增「營運摘要」（今天／本週／本月：新詢問依類型、新客人、想買客人與其中已成交數、成交金額（後台訂單／匯入歷史分開）、待追蹤與逾期、最常被問商品）與「問過沒買」（近7／30／90天問價／庫存／想買／付款方式，最後一次詢問後到今天無成交；疑似棄單排前；「建立待追蹤」「不用追」寫入crm_followups，source_key＝unconverted:客人:最後詢問日，之後再詢問會重新列出）。成交依據：訂單已收款以上，退款中／部分退款只算保留的實收款；customer_history_purchases；paid_suspected需有時間點，無時間只提示。別名或正規化後主名稱多人共用時不歸戶並提示修正。無資料庫結構變更。Codex三輪審查共11項問題全修，最後判定建議合併；測試335/335。正式資料庫CRM目前0筆，需使用者匯入Threads ZIP後才有內容（12/10 Jacky 決定不匯入，作廢）。原分支feature/crm-insights-20261112。
- 未完成：後台客人頁升級（C3）、匯出（C6）。
- 2026-11-06 自主優化：①分享卡片：賣場與背景圖鑑加 Open Graph／Twitter 大圖卡（assets/og/，1200×630），LINE／FB／Discord 貼連結會顯示品牌預覽圖。②SEO：canonical、9 語言 hreflang、sitemap.xml（18 個網址）；後台維持 noindex。③效能：商品縮圖 69 張轉成 WebP 輕量版（assets/products/opt/，39.9MB→2.8MB），對照表 thumbnail-manifest.mjs 只替換完全相同的 Storage 路徑，新上傳圖片仍走原本雲端網址；上傳器縮圖目標改為 400KB。首頁首次載入 約7MB→約1.6MB（本地量測）。Google Search Console 已用 HTML 檔案驗證擁有權（google207adf49eab3425e.html，必須保留，測試會檢查）；2026-11-06 使用者已在 Sitemap 頁提交 sitemap.xml，狀態成功。
- 第18項18週學習報告：保留，使用者安排2026/10/29（台灣時間）處理；今天不開工，也未另建立提醒排程。
- 第19項個人版舊金山限定背景圖鑑（2026-11-06已整理）：與網站版BG-0190分開，存於docs/personal/san-francisco-wcs2026-personal.md（可勾選持有）及同名.json；不改網站資料。名單40款直接遭遇＋3款進化＝43款，排除拉帝亞斯、拉帝歐斯，逐款與網站版一致。38／40／42已釐清：38＝舊站36款＋飛機兄妹（拉帝亞斯／拉帝歐斯），移除前推算值、原始清單未保存，已作廢；40＝36＋10/28補入化石翼龍、勾魂眼、大嘴娃、差不多娃娃，為基準；42＝PokéXperience標籤數，含3進化、兩款皮卡丘共用一標籤（42−3＋1＝40）。直接遭遇中30款閉幕後團戰的個別條件仍未證實，沿用網站版標示。tests/san-francisco-personal.test.mjs鎖定與網站版一致，255/255通過。

本輪只查核及更新進度文件；未變更正式商品、價格、庫存、銀行資料或啟用自助下單。


## 最新：使用者確認舊金山名單核對完成，接續第10項（2026-10-28）

使用者明確表示「舊金山核對完成 下一步」。待辦第9項的名單核對正式結案，不再反覆列為未完成；此決議不等於每隻閉幕團戰的機率與官方時段均已核實，既有逐隻來源與不確定說明保留。

下一步為第10項BG-0238全球曠野2025。重查確認三個重點款式已存在：暗影克雷色利亞11/15暗影團戰、暗影達克萊伊11/16暗影團戰、超極巨長毛巨魔11/15–16六星極巨對戰。全球調查的個別背景保證仍缺證據，維持待核。官方固定/global頁現為2026活動，不能用來認證2025條件；2025公告與LeekDuck歷史頁分開對照。長崎調查明載地點背景不得套至全球特殊背景。此輪未修改圖鑑資料或商品。

來源：https://pokemongo.com/news/get-ready-for-gowildarea-2025 ；https://leekduck.com/events/pokemon-go-wild-area-2025-global/ ；https://pokemongo.com/gowildarea/nagasaki/gameplay 。


## 最新：舊金山四款缺漏與全名單對照（2026-10-28）

BG-0190補差不多娃娃、化石翼龍、大嘴娃、勾魂眼；依保存的PokéXperience物種快照、現場社群回報與PGT玩家持有清單交叉對照。直接遭遇36→40，進化3不變。保存來源42個名稱包含3款進化、兩款皮卡丘共用一個Pikachu標籤；42−3＋1＝40，完整42標籤逐項映射至43款（40直接＋3進化）並保存收據。玩家自填清單並非已目視的遊戲實物截圖；閉幕超級團戰個別時段／機率／官方條件仍未核實，不標保證，method_status保留unconfirmed，BG-0190待辦保持部分完成。巨鉗螳螂、艾路雷朵、暴飛龍回報互相衝突不補；代歐奇希斯有團戰不代表背景資格。飛機兄妹維持移除。其他背景、商品、庫存未修改。詳見docs/SAN-FRANCISCO-REVIEW-2026-10-28.json。


## 最新：肯泰羅補中文品種（2026-10-28）

依官方繁中名稱補4處中文標示：東京與巴西Arraiá為肯泰羅（帕底亞的樣子・水瀾種），芝加哥為火熾種，哥本哈根為鬥戰種。既有variant_id、背景、活動條件及商品不變。僅補名稱；可依中文品種搜尋。命名來源：https://pokemongo.com/news/stunning-styles-2025?hl=zh_Hant 。


## 最新：待辦6／7／8依使用者玩家證據結案（2026-10-28）

使用者提供對話截圖，內含配飾電擊怪附芝加哥城市背景的實物畫面；玩家文字回報三城市配飾獎勵均保證對應城市背景、各活動每帳號1隻。東京拉普拉斯BG-0136及哥本哈根小火馬BG-0141以「使用者提供玩家回報」結案；未取得兩者個別實物截圖，不升格為官方公告認證。芝加哥電擊怪BG-0140補實物佐證及每帳號數量，保留先前現場報導來源。三者調查獎勵與全球GO Pass隊伍背景分開，不將保證／數量套到一般團戰或其他寶可夢；進化款不是額外獎勵。UI調查區補入已審核拉普拉斯與小火馬，移除進化款過時的「原始款待確認」說明。取得條件待核由7降至5，complete仍false；圖鑑紀錄數277不變。剩餘：BG-0072、BG-0190、BG-0238、BG-0276、BG-0277（釜山／球場／夜景依原決議保留）。私人對話與帳號資訊不發布到網站。


## 最新：第5項背景收錄增量核對（2026-10-28）

接續既有資料，不重做已結案的舊金山飛機兄妹移除、PokéPark關都與芝加哥電擊怪。重新下載Serebii（273個圖片位置，原272）與Dittobase（263個唯一明細連結，原253），新增來源均已映射；本輪找到缺漏1筆並補上 BG-0278：2026亡靈節卡拉卡拉特殊背景，含進化嘎啦嘎啦。全圖鑑277筆，271已推出、3即將推出、3待確認素材；是活動／圖樣紀錄數，不是獨立已發放款數。

官方墨西哥語系公告已核對薰香、小隊挑戰機率背景及限時調查明列背景。Serebii新圖檔名誤寫2029且HTTP404，改用Dittobase實際可下載並目視確認的圖片；不把Serebii夜巡靈標籤直接套入卡拉卡拉特殊背景。10/31起墨西哥城夜巡靈／超極巨耿鬼地點背景、2026光之祭典與2026全球曠野背景存入additional_announced_events，待圖樣確認；該欄是資料層公告清單，現有UI尚不顯示為圖鑑卡片，不計入已發放款數。

PokéXperience僅讀到載入頁，未全量重驗345素材。本輪已完成可讀來源範圍的增量收錄核對，但歷史個別取得條件尚未全部解決，complete保持false。尚待證據7筆：BG-0072、0136、0141、0190、0238、0276、0277；依使用者決議0072／0276／0277保留原狀。沒有新增商品、修改庫存、價格或資料庫。詳見 docs/BACKGROUND-REVIEW-2026-10-28.md 及 docs/background-coverage-review-2026-10-28.json。


## 最新：人工審核決議（2026-10-25）

PokéPark關都皮卡丘依使用者確認移除，保留三神鳥；取得條件待核由8降至7。釜山、球場素材、城市夜景保留原狀；全球曠野2025待稍後處理。東京拉普拉斯與哥本哈根小火馬仍待核；芝加哥電擊怪已收錄且先前已核對，不重複新增。原有舊金山完整名單及38／40／42差異待辦排定2026-10-26續查，飛機兄妹已刪除，不重做。詳見 docs/BACKGROUND-REVIEW-2026-10-25.md 最後決議。


## 最新：手機背景圖鑑雙欄已發布（2026-10-24）

依使用者明確要求，手機700px以下改為一行兩個、圖片在上，中英文名稱完整換行、不使用省略或行數截斷，卡片自動增高；電腦版保留原排版。160/160測試通過，正式站320／390／430px逐一檢查96個名稱皆無截斷、無橫向溢出；英文模式320px亦通過。詳見 docs/mobile-two-column-deployment-2026-10-24.json。


## 最新：已發放背景收錄驗收（2026-10-24）

使用者的本次目標是確認「出過的有沒有都上」，不要求先完成每個形態的日期／取得方式研究。已重新逐項對照PokéXperience345個素材、Serebii272個名錄位置、Dittobase253筆；在這三份來源範圍內，已確認發放背景的整筆缺漏0。269筆已推出紀錄在正式站六頁全數可見，雲端覆寫0；348/348圖片重新下載及解碼成功。數字是紀錄數，不是不重複背景款數。

新增紀錄0、修正顯示2筆：BG-0264完整金色紋樣取代純底圖；BG-0168同筆並列兩份Clumber Park名錄版本，不另計款數。另澄清頁首計數文案。4筆即將推出及3筆待核素材仍分開。收錄驗收已完成，但8筆取得／素材證據研究仍待核，主資料complete維持false。詳細收據見 docs/BACKGROUND-COVERAGE-ACCEPTANCE-2026-10-24.md 與 docs/background-coverage-acceptance-2026-10-24.json。


## 最新：中斷後續查（2026-10-24）

新增0、刪除0、補充2筆，維持276筆。芝加哥隊長電擊怪的城市背景路線，以現場採訪與調查名錄交叉核對；東京拉普拉斯補調查路線，背景保證條件仍未確認。取得條件待核9降至8筆，日期3筆、素材3筆待核，互有重疊，共8筆紀錄。未冒稱全部完成。詳見 docs/BACKGROUND-RESUME-REVIEW-2026-10-24.md。


## 最新：第三輪剩餘證據核對（2026-10-24）

新增0、刪除0、修正16筆，維持276筆。長野實際開始日補為10/1（兩份社群來源交叉核對）；波士頓補延期規則及領取期、標為已推出；逐隻取得方式補正與不確定款式明示；7筆活動地區補齊。目前269筆已推出活動紀錄、4筆即將推出、3筆未確認素材。日期待核3筆、取得條件部分待核9筆、圖樣待核3筆，互有重疊，共9筆。`complete:false`。

測試155/155、build通過。新增詳情見 `docs/BACKGROUND-EVIDENCE-REVIEW-2026-10-24.md` 與逐欄差異 `docs/backgrounds-evidence-review-2026-10-24.json`。發布狀態見 `docs/background-evidence-deployment-2026-10-24.json`。本輪提交02f9634，CI及Pages成功，公開JSON、HTML、bundle逐位元相符。公開RPC：11商品、0覆寫、276合併紀錄、269已推出、4即將推出、3待核、16有效商品關聯、0無效關聯。舊輪次部署與計數為歷史紀錄。

## 前次：第二輪來源圖片整理

最後更新：2026-10-24（第二輪來源圖片整理）

已完成345張來源素材分類及全部圖鑑對照。270筆底稿新增7筆（5筆已確認點陣款、2筆未確認素材）、合併1筆，現為276筆活動／圖樣紀錄；既有266筆含圖片／來源分類更新。不可將素材數直接當作已發放獨立圖樣數。

- 最新報告：`docs/BACKGROUND-IMAGE-AUDIT-2026-10-24.md`
- 本輪完整差異與345張圖檢查：`docs/backgrounds-image-audit-2026-10-24.json`
- 前一輪122筆修正：`docs/BACKGROUND-CATALOG-2026-10-24.md`
- 待核：日期4筆、取得條件9筆、圖樣3筆；清單互有重疊。`complete:false`。
- 測試151/151；build通過。公開RPC核對11商品、0覆寫、276合併紀錄、16有效背景關聯、0無效關聯。
- 圖鑑SHA256：`3d8fb2b687204fb57e91e73849f4d092b99265c4f998892086347ff9b23b614e`。
- 資料提交：`ff64c6435119c65fc911f49885deebb274fa6dfb`；Store checks與Pages部署均成功。公開JSON、參考圖資料、兩份bundle與兩個HTML共6個檔案逐位元比對一致。
- 正式站UI驗證：276／268／5／3統計正確；搜尋遠古復甦顯示6款；BG-0270舊連結開啟巨鍛匠合併紀錄。驗證結果：`docs/background-deployment-2026-10-24.json`。

下一輪只續查最新報告所列待確認證據；不要重做語言、搜尋、手機標籤、登入或圖鑑編輯。歐洲六國小怪商品仍未上架，本輪沒有新增商品、價格或庫存。BG-0270舊連結轉至BG-0261。

## 後續待辦（2026-10-24新增）

- [ ] 自動下單：歷史需求記錄。最新狀態已核實有完整待審分支，尚未啟用；以頁首2026-10-28第15項決議為準。
  - 第一階段：客人選擇商品與數量、填寫聯絡資料，產生訂單編號，保留庫存，由既有後台管理訂單及人工確認付款／交付。
  - 第二階段：串接金流，付款成功更新訂單與扣庫存，未付款逾期釋放保留庫存，避免超賣。
  - 第三階段：依商品交付條件評估自動交付；需好友、星塵或約時間交易的商品保留人工流程。
  - 商品可分別設定直接購買或先詢價；沿用既有商品、庫存、中英文搜尋及後台功能。


## 2026-10-24 Ancients Recovered presentation grouping

Six original Regi records remain unchanged; one expandable activity card, two-column mobile children, contain artwork, original modal/deep links. 187 tests passed. Production browser: 18 CN/EN/dex searches, six modal IDs, 320/390/430px, collapse and year/type filtering passed. Other activities: 44 review options only, no grouping applied. Full report: docs/background-grouping-review.html. Raw data still 276 / released 269.

## 2026-11-20 補回紫黑商品串接
- 11/20 早上群馬查核的提交，曾把 data/backgrounds.json 寫壞，之後「修復」時套回舊版，BG-0235 的 70 個商品關聯和註記被蓋掉（只剩 2 個）。已從 3071683 的版本補回，群馬的新資料保留。
- 提醒：改 data/backgrounds.json 時請先 pull 最新版，改完跑 `npm test`（tests/dark-skies-products-2026-11-19.test.mjs 會擋這種遺失）。

## 2026-11-21 商品頁卡在「正在載入商品…」
- 08:16 的提交（7118d03）放出被截斷的 assets/storefront.bundle.js，語法錯誤導致商品無法載入；08:19 修復提交補回內容，但版本號（依內容計算）跟壞檔相同，手機與快取繼續用壞檔。
- 已加 scripts/storefront-cache-epoch.mjs（需要強制換版本時加 1），並新增 tests/bundles-parse.test.mjs 檢查三個打包檔語法完整。
- 提醒：上傳打包檔後請跑 `npm test`；若線上曾放過壞檔而內容雜湊不變，請把快取版本數字加 1。

## 2026-12-08 搜尋別名上限 30 → 100
- 套組商品別名超過 30 個存不進去；只有前端檢查（DB 無限制），改成最多 100 個、每個最多 100 字。
- 測試：tests/catalog-service.test.mjs 新增 100 個可存、101 個擋下。
- 補：資料庫儲存函式 private.admin_save_catalog_product 也擋 30 個（訊息 Invalid aliases），新增 supabase/production/alias-limit-100.sql 改成 100；正式站試跑（回滾）成功，待 Jacky 同意後套用。

## 2026-12-08 自助下單更明顯（客人反應看不出能自己下單）
- 首頁：主按鈕「🛒 立即線上下單 →」整排；LINE 改白底綠框「有問題？LINE 詢問 ↗」；加「① 選商品 → ② 加入購物車 → ③ 線上付款」與「不用等回覆，24 小時都能下單」。
- 商品目錄：自助結帳開放時，篩選區上方顯示綠框「✅ 可直接線上下單」；說明改成「加入購物車或立即購買，線上付款」。
- 商品卡：能自助結帳的商品，「查看商品」換成黃色「立即購買」（點圖片仍可看商品）；商品頁也有「立即購買」。立即購買＝放進購物車後直接到結帳頁；購物車有需 LINE 確認的品項時改開購物車。
- 底部購物車條：「查看購物車」＋「前往結帳 →」兩顆。
- 9 種語言都有翻譯；客人文字不用「自助下單」（既有測試規定），首頁按鈕用「立即線上下單」。
- 待做：購物車裡舊的「複製購物清單，貼到官方 LINE 與我確認」說明是否收起，待 Jacky 決定。
- 12/08 配色改 C+A（Jacky 選）：立即購買／前往結帳＝金色立體；加入購物車（有立即購買時）＝白底咖啡框；提示框＝米色金邊。
- 12/08 購物車分兩區（Jacky：學 eBay、字太小像老花眼）：「✅ 可以直接結帳」有小計和金色「前往結帳 →」，只結這區；「⚠️ 需要先處理」附原因和一鍵處理（🟠 改成 n／🔴 LINE 詢問補貨／⚪ LINE 詢問）。結帳頁只送可結帳商品，下單後其餘留在購物車，頁首提示「購物車還有 n 件需要先處理…」。底部條「購物車 n 件・可結帳 m 件」。卡片「立即購買＋🛒 加入」並排；庫存 1–2 帳顯示橘色「剩餘 n 帳」。購物車字放大加深；LINE 複製區收成一行「想先問問題？用 LINE 詢問」。待驗收：手機實測結帳頁提示、混合購物車下單後剩下的商品仍在購物車。
- 12/09 補回卡片「查看商品詳情 ›」（Jacky：商品詳情被吃掉）：#141 有立即購買時把「查看商品」按鈕換掉，只剩點圖片能開；現在在兩顆按鈕下方加一行文字連結。同一 PR 手機卡片變矮：價格和庫存同一行、按鈕和連結縮小間距（每張約矮 36px，約 7%）。
- 12/09 客人名單／客人頁精簡（Jacky：有點雜亂）：名單一位一張小卡（名字、次數金額、最後購買＋第一個聯絡方式、最近買的一項），整張點開客人頁，右上「編輯／建資料」；拿掉重複說明。客人頁上方加聯絡方式、也叫、備註、「編輯客人資料」；統計說明收進「數字怎麼算？」；沒有紀錄的類別不顯示按鈕；時間軸拿掉「歷史購買：」前綴。只改畫面，統計邏輯沒動。待驗收：用真實資料看一遍。
- 12/22 後台訂單詳情重排＋提醒（分支 `claude/friendly-cray-admin-orders`，未上線）：打開訂單先看到下一步、金額、客人 LINE（可複製）；對帳區並排應收和回報金額並標出差額；主要按鈕固定在視窗底部，取消訂單另外放；會員、Email、條款、進階工具收進「更多資料」。今日總覽和訂單管理最上方有「現在要處理」（已等多久、超時標紅）。後台開著時每 3 分鐘檢查新訂單和付款回報（頁面看不到或登出就停），可開聲音，分頁標題顯示件數；每張訂單可設「提醒我」（只存在該裝置）。`supabase/review/order-wait-reminders.sql` 是 Discord 補提醒草稿，未執行。測試 `tests/admin-order-focus.test.mjs`。
