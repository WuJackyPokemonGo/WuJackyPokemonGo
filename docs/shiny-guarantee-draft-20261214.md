# 色違保證條款修訂草稿（2026-12-14 第三輪最終草稿，交 Jacky 驗收，未套用）

> 只是草稿。沒有改正式條款（Supabase self_checkout 設定，版本 2026-12-12），也沒改商品資料。Jacky 定稿後再由 Jacky 在後台套用。

## 1. 現況（2026-12-14 依 data/catalog-snapshot.json 統計）

| 項目 | 件數 |
|---|---|
| 商品總數 | 355 |
| 標籤有「色違」（卡片與商品頁會顯示色違徽章） | 295 |
| 名稱寫色違／異色／Shiny | 1 |
| 說明寫色違／異色／Shiny | 37 |
| **只有標籤、名稱與說明都沒寫** | **258** |
| 套組／同帳商品（名稱含「套組」「、」等） | 初稿窄規則 17；12/14 改寬規則後為 24（差異見 docs/shiny-audit-20261214.md）。**12/14 第三輪 Jacky 確認 24 件全部全色違，待確認 0 件** |

## 2. 三處說法互相矛盾

1. **結帳頁條款重點第 2 點**：「名稱有色違（Shiny）／百（Hundo）／特殊尺寸……才保證」→ 只認名稱，現在 355 件中只有 1 件符合。
2. **正式條款第 3 條**：「商品名稱或說明明列的條件均屬保證內容……標示 Shiny、異色或 Shundo，保證為異色」→ 認名稱＋說明，沒提標籤。
3. **賣場畫面**：295 件顯示「色違」徽章 → 買家會當成保證，但依條款 258 件其實不在保證內。

套組的問題：標籤只能標整件，無法表示「6 隻裡哪幾隻是異色」。例如 WJ-0368「冠軍色背八種各一」說明寫了「套組含異色……各一隻」，但 WJ-0105、WJ-0140、WJ-0147、WJ-0010、WJ-0276、WJ-0052 等說明是空白，只有一個「色違」標籤。

## 3. 方向（Jacky 12/14 已選 A，正式採用）

- **A（建議）：標籤也算保證，套組逐隻認定。** 買家看得到的就保證，最不會有爭議。代價：Jacky 需要先核對 295 件的色違標籤是否都正確（尤其 24 件套組要在說明逐隻寫明）。
- B：標籤只是分類，不算保證。條款加一句「標籤僅供篩選」。代價：買家容易覺得被誤導，爭議風險高，不建議。

## 4. 最終草稿（方向 A，12/14 第三輪）

> 以下都是草稿。正式條款存在 Supabase 的自助結帳設定（目前版本 2026-12-12）。改條款會產生新版本，買家下次下單要重新勾選同意。要由 Jacky 驗收後自己在後台套用；Claude 不改正式條款，也不改條款版本。
> 用詞原則：正式文字寫清楚「色違（異色）」和「背景」。「色背」只是玩家常用語和搜尋別名，條文裡只補一句說明它的意思。

### 4-1 正式交易條款第 3 條（建議修訂版）

**中文**
> 3. 商品保證｜以交付時為準，商品名稱、說明或商品標籤明列的條件均屬保證內容，包括寶可夢種類、數量，以及有標示的活動背景、球種、服裝、型態、等級、性別或體型。標示 Shiny、異色或色違，保證為異色；「色背」指色違並附該背景。標示 Hundo、Shundo 或 IV 100%，保證 IV 為 100%（Shundo 同時保證為異色）；標示 XXS 或 XXL，保證為該體型。色違保證依商品類型認定：（一）單隻商品標有色違標籤，保證為異色；（二）套組、同帳或組合包商品標示「全色違」者，內含每一隻均保證為異色；（三）標示「含色違」者，只保證說明中逐隻標明為色違的寶可夢；（四）未標示色違的商品，不保證為異色。未指定的 IV、體型、寶可夢等級、身高、體重、帳號等級及隊伍顏色均為隨機。

**English**
> 3. Guarantee | As at delivery, every condition stated in the item name, description or product tags is guaranteed, including the Pokémon species and quantity, and any stated event background, ball, costume, form, level, gender or size. "Shiny", "異色" or "色違": guaranteed shiny; "色背" means shiny with that background. "Hundo", "Shundo" or "IV 100%": guaranteed 100% IV ("Shundo" is also guaranteed shiny). "XXS" or "XXL": guaranteed that size. The shiny guarantee by item type: (1) a single-Pokémon item with the shiny tag is guaranteed shiny; (2) in a set, same-account item or bundle marked "all shiny", every Pokémon is guaranteed shiny; (3) in one marked "includes shiny", only the Pokémon individually marked as shiny in the description are guaranteed; (4) an item not marked as shiny is not guaranteed shiny. IV, size, Pokémon level, height, weight, account level and team colour not stated are random.

與正式第 3 條（版本 2026-12-12，中英文）相比的修改，英文是以正式英文條文為底改寫：
- 加入「商品標籤」作為保證依據，並加入「色違」用詞。
- 補上「色背」的意思。
- 新增色違認定的（一）到（四）款。
- 原本的「Shiny、異色或 Shundo 保證異色」改寫成「Shundo 同時保證為異色」，意思不變。
- 其餘文字照舊。

### 4-2 結帳頁「交易條款重點」第 2 點（checkout.html／checkout-review.html，網站文字）

- **現行**：「保證什麼：一定是商品名稱寫的寶可夢；名稱有色違（Shiny）／百（Hundo）／特殊尺寸（XXL／XXS）等才保證，其他數值皆為隨機。」
- **建議（中文）**：「保證什麼：一定是商品寫的寶可夢；名稱、說明或標籤寫色違（Shiny）／百（Hundo）／特殊尺寸（XXL／XXS）才保證。單隻有色違標籤即保證異色；套組標「全色違」每隻都是異色，標「含色違」只保證逐隻標明的那幾隻；其他數值皆為隨機。」
- **建議（英文）**：「What is guaranteed: always the Pokémon listed; shiny, hundo or a special size (XXL/XXS) only when the name, description or tags say so. A single item with the shiny tag is guaranteed shiny; in a set marked "all shiny" every Pokémon is shiny, and in one marked "includes shiny" only the Pokémon marked individually are. Everything else is random.」
- 套用方式：等 Jacky 驗收條款後，另開 PR 修改，並同步更新 tests/password-eye.test.mjs 裡現行文案的斷言（更新斷言，不刪除測試）。

### 4-3 購買須知（guide.html 第 06 節「商品保證範圍」）

- 條文本身是從正式條款即時引用第 3～5 條，條款一改，這頁就會跟著更新，不需要另外改。
- 導讀句建議從「保證範圍以下方條款為準。」改為：
  - 中：「單隻商品有色違標籤即保證為異色；套組標『全色違』每隻都是異色，標『含色違』只保證逐隻標明的那幾隻。完整保證範圍以下方條款為準。」
  - 英：「A single item with the shiny tag is guaranteed shiny. In a set marked "all shiny" every Pokémon is shiny; in one marked "includes shiny" only the Pokémon marked individually are. The clauses below set out the full guarantee.」
- 導讀句要等正式條款套用後再改，避免網站文字和條款不一致。

### 4-4 色違認定方式

| 商品類型 | 認定依據 | 保證範圍 |
|---|---|---|
| 單隻商品 | 有「色違」標籤，或名稱、說明寫 Shiny／異色／色違／色背／Shundo | 那一隻是異色 |
| 全色違套組（同帳、組合包） | 說明寫「✨ 全色違，共 N 隻」，或已列入 PRODUCT-LISTING-RULES 的全色違清單 | 每一隻都是異色 |
| 混合（含色違）套組 | 說明逐隻標明色違 | 只有標明的那幾隻 |
| 非色違商品 | 沒有色違標籤，名稱和說明也沒寫 | 不保證異色 |

- 目前狀況：單隻色違商品 271 件；全色違套組 24 件（都已確認）；混合套組 0 件。
- 「全色違」只代表每一隻都是異色，不代表全部同帳交付；交付方式依條款第 15、16 條。

### 4-5 未來新增商品的核對規則

規則寫在 docs/PRODUCT-LISTING-RULES.md 第三節，摘要如下：
- 單隻商品確認是異色才加色違標籤。
- 套組要先問 Jacky 是全色違還是含色違，沒確認就不推定。
- 上架後回讀公開目錄，在 PROGRESS.md 記錄所有變動的欄位。

## 5. 套用前需要 Jacky 做的事
1. （已完成）12/14 選 A，正式採用；套組規則已定。
2. （已完成）24 件套組都確認為全色違（12/14 第三輪）。
3. 驗收 4-1 到 4-3 的文字。驗收後由 Jacky 在後台套用第 3 條（會產生新的條款版本）；網站文字另開 PR。
4. 決定：24 件全色違套組的說明，要不要補上「✨ 全色違，共 N 隻」（目前 16 件說明是空白）。補寫要逐件授權，不批次修改。
5. 抽查或全查 271 件單隻商品的色違標籤（清單見 docs/shiny-audit-20261214.md 第三節）。

## 6. 第六輪相容修訂（2026-12-15，GPT 第六輪複審，未套用）

> 只改文件。不批次修改商品，不改正式條款，也不擴大未標示商品的保證範圍。

### 6-1 漏洞在哪裡

依 data/catalog-snapshot.json（12/15），已確認的 24 件全色違套組情況如下：

| 狀況 | 件數 | 商品 |
|---|---|---|
| 有「色違」標籤，說明寫「✨ 全色違」 | 4 | WJ-0153、0244、0245、0246 |
| 有「色違」標籤，說明寫異色，但沒有「全色違」字樣 | 4 | WJ-0350、0351、0368、0384 |
| 只有「色違」標籤，名稱和說明都沒寫 | 16 | WJ-0002、0009、0010、0013、0018、0019、0020、0022、0024、0051、0052、0105、0140、0147、0179、0276 |

4-1 草稿的（二）款只認「標示全色違」的套組，所以上表後兩列共 20 件不符合任何一款：
- （一）款只適用單隻商品；
- （二）款要求寫「全色違」；
- （三）款要求寫「含色違」；
- 它們又有色違標籤，所以也不屬於（四）款。

結果是這 20 件買家拿不到明確保證，而且和 Jacky 已確認的事實（24 件都是全色違）不一致。

### 6-2 三種補法

| 方案 | 做法 | 評分 |
|---|---|---|
| A（建議） | （二）款改為「有色違標籤或標示全色違的套組，每隻都保證異色；但說明標示『含色違』的，依（三）款」 | 8／10 |
| B | （二）款維持只認「全色違」字樣；先由 Jacky 逐件授權，替 20 件補寫「✨ 全色違，共 N 隻」，補完才套用條款 | 6／10 |
| C | 條款引用一份公開的「全色違套組清單」 | 4／10 |

**A**
- 加分：
  - 24 件立即符合，不必改任何商品；
  - 目前快照中有色違標籤的套組正好就是這 24 件，都已確認全色違，所以實際保證範圍沒有超出事實；
  - 沒有標籤的商品不受影響。
- 扣分：
  - 以後如果有人替「混合套組」加了色違標籤，卻忘了寫「含色違」，就會變成每隻都保證；
  - 需要靠上架規則（6-3）擋住。

**B**
- 加分：每件說明都寫得最清楚。
- 扣分：
  - 要改 20 件商品說明（需要逐件授權，Claude 不能批次改）；
  - 補完之前條款不能套用；
  - 漏改一件就會留下漏洞。

**C**
- 扣分：清單要另外維護和公開，買家要對照兩個地方，最容易不同步。

### 6-3 建議條文（取代 4-1 的（二）款，其餘照 4-1）

**中文（二）**
> （二）套組、同帳或組合包商品標有色違標籤，或名稱、說明標示「全色違」者，內含每一隻均保證為異色；但說明標示「含色違」者，依第（三）款辦理。

**English (2)**
> (2) In a set, same-account item or bundle that has the shiny tag or is marked "all shiny" in its name or description, every Pokémon is guaranteed shiny, unless the description says "includes shiny", in which case item (3) applies.

認定方式（取代 4-4 的表格）：

| 商品類型 | 認定依據 | 保證範圍 |
|---|---|---|
| 單隻商品 | 有色違標籤，或名稱、說明寫 Shiny／異色／色違／色背／Shundo | 那一隻是異色 |
| 現有 24 件套組 | 都有色違標籤，依（二）款 | 每一隻都是異色（不必改商品） |
| 以後的全色違套組 | 加色違標籤，說明第一行寫「✨ 全色違，共 N 隻」 | 每一隻都是異色 |
| 以後的混合套組 | 說明第一行寫「含色違（只有標 ✨ 的是異色）」，逐隻標 ✨ | 只有標明的那幾隻 |
| 沒有色違標籤，也沒寫 | — | 不保證異色 |

### 6-4 以後上架規則（補到 PRODUCT-LISTING-RULES 第三節，套用條款時一起生效）

1. 全色違套組：Jacky 確認後，加色違標籤，說明第一行寫「✨ 全色違，共 N 隻」。
2. 混合套組：
   - 說明第一行先寫「含色違（只有標 ✨ 的是異色）」，逐隻標 ✨，之後才可以加色違標籤（方便搜尋）；
   - 沒有這一行就不能加標籤。
3. 沒確認的套組：不加色違標籤，也不寫異色。
4. 上架後回讀公開目錄，核對三件事：
   - 套組有色違標籤時，說明是否寫了「全色違」或「含色違」；
   - 這三種情況以外的組合不得上架；
   - 在 PROGRESS.md 記錄所有變動欄位。
5. 現有 24 件不受第 4 點影響。它們已由 Jacky 確認全色違，依（二）款就成立。說明要不要補「✨ 全色違」由 Jacky 決定，可以逐件慢慢補，不影響保證。

### 6-5 三處文字同步更新計畫

| 位置 | 現在（#178 d748c1e 之後） | 套用後 |
|---|---|---|
| 正式條款第 3 條（Supabase 後台，2026-12-12 版） | 「商品名稱或說明明列的條件…標示 Shiny、異色或 Shundo，保證為異色」 | 4-1＋6-3 的版本（產生新條款版本） |
| 結帳頁「交易條款重點」第 2 點 | 「保證什麼：商品名稱或說明明列的條件均有保證。色違（Shiny）、百（Hundo）及特殊尺寸（XXL／XXS）的認定請見完整條款第 3 條。」 | 只把「商品名稱或說明」改成「商品名稱、說明或標籤」（英文 item name or description → item name, description or tags），其餘不動 |
| 購買須知 06 節導讀句 | 「保證範圍以下方條款為準。」（條文即時引用第 3～5 條，會自動更新） | 「有色違標籤的單隻商品和套組都保證為異色；套組標『含色違』的，只保證逐隻標明的那幾隻。完整保證範圍以下方條款為準。」 |

- 結帳頁摘要已在 #178 改成「請見完整條款第 3 條」。所以條款先改、網站晚一點改，也不會互相矛盾：摘要只會比條款少寫「標籤」，而且明講以第 3 條為準。

**執行順序**
1. Jacky 驗收 6-3（或選 B／C）。
2. Claude 另開草稿 PR：
   - 結帳摘要改「名稱、說明或標籤」；
   - 購買須知導讀句；
   - 上架規則；
   - 更新 tests/password-eye.test.mjs 的斷言（只更新斷言，不刪測試）。
   - 不合併。
3. Jacky 在後台套用第 3 條，產生新條款版本。
4. 同一天合併第 2 步的 PR（由 Jacky／GPT 決定）。
5. 驗收：
   - 結帳頁顯示新版本號，勾選同意時看到新第 3 條；
   - 購買須知 06 節引用新文字；
   - 舊訂單維持當時同意的版本。

### 6-6 決定（2026-12-15）

Jacky 回覆「你處理」，由 Claude 選定 **方案 A**。

- 網站文字已開草稿 PR #184，內容是結帳摘要和購買須知導讀句，須先套用第 3 條才可合併。
- 上架規則已寫入 PRODUCT-LISTING-RULES 第三節。
- 正式條款仍未套用：要由 Jacky 在後台貼上 6-7 的全文，並產生新版本。Claude 不代為套用。

### 6-7 套用用全文（4-1 加 6-3 合併後的版本，可直接貼到後台第 3 條）

**中文**
> 3. 商品保證｜以交付時為準，商品名稱、說明或商品標籤明列的條件均屬保證內容，包括寶可夢種類、數量，以及有標示的活動背景、球種、服裝、型態、等級、性別或體型。標示 Shiny、異色或色違，保證為異色；「色背」指色違並附該背景。標示 Hundo、Shundo 或 IV 100%，保證 IV 為 100%（Shundo 同時保證為異色）；標示 XXS 或 XXL，保證為該體型。色違保證依商品類型認定：（一）單隻商品標有色違標籤，保證為異色；（二）套組、同帳或組合包商品標有色違標籤，或名稱、說明標示「全色違」者，內含每一隻均保證為異色；但說明標示「含色違」者，依第（三）款辦理；（三）標示「含色違」者，只保證說明中逐隻標明為色違的寶可夢；（四）未標示色違的商品，不保證為異色。未指定的 IV、體型、寶可夢等級、身高、體重、帳號等級及隊伍顏色均為隨機。

**English**
> 3. Guarantee | As at delivery, every condition stated in the item name, description or product tags is guaranteed, including the Pokémon species and quantity, and any stated event background, ball, costume, form, level, gender or size. "Shiny", "異色" or "色違": guaranteed shiny; "色背" means shiny with that background. "Hundo", "Shundo" or "IV 100%": guaranteed 100% IV ("Shundo" is also guaranteed shiny). "XXS" or "XXL": guaranteed that size. The shiny guarantee by item type: (1) a single-Pokémon item with the shiny tag is guaranteed shiny; (2) in a set, same-account item or bundle that has the shiny tag or is marked "all shiny" in its name or description, every Pokémon is guaranteed shiny, unless the description says "includes shiny", in which case item (3) applies; (3) in one marked "includes shiny", only the Pokémon individually marked as shiny in the description are guaranteed; (4) an item not marked as shiny is not guaranteed shiny. IV, size, Pokémon level, height, weight, account level and team colour not stated are random.

### 6-8 原待決定事項（保留紀錄）

- 選 A、B 或 C（建議 A）。
- 選 A 時，24 件套組說明要不要補「✨ 全色違」：可補可不補，不影響保證。
