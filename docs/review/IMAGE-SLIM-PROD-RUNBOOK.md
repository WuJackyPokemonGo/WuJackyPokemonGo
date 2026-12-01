# 正式專案圖片瘦身：執行步驟（2026-12-01 草案，尚未執行）

> Jacky 的決定（12/01）：縮圖和原圖都換成輕量版；原圖備份放 Jacky 的 Google Drive；刪檔用「只在執行那次暫時加刪除權限，做完立刻移除並查證」；用 Jacky 自己的管理員帳號、本人在場登入，不存帳密、不貼到聊天。
> **在 Jacky 說「開始執行」之前，不寫入、不刪除正式專案任何資料。** 備份放上 Drive、Jacky 回報「備份好了」之前，不刪任何檔案。

## 只讀 plan 結果（12/01 晚上，以唯讀查詢讀出商品圖片清單與檔案大小，交給同一支程式的 plan 邏輯計算）

| 項目 | 數量 | 大小 |
|---|---|---|
| 要處理的商品圖 | 173 張（6 張網站內建圖不動） | |
| 　其中要做輕量版 | 138 張（私人 138 份＋公開 136 份） | 新增約 10 MB（每份約 35～40 KB） |
| 　其中已有輕量版、只替換原圖 | 35 張 | |
| 之後可刪的舊檔 | 447 個（原圖 173、PNG 縮圖 272、過大的 WebP 縮圖 2） | **309.2 MB** |
| 沒被商品使用的檔案 | 0 | |
| 備份 zip | 447 個檔＋改動前的商品圖片資料 | 約 310 MB |

預估 Storage：約 0.56 GB（57%）→ **約 0.27 GB（27%）**。其中約 0.26 GB 是每日備份（app-backups）裡的舊圖，保留期滿（約 29 天）後會自然清掉，之後再降到約 5%。

## 執行前準備（Jacky，只需做一次）

為什麼在你的電腦上跑：程式要用你的管理員帳號登入，密碼只能由你自己輸入；備份 zip 也直接存在你的電腦，你可以直接放上 Google Drive，不用再下載。

1. 準備一台電腦（Mac 或 Windows），網路穩定，硬碟至少 1 GB 空間。
2. 安裝 Python 3：
   - Mac：打開「終端機」，輸入 `python3 --version`；如果跳出安裝提示，按「安裝」。
   - Windows：到 python.org 下載 Python 3 安裝，安裝時勾選「Add python.exe to PATH」。
3. 安裝圖片處理套件：在終端機輸入 `python3 -m pip install pillow`（Windows 用 `py -m pip install pillow`）。
4. 下載程式：GitHub → `WuJackyPokemonGo` → 分支 `self-checkout/20261201` → Code → Download ZIP，解壓縮後在終端機用 `cd` 進到那個資料夾。
5. 設定連線（這兩個值是公開的網址與公開金鑰，不是密碼）：
   - Mac：`export SLIM_URL=https://wlrwlqchlxehlvkyesnj.supabase.co SLIM_APIKEY=<公開金鑰，見 site-config.mjs 的 publishableKey> SLIM_ALLOW_PRODUCTION=yes`
   - Windows（PowerShell）：`$env:SLIM_URL="https://wlrwlqchlxehlvkyesnj.supabase.co"; $env:SLIM_APIKEY="<同上>"; $env:SLIM_ALLOW_PRODUCTION="yes"`
   - `SLIM_ALLOW_PRODUCTION=yes` 只在你決定執行的那一次設定。

每個指令都加 `--login`：會問你的管理員 e-mail 和密碼。密碼輸入時不會顯示，不會存檔，只留在這一次執行的記憶體裡。

## 執行步驟

| # | 誰 | 做什麼 | 會不會改正式資料 |
|---|---|---|---|
| 0 | **Jacky** | 說「開始執行」 | — |
| 1 | **Jacky** | `python3 scripts/image-slim.py plan --replace-originals --login`：再看一次數量（應接近上表；這段時間有新上架會多幾張） | 不會（只讀） |
| 2 | **Jacky** | `python3 scripts/image-slim.py backup --replace-originals --login`：下載要刪的 447 個檔，存成 `image-slim-out/image-backup-日期.zip`，讀回逐檔核對後印出：檔案數、總大小、zip 的 sha256 | 不會（只讀） |
| 3 | **Jacky** | 把畫面上的「檔案數、大小、sha256」貼給 Claude（這三個不是秘密），Claude 核對檔案數＝plan 的數量、大小約 310 MB | — |
| 4 | **Jacky** | 把 zip 上傳到 Google Drive，在 Drive 上確認檔案大小一致後，回報「**備份好了**」 | — |
| 5 | **Jacky** | `python3 scripts/image-slim.py apply --replace-originals --login`：上傳輕量版、把商品圖片改指向輕量版（每筆只在資料沒被改過時才會改）、產生還原用的 `restore-rows.sql` 和刪除清單。**不刪任何檔案** | 會（新增輕量版、改商品圖片欄位） |
| 6 | **Jacky** | `python3 scripts/image-slim.py verify --login`：每張商品圖的檔案都在、公開圖片讀得到（應顯示 problems 為空） | 不會 |
| 7 | **Jacky** | 打開正式商店和後台，隨機看幾件商品，圖片正常 | 不會 |
| 8 | **Claude**（Jacky 同意後） | 暫時加上「管理員可刪除商品圖片」權限（只限 product-images、storefront-thumbnails 兩個資料夾） | 會（加一條權限） |
| 9 | **Jacky** | `python3 scripts/image-slim.py delete --backup-in-drive --login`：刪除前再查一次沒有商品在用、檔案在備份後沒被換過，才刪 447 個舊檔，刪完再列一次確認 | 會（刪檔） |
| 10 | **Claude** | **立刻移除**第 8 步的刪除權限，並查證：Storage 的刪除權限清單回到「沒有」，回報給 Jacky | 會（移除權限） |
| 11 | **Jacky** | 再跑一次 verify；看 Supabase → Usage 的 Storage（數字可能要幾小時才更新） | 不會 |
| 12 | **Jacky** | GitHub → Settings → Variables 新增 `USAGE_AVG_IMAGE_KB`＝`40`，讓每日通知的圖片流量估算改用輕量版大小 | 不會 |
| 13 | **Jacky** | 用完把電腦上的 `image-slim-out` 資料夾刪掉（備份已在 Drive） | 不會 |

## 出問題時

- 任何一步失敗都會停下，不會繼續做下一步；把終端機最後幾行（不含密碼）貼給 Claude。
- 第 5 步之後想復原：用備份 zip 把檔案放回去，再執行 `restore-rows.sql` 把商品圖片指回舊檔（由 Claude 協助，需 Jacky 同意）。
- 第 9 步之前隨時可以中止，不會少任何檔案。

## 之後新上架的圖片

- 後台上架改成只存一份輕量版（最長邊 800px、目標 100 KB 以下），同時當原圖與縮圖用，不再另存大原圖。
- 電腦和 Android 的瀏覽器直接存成 WebP。iPhone 的 Safari 不能存 WebP，改用網站內附的 WebP 編碼器（`@jsquash/webp` 1.5.0 固定版本，Google Squoosh，Apache-2.0；Jacky 12/01 同意），只在不能產生 WebP 的瀏覽器才載入（`assets/vendor/webp/`，約 280～350 KB，只下載一次）。編碼器載入失敗時才退回 PNG。
- 每日排程不寫入 Supabase（照 Jacky 的決定）。
