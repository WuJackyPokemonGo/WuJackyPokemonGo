# Wu Jacky Pokémon GO｜背景圖鑑每日 08:00 查核、發布與排查手冊

排程名稱「檢查並更新背景圖鑑」，每天台灣時間 08:00（Asia/Taipei），2026-12-02 查閱時已啟用。第 1 節備份排程設定中的完整文字。第 7、8 節是有日期的交接紀錄，下次接手先比對最新 main。這份手冊存放在 docs/BACKGROUND-DAILY-RUNBOOK.md。

## 1. 原始指令

檢查 Pokémon GO 最新官方活動公告及既有公告修訂，並更新我的 Wu Jacky Pokémon GO 網站背景圖鑑（https://wujackypokemongo.github.io/WuJackyPokemonGo/backgrounds.html；GitHub 儲存庫 wujackypokemongo/WuJackyPokemonGo）。先讀取現有網站、最新程式與實際使用的資料來源，避免重複研究、重複建立或覆蓋既有修正。核對新增或變更的背景、適用寶可夢、服裝與形態、活動日期、地區及取得方式，以官方來源優先；不確定資訊不得猜測。將已確認且有差異的資料寫入現有背景圖鑑並依既有發布流程更新網站；已公告但未開始的活動標示即將推出，有疑問的項目保留既有內容並列待確認。同步整理及更新背景圖鑑現有的活動預告區，作為「活動快訊／活動推出區」，依時間顯示即將推出、進行中、已結束；已結束活動移到歷史區或收合，保留背景圖鑑紀錄。若尚無此區，優先改造現有活動預告內容，避免建立重複區塊。每項活動呈現活動名稱、當地起訖日期時間及時區、海外活動另附台灣時間、地區、適用寶可夢與服裝／形態、背景類型、取得條件、遠距參與及遠距取得背景是否適用、官方來源與最後查核日期。區分官方確認、依現行規則推定及待確認，不把未公布背景圖案或遠距資格當成已確認；新公告、時間修訂、開始與結束都要同步更新。中英文顯示跟隨既有語言切換，手機版用精簡活動卡片或可展開詳情呈現，避免長篇文字堆疊。沿用既有分類、排序與中英文格式；僅保留遠古復甦六款合併，其他活動維持獨立。背景圖鑑收錄不等於實際持有存貨：不要新增可購買商品、庫存或售價，不要把待確認項目直接結案。完成後驗證資料及網站顯示，使用繁體中文回報新增、修正、活動狀態變更、待確認、來源連結與更新是否成功；沒有變更則簡短回報無更新。若寫入或發布權限不足，明確回報未更新及具體阻礙，不要宣稱已寫入網站。
每日也比對 PokéXperience（https://pokexperience.com/backgrounds/）的新背景與圖樣，尤其寶可夢人孔蓋系列，並用官方或可靠玩家紀錄交叉核對。若確認是新背景且符合收錄條件，依既有流程同步圖鑑。若只有可核實且可辨識的先行圖樣、遊戲開放尚未證實，依群馬 BG-0285 的既有規則列為「即將推出」，註明來源和待確認，日期留空。每日同時查證群馬人孔蓋背景 BG-0285。只有找到可核實的玩家實際取得證據（如遊戲內截圖、影片或其他可靠的實際入手證據），且查明正確的推出日期後，才將既有 BG-0285 改為「已推出」並填入日期。公告、預定日期、貼文發布日和首次發現日都不能代替這些證據。證據或推出日期不足時，維持「即將推出」、日期留空，後續繼續查證；不另發群馬通知。更新後驗證正式站，並在當日例行回報附上日期與來源一次，後續日常更新停止查證此專項。若證據與日期已確認但無法寫入，回報具體阻礙及來源。略過 Claude 已有排程涵蓋的專項檢查。

## 2. 每日流程

1. 記下台灣查核日期、上次回報和本次起始 main SHA。用乾淨工作目錄取得最新 origin/main；若舊目錄有別人的修改，另開 worktree。先看最近動到圖鑑的提交，再讀 PROGRESS.md、最近的每日紀錄、歷年稽核文件末段及站長結案決議。商品備份的提交也會推進 main。
2. 開正式站中英文背景圖鑑及「活動快訊」。下載正式站 data/backgrounds.json 和 data/activity-feed.json，與起始提交的檔案逐位元組比對。若不同，先查部署版本、Pages 執行結果與快取；保留較新的修正。正式站與 repo 不同步時，不能靠任一份舊檔回填另一份。
3. 讀實際程式與資料。列出背景 ID、待查欄位、活動 ID、現有來源、已知同圖和舊 ID 轉向。確認前台是否套用了後台覆寫。08:30 的第 05 項另管歷年逐欄核對；Claude 已接手的專項讀交接結果即可。
4. 看官方新聞列表、近期活動專頁、玩法及 FAQ。打開昨天查過但仍可能修改的活動原文，對照地區版與卡片。逐項核對物種、造型、場地、時間、票券、取得條件及遠距限制。只有標題、改版日期或宣傳結語改變時，記下實際影響。
5. 開 PokéXperience 的完整載入頁，與前次的索引數、圖樣、檔名、對應物種及日期比對，特別看新增人孔蓋。新索引回查已存在的別名、圖片、其他名錄及原始玩家紀錄。記下看見的是圖樣、名錄說法、遊戲畫面還是捕獲過程。
6. 對每項差異寫清「舊值 → 新值、依據、仍缺什麼」，依第 4 節決定新增背景、更新既有背景／活動、只保留候選或無變更。同一公告可以只改活動快訊。核對開始、每日可玩時段及結束後的歷史顯示。
7. 有已確認的差異才精準修改來源資料，依第 5 節重建衍生檔，依第 6 節測試、提交、部署及驗收。若程式依既有時間正確換區，直接驗證結果即可；單純經過一天不必重存全部卡片。
8. 以繁中逐項列「新增、修正、活動狀態、待確認、來源、發布結果」。有實際變更就列 BG／活動名稱、前後差異及可開啟的連結。無資料變更可簡報「無更新」及必要的狀態轉換；有來源讀不到則說明漏查範圍。寫入、部署、正式站驗收三者分開回報。

## 3. 來源清單與無法讀取時的處理

| 入口或紀錄 | 實際用途 |
| --- | --- |
| https://github.com/WuJackyPokemonGo/WuJackyPokemonGo/tree/main ｜ https://github.com/WuJackyPokemonGo/WuJackyPokemonGo/commits/main/ ｜ https://github.com/WuJackyPokemonGo/WuJackyPokemonGo/actions | 取得目前版本、變更者已做的修正及部署結果。讀 docs/AUTOMATIONS.md、docs/BACKGROUND-DAILY-2026-12-01.md、docs/BACKGROUND-AUDIT-REMAINING-2026-11-12.md，留意同檔後段的後續收據。 |
| https://wujackypokemongo.github.io/WuJackyPokemonGo/backgrounds.html?lang=zh ｜ https://wujackypokemongo.github.io/WuJackyPokemonGo/backgrounds.html?lang=en | 驗公開顯示。相同站址下的 data/backgrounds.json、data/activity-feed.json 是正式資料；受影響時另查 data/background-locations.json、bg/BG-xxxx.html。 |
| https://pokemongo.com/news?hl=en ｜ https://pokemongo.com/zh-Hant/news | 每日查新公告，再回到活動專頁、玩法和 FAQ 核對修訂。台灣用語以繁中版核對；日本、韓國、墨西哥等地區活動另讀當地原文。有落差就保留雙方出處和受影響欄位。未收到新標題仍可能有正文修訂。 |
| https://pokemongo.com/news/pikachus-indonesia-journey-2026 ｜ https://pokemongo.com/news/pokemon-champions-celebration-event-2026 ｜ https://pokemongo.com/news/2026_ana_blue ｜ https://pokemongo.com/news/clone-special-raid-day-2026 | 近期逐欄範例。依序核對現場限定物種、背景團戰與通行證領獎期限、指定機場與獎勵、主對戰與固定遠距額度時窗。 |
| https://pokemongo.com/ja/news/pokelid_full ｜ https://pokemongo.com/en/news/event-apac-stamp-rally-2026 ｜ https://th.portal-pokemon.com/30th/topics/20261026_01/?lang=en | 人孔蓋通則、亞太集章與當地主辦資訊。地點設置、展場開幕、遊戲集章開放、實際拿到背景，分別找依據。合作方如球隊或場館只用來確認它明載的條件。 |
| https://pokexperience.com/backgrounds/ ｜ https://www.serebii.net/pokemongo/backgrounds.shtml ｜ https://www.dittobase.com/pokemon-go/backgrounds | 前者查新圖、人孔蓋、索引變動；Serebii 對活動、任務表及名單；Dittobase 進單款詳情核對直接取得與進化。比對到同一個圖鑑號後仍要查形態和途徑。 |
| https://leekduck.com/events/ ｜ https://pokemongohub.net/ ｜ https://9db.jp/pokemongo/data/18525 ｜ https://pokemongo-raku.com/ ｜ https://pokemongo.gamewith.jp/ | 查當期任務、分支、地區限定及日本集章實測。讀文章日期及「依往屆推測」等註記。日曆、攻略與活動前整理標為社群來源。 |
| https://bulbapedia.bulbagarden.net/wiki/Background_(GO) ｜ https://pokemongo.fandom.com/ ｜ https://pogokit.com/backgrounds/ ｜ https://pogomate.com/ | 補歷史異名、素材與任務線索。交易產生器 https://pogotrades.com/blog/pokemon-go-trade-list-generator 及 https://pogopit.com/updates 曾供交叉檢視，既有稽核未取得完整匯出。 |
| https://x.com/ ｜ https://www.reddit.com/r/TheSilphRoad/ ｜ https://www.youtube.com/ ｜ https://note.com/ | 找原作者、原圖、影片、遊戲內捕獲日期及取得途徑。回查同一篇的前後畫面和作者補充。eBay、交易貼、轉貼、搜尋摘要只提供追查線索；可追溯的同一個體畫面只證明看得見的部分。 |

各場活動使用的網址會換。完整的已登錄來源可從 https://wujackypokemongo.github.io/WuJackyPokemonGo/data/backgrounds.json 取得，除頂層 sources 外，還有逐卡、逐物種、逐活動連結。以下在 repo 根目錄執行；前兩行分別列來源總表和各 URL 所屬的欄位，第三行找只寫在歷年筆記內的網址。歷次搜尋中所有臨時開過的網址不確定。

    jq -r '.sources[]' data/backgrounds.json
    jq -r 'paths(strings) as $p | getpath($p) as $v | select($v | startswith("https://")) | [($p|map(tostring)|join(".")),$v] | @tsv' data/backgrounds.json
    rg -n 'https?://' docs/BACKGROUND* docs/background*.json PROGRESS.md

已遇過的存取問題與處理方式：

- PokéXperience 的靜態頁可能只顯示 Loading，原圖直連曾回 HTTP 403。先用一般瀏覽器等名錄載入，查看項目及可辨認圖片，再以其他來源互核。看得到縮圖但抓不到原檔，就寫「已目視；檔案雜湊不確定」。整頁沒載入時寫「本輪未完成比對」。
- 雪梨、布宜諾斯艾利斯舊官方城市頁曾回 404。先找同城同屆的其他官方頁、原語言版或 https://web.archive.org/ 的存檔。存檔服務也曾連線中斷；同週末邁阿密的規定只作旁證。缺本城證據時，該欄寫「不確定」。
- X、Reddit 舊原帖可能受登入限制、遭刪除或只剩索引。找作者公開交叉貼文、原圖與活動原文，記錄哪段畫面實際可見。來源被擋不能推論背景不存在。各站長期故障頻率不確定。

## 4. 判斷規則

| 查到的情況 | 圖鑑與活動快訊的處理 |
| --- | --- |
| 能識別獨立活動／背景，官方明列該背景與取得對象，或可追溯的遊戲實證與來源足以交叉核對 | 先查重，再新增穩定 BG ID。寫明地點／特殊背景、可確認的物種和途徑。有公告但未開始填 upcoming；官方有明載未來可得日期，可以填該日期。 |
| 官方確認將發背景，尚未公開圖樣 | 可以建即將推出的背景卡，圖片留空並標圖樣待確認。BG-0289 即為此例。不能以舊年份圖片或活動海報填空。 |
| 只有先行素材 | 已打開、可辨認、能對上特定候選且與既有圖樣充分區別，才依群馬先例列 upcoming，註明素材來源、未證實開放；只有素材時發放日期留空。只有檔名／索引、換檔名、裁切、動畫畫格、疑似圖層或物種數改變，先留線索。既有指定待核素材依原決議保留。 |
| 同一活動有修訂，或新活動沿用已知背景 | 原位補日期、途徑、物種或 artwork；保留已發布 ID、別名和分享連結。重用圖樣可讓獨立活動卡連到既有 BG。跨年份的獨立發放紀錄仍可各自保留。只有遠古復甦 BG-0265、0271～0275 六款在列表合併顯示，底層仍是六筆。 |
| 只確認遊戲活動、輪替、功能或獎勵，尚未確認背景 | 符合現有快訊範圍就補既有活動卡，或新增獨立活動快訊，明示「背景未公告」。GO Tour: Alola 12/2 售票系統公告沒有提供新背景，該日早班無圖鑑或活動卡變更。 |
| 來源互相衝突，或找不到原帖 | 留原有可證事實，將爭議落到特定日期、物種、造型或途徑。記支持及衝突來源、仍缺的證據。名稱相符、門票開賣或有人出售都不足以宣告推出。 |

- 分開標示活動、背景圖樣、物種、取得方式的證據。official-event-confirmed 是活動有官方依據；catalog-crosschecked 是名錄交叉核對，現有測試要求至少兩個不同的名錄來源連結。單隻可用 method_status、method_evidence、method_sources 另記；玩家實測照實標「玩家回報」。有機會、保證、官方未說明分開寫。
- 遠距參與填 activity.remote_participation，遠距取得背卡填 activity.remote_background。兩處各自填 basis（confirmed／inferred／pending）和 text_zh、text_en。confirmed 也可以是官方明定限現場；一般團戰規則只能支持推定；有遠距額度、朋友邀請或過往補償，都要另找該場的背景規定。
- 直接遭遇放 pokemon；進化繼承及有依據的合體結果放 evolved_pokemon，寫明來源與條件。服裝能否進化、分支、形態、配色逐款核對。例：Duolingo 的雷丘與貓老大由進化取得。可遇異色與可帶背景是兩項資格；只確認其一就只寫其一。同一圖樣不因異色再計一款；普通版的結果不能套到暗影、地區形態或超極巨化。
- 時間優先抄官方當地原文，記起日與迄日的 IANA 時區，再用 activity-feed-service.mjs 的 zonedInstant／formatZoned 各自換為 Asia/Taipei。跨日、跨年、夏令時間要連日期一起驗。只有日期用 date_only；未公布截止可用既有 open_ended 表達。全球各地同一牆上時間用 rolling_local，列台灣場時間；海外固定場次才有唯一對應的台灣時刻。固定開放、各地截止可用 end_local。只有日期時，活動當日會顯示時刻待確認；有每日時段的活動可在日期範圍內顯示進行中，同時標示當天場次已關閉。activityState 算活動狀態，背景 release_state 要獨立核定。
- 主活動放 activity.schedule；每日開放用 daily，實際對戰子時窗用既有 battle_window，提前調查用 early_access。獎勵兌領、加成與遠距額度依官方的另一組時區寫入雙語條件，不延長背景可得期。例：雅加達每天 10:00–20:00 WIB＝台灣 11:00–21:00。複製團體戰日的 20 次遠距上限是 12/18 02:00–12/20 01:59 PST＝台灣 12/18 18:00–12/20 17:59；主活動仍是各地 12/19，裝甲超夢時段為 14:00–17:00。

## 5. 檔案與格式

| 檔案 | 什麼時候改、怎麼寫 |
| --- | --- |
| data/backgrounds.json | 圖鑑與活動的來源檔。records[] 以 background_id 定位。沿用 type（location／special）、name_zh/en、series／series_zh、region_zh/en、year、start_date／end_date、release_state、verification。取得條件用 method_zh/en，中文備註鍵為 notes，英文為 notes_en。屬性、日期或圖片不確定時沿用該類條目的空值格式。 |
| 同檔的物種、來源、圖片 | pokemon[]／evolved_pokemon[] 使用 dex、name_zh、name_en，依需要保留 variant_id、acquisition、逐款 method_*。資料另有 source、official_sources、catalog_sources、player_sources、dates_source、evidence_reviewed_on、checked_on。查明圖樣才填 image_source 或 artwork_preview_url。先行圖用既有 catalogued-preview；已知發放條件但圖樣未定參照 BG-0289 的 image_source: null、artwork_status: pending、verification_scope。 |
| 同檔的活動 | 活動可附在 records[].activity，或放 additional_announced_events[]。沿用 activity.id、schedule、background_ids、background_type、eligible_zh/en、conditions_zh/en、遠距兩欄、uncertainty_zh/en、sources、checked_on。改同一預告就保留原 ID。建 feed 會按活動 ID 去重，重複 ID 可能讓後一筆被遮住。 |
| 同檔的統計 | as_of 用 YYYY-MM-DD，代表該版資料日期。依實際差異更新卡片／活動的 checked_on，保留其他紀錄原查核日。counts 將已推出按驗證類型分計，upcoming 另計。review_counts 的 date_details_pending 算沒有 start_date 的紀錄；acquisition_method_pending 算缺 method_en 或整卡 method_status 為 partial／unconfirmed；backgrounds_pending 算 needs-verification。逐隻疑點另計，全庫仍為 complete: false。 |
| background-data.mjs | 資料內容更新時更新 BACKGROUNDS_DATA_URL 的 ?v=日期-變更短名。ACTIVITY_FEED_URL 共用此版本；地點對照另有 BACKGROUND_LOCATIONS_URL。查閱時資料 as_of 已到 12/2，但網址仍是 20261201-jakarta-clone-announcements，因此驗版要比內容或 blob。純文件備份不調資料版本。 |
| data/background-locations.json | 只有地理對照變動時處理 places、assignments、unmapped 等及其快取版本。例：雅加達沿用既有城市代表點；沒有查證的場館經緯度就不填。 |
| scripts/build-activity-feed.mjs、scripts/build-share-pages.mjs；data/activity-feed.json、bg/BG-xxxx.html、assets/*、入口 HTML | 前兩支從來源檔產生活動摘要及分享頁。npm run build 同時重建相關 bundle 並更新頁面引用版本。衍生檔由建置產生，檢查並提交本次有因果關係的差異。既有 redirects 保留舊網址。 |
| backgrounds.mjs、backgrounds-service.mjs、backgrounds-admin-service.mjs、activity-feed-service.mjs、activity-feed-ui.mjs | 分別查圖鑑載入、卡片篩選／六款分組、後台覆寫、時區／活動狀態與畫面。完整活動區在背景圖鑑；首頁 landing.mjs 讀衍生 feed 顯示進行中數量／入口。排查詳情圖亦看 data/background-reference-facts.json。 |
| docs/BACKGROUND-DAILY-YYYY-MM-DD.md 與 PROGRESS.md | 較完整的單日範例是 12/1 文件，內含起始 main、寫入與未採用項、來源、證據限制、測試與發布狀態。PROGRESS.md 已有「背景圖鑑每日查核（日期）」短節，按既有格式寫摘要，長證據連回明細；歷年 #05 則接其稽核檔。既有做法沒有每天固定寫兩份的要求。12/2 早班無差異，只有例行回報。 |

## 6. 驗證與發布

1. 在乾淨工作目錄記下 git rev-parse HEAD。核對實際變動的 BG、活動 ID、逐款名單及其他紀錄是否維持原值。檢查 ID 唯一、轉向目標存在、新 ID 不佔用舊轉向、起迄有序、來源可追溯、雙語資格相符、統計可重算、related_product_ids 與商品資料未被此次查核更動。
2. 資料／程式變更用 repo 的 Node 22 CI 流程。從 repo 根目錄執行：

       npm ci --ignore-scripts --no-audit --no-fund
       npm run build
       node scripts/check-site.mjs
       npm test
       git diff --check
       git status --short

   檢視所有衍生差異及新增檔；暫存預計提交的檔案後再跑 git diff --cached --check。只有真實筆數變動才調整相關測試預期值；保留既有證據及防回歸斷言。記本次實際通過數。只備份文字時另驗原文、路徑與文件差異。
3. 使用 repo 既有流程送入 main。具有分支寫權時，將列明的檔案一併 commit，再以一般 fast-forward push 推送；經 PR 的工作則等合併。亦曾使用 GitHub 的 blob → 基於原 tree 建立新 tree → 以原 HEAD 為 parent 建 commit → 以 expected_sha、force=false 更新 main。寫入前重讀遠端 HEAD；若已改動，從新版本重新套用本次差異及驗證。權限不足要明說卡在何處。
4. 在 GitHub Actions 按提交 SHA 找「Store checks」及「Check and deploy site」。Pages 的 check 和 deploy 都要看，若被後續提交取代，確認實際部署版本含本次差異。早班實例可對照發布提交 07398568 和部署收據 https://github.com/WuJackyPokemonGo/WuJackyPokemonGo/actions/runs/46543557409 。
5. 從正式站下載受影響的 JSON、分享頁及必要的地圖／bundle，對照發布提交。以下是乾淨工作目錄中的圖鑑範例；同法檢查 activity-feed.json 等檔案。HTTP 200 後還要比內容，避免驗到舊檔或錯誤頁。

       release_sha=$(git rev-parse HEAD)
       check_dir=$(mktemp -d)
       git show "${release_sha}:data/backgrounds.json" > "$check_dir/expected.json"
       curl -fsSL "https://wujackypokemongo.github.io/WuJackyPokemonGo/data/backgrounds.json?verify=$release_sha" -o "$check_dir/live.json"
       cmp "$check_dir/expected.json" "$check_dir/live.json"
       jq -e '.records | type == "array"' "$check_dir/live.json"

6. 瀏覽器開正式站 ?lang=zh、?lang=en；用 ?background=BG-xxxx 開詳情，用 ?event=活動ID 開快訊，用 ?events=history 查歷史。確認手機寬度下摘要、展開、海外台灣時間、遠距標籤、來源、圖樣／待圖狀態可讀。若靜態檔吻合但畫面不同，先查前台版本與覆寫（第 9 節）。僅在可驗的範圍內回報成功；仍在等部署或有顯示問題要明列。

## 7. 追蹤中的項目（2026-12-02 台灣時間交接）

08:00 例行回報為無資料變更。同日稍後 main 合入第 05 項等修正。編寫時以 main 937ca5e 的正式站資料交接：286 筆背景紀錄＝279 已推出（224 官方活動已核、55 名錄交叉核對）＋4 即將推出＋3 待核素材。活動快訊有 47 筆。以下的「下一步」按原本分工執行。

| 項目 | 現況與下一步 |
| --- | --- |
| BG-0288 Pokémon Champions | 12/8 10:00–12/14 20:00 各地時間。已列 14 種團戰對象與先行圖，捕獲有背景機會。追活動正式開放、圖樣與遠距背卡證據。五星輪替到 12/15、通行證領獎到 12/16，勿延長背景時窗。 |
| BG-0289 雅加達 | 12/10–20，Central Park Mall 1 & 2 的現場蠟染襯衫皮卡丘團戰有背景機會。等可辨認圖樣、服裝細款與進化資格。現行公告已確認限現場；全國調查到 2027/1/3 的期限只適用於調查。 |
| BG-0287 ANA 藍色寶可夢飛機 | 日本 12/11 13:00 至 2027/8/31 20:00，台灣為 12/11 12:00 至 8/31 19:00。指定機場團戰的傑尼龜及先行圖已列。追開放及遠距參與／遠距背卡兩項；調查給背景仍不確定。 |
| BG-0279 曼谷 PokéXciting | 橘髮皮卡丘。2027/2/13–14 為實體活動；曼谷章自 2/13 起，確切補給站、遊戲開放時刻及集章截止仍不確定。由既有專項追這些細節，08:00 讀結果及新的官方修訂。 |
| PokéXperience 新素材與人孔蓋 | 12/2 早班載入 284 個索引。sb_duolingo_2026 與 sb_GOWA2026_Global 的獨立圖樣身分不確定；新出現的約略 11/30 也不能證明首發日。分別對照 BG-0286、BG-0284 的現行圖及玩家實物。兩座曠野城市的名錄增員則逐款對目前 main，不把整張名單再匯入。繼續查其他新縣市。 |
| 既有快訊 | 熱帶樂園 12/1–7 已進行中；12/5 超極巨千面避役、12/19 複製團體戰日尚無背景公告。12/12–13 年終社群日已連 BG-0240。冬日假期、新年、孵化日和季初預告等候詳情時，找到新公告就更新原活動 ID。GO Tour: Alola 售票資訊與背景另行核對。 |
| 長期或多段活動 | 仙台／墨西哥城長期集章沿用 BG-0212／0213。Duolingo BG-0286 分別看加入、完成課程、兌換後領獎期限；馬尼拉 2027 新場次沿用 BG-0194。核對實際場次和背景的關係，避免把所有窗口改成同一日期。 |
| 三筆站長指定素材 | BG-0072 釜山煙火、BG-0276 球場、BG-0277 城市夜景均為 needs-verification，日期留空。保留待核素材，等可識別的遊戲活動與發放證據再處理。 |
| 歷史疑點與玩家異常取得 | BG-0079／0081 的額外日背景；BG-0014 馬德里壘磊石、BG-0048 華盛頓皮卡丘裝扮；BG-0236 的部分野生／誘餌與分支調查資格；BG-0278 花冠暗影卡拉卡拉的火箭隊途徑；BG-0240 的暗影阿羅拉六尾、極巨化炎兔兒、暗影單首龍，均保留各自證據限制。截圖可辨認的外觀可記，日期與取得方式要另證。BG-0240 已記錄極巨化敲音猴、關都暗影六尾、極巨化淚眼蜥的玩家證據；未訂「疑似 bug 一律刪除」的政策。 |
| 第 05 項歷年覆核 | 另由 08:30 接續。12/2 已有 2025 集章等 15 筆讀核、7 筆修正的發布收據；稍後 PR #61 也已合入。仙台與墨西哥城主檔各已有 20 款，個別方法仍分玩家原帖與待確認。下一批見稽核檔末段的 BG-0025／0026、BG-0035～0037 等。全庫逐欄完成率不確定，不能用 3 筆待核素材代表全部缺口。 |

交接過期時可直接列最新活動及截止；open_ended、date_only、end_local 等細節仍讀其 schedule。這行對 47 筆在庫活動都適用：

    jq -r '.events[] | [.event_id,.name_zh,(.activity.schedule.start // .activity.schedule.start_date // ""),(.activity.schedule.end // .activity.schedule.end_date // ""),(.activity.schedule.zone // "")] | @tsv' data/activity-feed.json

## 8. 已結案、停止例行複查的項目

- 群馬 BG-0285 已於 11/30 經站長核可及 PR #44 更新為 released，首批遊戲集章開放日為 2026/11/13 JST。證據鏈依序是 11/13 首批集章卡、11/14 完成章、11/15 可同時辨認吹割之瀧圖樣與遊戲內捕獲日期的皮卡丘。精確到分鐘的開放時刻不確定。五筆原帖在該卡 player_sources，測試在 tests/background-gunma-2026-11-13.test.mjs。每日已停止群馬專項，獨立群馬排程也已停用。收據：https://github.com/WuJackyPokemonGo/WuJackyPokemonGo/pull/44
- 檀香山 BG-0016 的特別覆核由站長結案。8/19–20 HST 的背卡捕獲、部分票券／遠距與調查疑點仍保留原標示。同一張在其他地區顯示 8/19 的貼文換成 HST 為 8/18，圖上也無捕獲日。
- 台南 BG-0122 與洛杉磯 BG-0123 已決議保留烏賊王、排除好啦魷。官方將好啦魷列為野生，地點背景條件是現場團體戰。這個決議僅限該兩城該款背景。
- 舊金山 BG-0190 原 40 款名單已依稽核與站長實物核對，私圖不公開。拉帝亞斯／拉帝歐斯未收。長崎人孔蓋 BG-0077 已移除電龍，電龍歸曠野長崎 BG-0070。三隊背景 BG-0220～0222 已移除來源形態空白的穿山王，PokéPark BG-0119 的一般野生皮卡丘也已排除。
- BG-0238 全球曠野 2025 依既有機率說明結案；倫敦 BG-0214 高調／低調顫弦蠑螈已有名錄及站長實物；BG-0284 全球曠野 2026 主圖與 13 款已處理，大阪難波限制對背卡的影響仍不確定。Clumber Park BG-0168 的現行與舊版圖樣依站長決議保留在原卡。
- 世界賽舊 ID BG-0270 已轉 BG-0261；曠野舊 ID BG-0281／0282 已轉 BG-0212／0213。長期集章仍保有各自活動快訊。06～09 已從原待辦結案，07～09 的後續按既有分工；墨西哥城耿鬼場次、點數、人數及遠距資格維持社群／待確認標示。Claude 當下全部排程是否仍啟用不確定。第 05 項後來啟動的歷年增量覆核仍在進行。

## 9. 踩過的坑與排查順序

| 症狀或案例 | 查哪裡、怎麼處理 |
| --- | --- |
| JSON 已改，手機仍顯示舊內容 | 先比 main 與正式站 JSON，再查 HTML 引用的 bundle 及 ?v=，最後查背景後台覆寫。前台先讀公開 background_catalog_overrides，失敗回退 data/background-overrides-snapshot.json，再失敗才用靜態底稿。現有 fields 只覆蓋列出的欄位；舊格式可能套整筆，亦可隱藏卡片。先定位原因，保留站長修改。 |
| 新活動找不到、或兩區內容不一致 | 查 activity.id 是否重複、background_ids 是否指到有效 BG、衍生 feed 是否重建。確認目前分頁、搜尋及「即將推出／歷史」篩選。圖鑑預設只列已推出；首頁只有進行中提示。 |
| 已通過測試，正式站卻沒換版 | 12/2 曾在上傳後找不到 Pages artifact，只重跑失敗 job 又出現兩個同名 artifact。該次用全新 workflow run 恢復。對準提交看 check、deploy 與正式檔；若是 CDN 延遲，稍後重抓比對。案例：https://github.com/WuJackyPokemonGo/WuJackyPokemonGo/actions/runs/46779523570 |
| 另一視窗或排程已先改 | 重新取得 main、比較涉及的 ID／欄位，將仍成立的差異套到新版。舊稽核有「未部署」、後段已有正式收據，或早班無更新、晚班另有歷史修正，應按時間與提交辨認。 |
| 同圖換檔名、換畫格、換城市就被算新款 | 對原圖、活動、物種和已知轉向。曠野全球先行圖與實物曾不同；亡靈節花冠卡拉卡拉的特殊背景與 BG-0280 墨西哥城地點背景也要分清。耿鬼／夜巡靈已沿用先前墨西哥城伊布地點圖樣，保留獨立活動。 |
| 規則和來源被套到別的個體 | 先對城市、形態、圖鑑號、捕獲日。關都暗影六尾實拍不能補阿羅拉；極巨化炎兔兒是 Scorbunny，單首龍是 Deino。官方表格的星號只套其所標物種。「每房 100 人」等玩家轉述不能填成官方保證。 |
| 只看到活動日或發文日就填獎勵時間 | 分別查公告發布、活動、取得／兌領、截圖捕獲、社群發文、素材發現與實體設置日期。表頭複製了別城、圖上只有倒數、消息只給月份時，都保留「不確定」。 |

## 10. 實際沿用的維護習慣

- 同一天保留「哪個排程、何時、以哪個提交為準」；排程的實際 prompt、repo 程式、正式站各能回答不同問題。排程設定若日後修改，第 1 節從設定逐字更新。改手冊本身不會改動執行中的排程。
- 查證粒度落到單一主張。記下來源究竟支持哪款、哪個時間、哪種資格。若站長提供實物，依可見內容記載，私圖沿用原本的公開範圍。外部協查的「找不到」只能說明當次搜尋結果。
- 日期或證據不明就寫「不確定」，並留下能解開它的下一份證據，例如同一隻的背景、捕獲日和任務領獎畫面。已結案的例外只在出現實質新證據或站長另有指示時重評。
- 保留 ID、深連結、原有排序與逐欄修正，讓下次能看出改了什麼。活動結束後保留圖鑑、舊活動進歷史。圖鑑中既有商品關聯是要保護的資料；例行查核不執行商品 SQL、不調庫存或售價。
- 例行回報可直接用這個格式：「台灣日期｜新增 BG／活動｜修正 ID 與舊→新｜活動狀態｜待確認欄位及缺少的證據｜官方／玩家來源｜commit、Actions、正式站驗收結果」。沒有實質差異時可簡報一次，不為了產生更新而改查核日。
