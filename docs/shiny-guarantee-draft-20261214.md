# 色違保證條款修訂草稿（2026-12-14，草稿，未套用）

> 只是草稿。沒有改正式條款（Supabase self_checkout 設定，版本 2026-12-12），也沒改商品資料。Jacky 定稿後再由 Jacky 在後台套用。

## 1. 現況（2026-12-14 依 data/catalog-snapshot.json 統計）

| 項目 | 件數 |
|---|---|
| 商品總數 | 355 |
| 標籤有「色違」（卡片與商品頁會顯示色違徽章） | 295 |
| 名稱寫色違／異色／Shiny | 1 |
| 說明寫色違／異色／Shiny | 37 |
| **只有標籤、名稱與說明都沒寫** | **258** |
| 套組／同帳商品（名稱含「套組」「、」等） | 初稿窄規則 17；12/14 改寬規則後為 24（差異見 docs/shiny-audit-20261214.md）。其中 8 件已確認全色違、16 件待 Jacky 確認 |

## 2. 三處說法互相矛盾

1. **結帳頁條款重點第 2 點**：「名稱有色違（Shiny）／百（Hundo）／特殊尺寸……才保證」→ 只認名稱，現在 355 件中只有 1 件符合。
2. **正式條款第 3 條**：「商品名稱或說明明列的條件均屬保證內容……標示 Shiny、異色或 Shundo，保證為異色」→ 認名稱＋說明，沒提標籤。
3. **賣場畫面**：295 件顯示「色違」徽章 → 買家會當成保證，但依條款 258 件其實不在保證內。

套組的問題：標籤只能標整件，無法表示「6 隻裡哪幾隻是異色」。例如 WJ-0368「冠軍色背八種各一」說明寫了「套組含異色……各一隻」，但 WJ-0105、WJ-0140、WJ-0147、WJ-0010、WJ-0276、WJ-0052 等說明是空白，只有一個「色違」標籤。

## 3. 方向（Jacky 12/14 已選 A）

- **A（建議）：標籤也算保證，套組逐隻認定。** 買家看得到的就保證，最不會有爭議。代價：Jacky 需要先核對 295 件的色違標籤是否都正確（尤其 24 件套組要在說明逐隻寫明）。
- B：標籤只是分類，不算保證。條款加一句「標籤僅供篩選」。代價：買家容易覺得被誤導，爭議風險高，不建議。

## 4. 條文草稿（方向 A）

### 第 3 條 商品保證（中文）
> 3. 商品保證｜以交付時為準，商品名稱、說明或商品標籤明列的條件均屬保證內容，包括寶可夢種類、數量，以及有標示的活動背景、球種、服裝、型態、等級、性別或體型。標示 Shiny、異色、色違或 Shundo，保證為異色；標示 Hundo、Shundo 或 IV 100%，保證 IV 為 100%；標示 XXS 或 XXL，保證為該體型。單隻商品標有色違標籤，保證為異色。套組、同帳或組合包商品分為「全色違」及「含色違」：標示全色違者，套組內每一隻均保證為異色；標示含色違者，只保證說明中逐隻標明為異色的寶可夢。未指定的 IV、體型、寶可夢等級、身高、體重、帳號等級及隊伍顏色均為隨機。

### Clause 3 Product guarantee（English）
> 3. Product guarantee | At the time of delivery, every condition stated in the product name, description or product tags is guaranteed, including the Pokémon species and quantity and any stated event background, ball, costume, form, level, gender or size. "Shiny", "異色", "色違" or "Shundo" guarantees a shiny; "Hundo", "Shundo" or "IV 100%" guarantees 100% IV; "XXS" or "XXL" guarantees that size. A single-Pokémon item tagged "shiny" is guaranteed shiny. Bundles, same-account items and sets are labelled either "all shiny" or "includes shiny": "all shiny" guarantees every Pokémon in the set is shiny; "includes shiny" guarantees only the Pokémon individually marked as shiny in the description. Unspecified IV, size, Pokémon level, height, weight, account level and team colour are random.

（Jacky 12/14 定案方向：單隻標籤即保證；套組分全色違／含色違，混合套組逐隻標明。套組未確認前不推定，見 docs/shiny-audit-20261214.md 1-2 節。）

### 結帳頁條款重點第 2 點
- 中：「保證什麼：一定是商品寫的寶可夢；名稱、說明或標籤寫色違（Shiny）／百（Hundo）／特殊尺寸（XXL／XXS）才保證；套組分全色違／含色違，含色違只保證逐隻標明的那幾隻，其他數值皆為隨機。」
- 英：「What is guaranteed: always the Pokémon listed; shiny, hundo or a special size (XXL/XXS) only when the name, description or tags say so. Sets are labelled "all shiny" or "includes shiny"; "includes shiny" covers only the Pokémon marked individually. Everything else is random.」

## 5. 套用前需要 Jacky 做的事
1. （已完成）Jacky 12/14 選 A；套組規則已定。
2. 核對 295 件「色違」標籤是否正確（清單見 docs/shiny-audit-20261214.md）。
3. 回覆 16 件待確認套組（24 件套組扣除已確認全色違 8 件）（docs/shiny-audit-20261214.md 1-2 節），並在說明標明全色違或逐隻標明含色違。
4. 後台改條款會更新條款版本，客人下次下單要重新勾選同意。
5. 結帳頁第 2 點的網站文字改動，等 Jacky 定稿後另開 PR。
