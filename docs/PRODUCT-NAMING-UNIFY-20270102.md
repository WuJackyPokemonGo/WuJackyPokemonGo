# 商品命名統一（草稿，2027-01-02）

狀態：SQL 尚未執行，網站程式尚未上線。每一步都要 Jacky 同意後才做。這份沒有改正式或測試資料庫。

Jacky 於 2027-01-02 核准命名標準，以及後續決定：

- go-72 的 58 件改名。色違搜尋別名只追加；WJ-0242 整件略過，所以這次追加 350 件。
- 30 件「性別移到結尾全形括號」。
- Premier Ball 中文一律「紀念球」，不用「白球」。WJ-0101、WJ-0104 維持原名。WJ-0105 與 8 件原寫「白球」的商品改名。11 件都追加別名「白球」「紀念球」「Premier Ball」。
- 組合包 WJ-0153、WJ-0244、WJ-0245、WJ-0246 用核准的新名稱，取代 CSV 原稿。名稱最多列前兩隻，超過才加「等」。
- WJ-0070「皮卡丘（偶像）」／`Pikachu (Pop Star)`，WJ-0071「皮卡丘（硬搖滾）」／`Pikachu (Rock Star)`。
- WJ-0019 兩款背景一起出售：「皮卡丘-2026印度色彩節限定背景（2款套組）」／`Pikachu - Festival of Colors 2026 India Background (2 Costume Set)`。追加別名「套組」「Set」。
- WJ-0249 中文維持「皮卡丘（國王）-2026世界錦標賽舊金山背景」。英文改為 `Pikachu (World Championships 2026) - San Francisco Background`。追加別名 King、Crown、World Championships 2026 Pikachu、Worlds 2026。
- WJ-0242 已由後台隱藏，這次不改品名、別名或上架狀態。

needs_jacky 列都已決定。聖誕 WJ-0392～WJ-0405 已在後台改名，這次不改它們的品名。

## 九種語言的品名放在哪裡

網站語言是 `zh`、`en`、`ja`、`ko`、`vi`、`th`、`id`、`es`、`pt`。

| 語言 | 畫面品名來源 | 和後台中英文的關係 |
|---|---|---|
| 中文 `zh` | 資料庫 `products.name_zh`。公開 RPC `storefront_catalog` 回傳欄位 `name`。 | 後台中文就是中文畫面名稱。 |
| 英文 `en` | 資料庫 `products.name_en`。 | 後台英文就是英文畫面名稱。 |
| 日文 `ja`、韓文 `ko` | 不另存資料庫。網站依目前英文名，用官方寶可夢名和已核對的活動、球種、裝扮名產生。 | 後台改英文名之後，日文、韓文畫面跟著變。 |
| 越南文 `vi`、泰文 `th`、印尼文 `id`、西班牙文 `es`、葡萄牙文 `pt` | 沒有獨立品名欄。畫面以英文名為底。紀念球換成各語言官方球名。偶像、硬搖滾、世界錦標賽 2026 皮卡丘在有官方裝扮名的語言改用官方名。 | 後台英文名仍是來源；這幾類詞在畫面上換成官方譯名。 |

搜尋別名存在 `products.aliases`，九種語言共用。訂單成立時會留下當時的商品名快照，這次不改舊訂單。

分享頁 `p/` 和 `data/product-shares.json`、`data/catalog-snapshot.json` 是公開目錄的靜態副本，由每日同步更新。

## 官方名稱

紀念球：中文紀念球、英文 Premier Ball、日文 プレミアボール、韓文 프리미어볼（Pokémon GO 官網寫法）、越南文 Bóng Premier、泰文 พรีเมียร์บอล、印尼文 Bola Premier、西班牙文 Honor Ball、葡萄牙文 Bola Presenteada。

偶像皮卡丘：日文 ピカチュウ（アイドル）、韓文 피카츄 (아이돌)、越南文 Pikachu Ngôi Sao Nhạc Pop、印尼文 Pikachu Idola、西班牙文 Pikachu Superstar、葡萄牙文 Pikachu Pop Star。泰文查不到官方裝扮名，畫面維持 `Pikachu (Pop Star)`。

硬搖滾皮卡丘：日文 ピカチュウ（ハードロック）、韓文 피카츄 (하드록)、越南文 Pikachu Ngôi Sao Nhạc Rock、印尼文 Pikachu Bintang Rock、西班牙文 Pikachu Roquera、葡萄牙文 Pikachu Rock Star。泰文同樣維持英文。

世界錦標賽 2026 皮卡丘（WJ-0249，官網 2026-08-05）：英文 World Championships 2026 Pikachu、日文 ワールドチャンピオンシップス 2026「ピカチュウ」、韓文 WCS 피카츄(2026)、泰文 พิคาชู WCS 2026、印尼文 Pikachu World Championship 2026、西班牙文 Pikachu con disfraz del Mundial 2026、葡萄牙文 Pikachu do Campeonato Mundial 2026。越南文官網沒有這個活動頁，畫面維持英文。中文品名依 Jacky 決定維持「國王」。

## 組合包核對

四件組合包的目前說明都已列出核准名稱裡的成員，而且前兩隻與說明出現順序一致。沒有跳過任何一件。說明已有完整成員，所以不追加、不刪原文。

| 商品 | 說明中的成員 | 新中文名 |
|---|---|---|
| WJ-0153 | 木守宮、鋁鋼龍、水箭龜 | 木守宮、鋁鋼龍等-組合包1（6隻套組） |
| WJ-0244 | 木守宮、皮卡丘 | 木守宮、皮卡丘-組合包2（4隻套組） |
| WJ-0245 | 烈空坐、皮卡丘、水水獺 | 烈空坐、皮卡丘等-組合包3（4隻套組） |
| WJ-0246 | 毛辮羊、耿鬼、木守宮、來悲茶、嗡蝠 | 毛辮羊、耿鬼等-組合包4（6隻套組） |

## 上線順序

1. 先合併並部署網站程式。這時資料還是舊名，畫面照舊；日韓對照和新的官方球名、裝扮名會先上線。
2. 在正式資料庫跑 `supabase/review/product-naming-unify-20270102.sql`。名稱已不同的 SKU 會被跳過。
3. 跑 `supabase/review/product-naming-unify-20270102-verify.sql`，每一列 `ok` 都要是 true。
4. 等目錄快照和分享頁同步。
5. 到 https://wujacky.com/ 用九種語言抽查。

本機對照：`node scripts/product-naming-unify-diff.mjs`。
