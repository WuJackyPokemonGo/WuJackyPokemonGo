# 日文、韓文商品名稱：做法、出處、對不到的清單（2026-12-26）

355 件商品：畫面用當地名稱的日文 306 件、韓文 302 件（其中查不到官方寫法的活動、球隊、裝扮專有名稱保留英文）；日文 49 件、韓文 53 件整個名稱維持英文。

## 做法

- 只改畫面。商品資料、訂單、後台、結帳頁、傳給 LINE 的文字都不變。
- 目錄、詳情、購物車、追蹤清單：當地名稱在上，英文原名小字在下。首頁和圖鑑只換名稱。
- 剩下的英文如果是一般說明（Background、Set、Costume、Species、Form 等），換一半會讀不通，所以整個名稱維持英文，下面小字放當地的寶可夢名。搜尋兩種寫法都找得到。
- 其他語言不變。首頁和圖鑑切到日文、韓文才載入對照表（assets/product-names.bundle.js）。
- 新增名稱：先查官網日文、韓文頁，再加到 product-local-names.mjs；查不到寫 null，不自己翻。

## 出處

- 寶可夢名：pokemon-names.mjs（PokeAPI 整理的官方名）。
- 活動、背景、隊伍名：pokemongo.com 的 /ja、/ko 頁面，2026-12-26 逐頁對照。例：Dark Skies＝紫黒の空／자흑의 하늘（/gofestmaxfinale）、Into the Wild＝ワイルドウィーク／와일드 위크（/news/into-the-wild-2026）、Ancients Recovered＝過去の残像／과거의 잔상（/news/go-pass-ancients-recovered-2025）、Pokémon Horizons 活動＝テレビアニメコラボ／애니메이션 콜라보（/news/pokemon-horizons-celebration-event-2026）。
- 球種、招式、樣子：PokeAPI 的遊戲文字；韓文紀念球用官網寫法 프리미어볼。
- 性別、尺寸、幾隻一套這類說明是一般用語，不是官方名稱，建議請母語者看過。

## 裝扮官方寫法（2026-12-27 補）

之前寫這些「日韓都查不到」不正確，官網有。同一句英文在不同寶可夢的日韓寫法不同，所以連寶可夢一起對。

| 商品 | 日文 | 韓文 | 官網頁 |
|---|---|---|---|
| WJ-0377、WJ-0056 皮卡丘 | ハットとケープ | 해트와 케이프 | /news/halloween-part-1-2026 |
| WJ-0057 超音蝠 | トップハット | 톱 해트 | 同上 |
| WJ-0054、WJ-0055 來悲茶 | リボン | 리본 | 同上 |
| WJ-0058 波加曼、WJ-0059 隨風球 | ハロウィンいたずら飾り | 핼러윈 기념 모자 | 同上 |
| WJ-0061 木木梟 | ハロウィン衣装 | 핼러윈 의상 | /news/halloween-part-2-2026 |
| WJ-0062 呱呱泡蛙 | 魔女の帽子 | 마녀모자 | /news/halloween-part-2-2025 |
| WJ-0008 皮卡丘 | 查不到（日文頁沿用韓文） | 주황색 한복 | /news/pikachu-autumn-picnic-korea-2026 |

- 官網寫法沒有「萬聖節」字樣的，前面加官網活動名用的 ハロウィン／핼러윈。
- 來悲茶的韓文真品、贗品樣子名查不到，韓文整個名稱維持英文，小字放 데인차。
- 未確認：WJ-0060 耿鬼（官網只寫「飾りをつけた」「장식을 단」，無法確定是同一款）、WJ-0037～0039 月光皮皮，保留英文。

## 日文、韓文都查不到，保留英文

| 英文 | 件數 | 商品 |
|---|---|---|
| Champion Background | 28 | WJ-0369、WJ-0385、WJ-0386 |
| Summer Style | 8 | WJ-0179、WJ-0173、WJ-0176 |
| ESA World Space Week | 7 | WJ-0261、WJ-0262、WJ-0259 |
| Mexico City Día de Muertos 2026 | 6 | WJ-0378、WJ-0379、WJ-0066 |
| Pokémon Night Out London 2026 | 5 | WJ-0381、WJ-0086、WJ-0085 |
| 10th Anniversary Global Research | 4 | WJ-0027、WJ-0277、WJ-0026 |
| Pokémon Night Out Los Angeles 2026 | 4 | WJ-0042、WJ-0043、WJ-0045 |
| Batik Shirt | 3 | WJ-0382、WJ-0383、WJ-0040 |
| Moonlight | 3 | WJ-0037、WJ-0038、WJ-0039 |
| Pikachu's Indonesia Journey 2026 | 2 | WJ-0382、WJ-0383 |
| Champion Background Set - Eight Species | 2 | WJ-0368、WJ-0384 |
| Champion Background Set - Six Species | 2 | WJ-0351、WJ-0350 |
| Mexico Día de Muertos 2026 | 2 | WJ-0064、WJ-0067 |
| Kurta | 2 | WJ-0115、WJ-0180 |
| India Festival of Lights 2026 | 2 | WJ-0115、WJ-0112 |
| Taipei Floral Picnic | 2 | WJ-0090、WJ-0117 |
| Fashion Week | 2 | WJ-0077、WJ-0076 |
| Road Trip 2025 | 1 | WJ-0179 |
| City Set | 1 | WJ-0179 |
| Road Trip 2025 Paris | 1 | WJ-0173 |
| Road Trip 2025 Valencia | 1 | WJ-0176 |
| Road Trip 2025 Berlin | 1 | WJ-0175 |
| Road Trip 2025 Cologne | 1 | WJ-0178 |
| Road Trip 2025 London | 1 | WJ-0172 |
| Road Trip 2025 The Hague | 1 | WJ-0174 |
| Road Trip 2025 Manchester | 1 | WJ-0177 |
| Cempasúchil Crown | 1 | WJ-0182 |
| ESA World Space Week Astronaut | 1 | WJ-0010 |
| Belgium | 1 | WJ-0261 |
| Spain | 1 | WJ-0262 |
| France | 1 | WJ-0259 |
| United Kingdom | 1 | WJ-0257 |
| Netherlands | 1 | WJ-0260 |
| No Background | 1 | WJ-0268 |
| Germany | 1 | WJ-0258 |
| Pokémon GO | 1 | WJ-0053 |
| Festival of Colors 2026 India Background | 1 | WJ-0019 |
| Costumes | 1 | WJ-0019 |
| Saree | 1 | WJ-0112 |
| Witch Hat | 1 | WJ-0181 |
| Flower Hat | 1 | WJ-0090 |
| PokéXciting! 4 Afro Colors with Location Backgrounds | 1 | WJ-0009 |
| Bundle 2 | 1 | WJ-0244 |
| Bundle 3 | 1 | WJ-0245 |
| Bundle 4 | 1 | WJ-0246 |
| EXPO 2025 Osaka | 1 | WJ-0002 |
| LEGO Pokémon 2026 Collaboration | 1 | WJ-0021 |
| San Diego Comic-Con Málaga 2026 | 1 | WJ-0041 |
| National Trust 27 Backgrounds | 1 | WJ-0024 |
| Dynamax Community Special Background | 1 | WJ-0079 |
| Mega Evolution Paris | 1 | WJ-0006 |
| NFL Arizona Cardinals 2026 | 1 | WJ-0319 |
| India Festival of Colors 2026 | 1 | WJ-0180 |
| Spooky Festival Costume | 1 | WJ-0060 |
| Halloween Headband | 1 | WJ-0126 |
| Kalos Starters | 1 | WJ-0051 |
| Bundle 1 | 1 | WJ-0153 |
| Snorkel Costume | 1 | WJ-0012 |
| Cowboy Hat | 1 | WJ-0078 |
| Pop Star costume | 1 | WJ-0070 |
| Rock Star costume | 1 | WJ-0071 |
| Toyama All-Star Game | 1 | WJ-0339 |
| Red Party Hat | 1 | WJ-0366 |
| Jakarta Car Free Day | 1 | WJ-0366 |
| Scarf | 1 | WJ-0367 |
| Taipei Children's Amusement Park | 1 | WJ-0367 |

## 只有日文查不到

| 英文 | 件數 | 商品 |
|---|---|---|
| Orange Hanbok Korea | 1 | WJ-0008 |
| Pyeongchang Winter Festival 2026 | 2 | WJ-0082、WJ-0083 |
| Yeouido Cherry Blossom Festival 2025 Background | 2 | WJ-0015、WJ-0014 |
| Snowflake Beanie | 1 | WJ-0082 |
| FC Seoul 2026 | 1 | WJ-0046 |

## 只有韓文查不到

各縣人孔蓋（… Pokelids，41 件）：韓文官網沿用英文。其他：

| 英文 | 件數 | 商品 |
|---|---|---|
| Minato | 3 | WJ-0353、WJ-0357、WJ-0358 |
| Pokémon Pokopia | 3 | WJ-0360、WJ-0361、WJ-0362 |
| PokéPark KANTO | 3 | WJ-0363、WJ-0364、WJ-0365 |
| ANA Pokémon Jet Background | 2 | WJ-0004、WJ-0003 |
| Shinagawa | 2 | WJ-0354、WJ-0356 |
| Koto | 2 | WJ-0355、WJ-0359 |
| Pokémon Center 2026 Location Background | 1 | WJ-0022 |
| Antique Form | 1 | WJ-0055 |
| Phony Form | 1 | WJ-0054 |
| Pokémon Astronomical Observatory 2025 Background | 1 | WJ-0017 |
| Yomiuri Giants | 1 | WJ-0329 |
| Tohoku Rakuten Golden Eagles | 1 | WJ-0330 |
| Hanshin Tigers | 1 | WJ-0331 |
| Hiroshima Toyo Carp | 1 | WJ-0332 |
| Fukuoka SoftBank Hawks | 1 | WJ-0333 |
| Saitama Seibu Lions | 1 | WJ-0334 |
| Orix Buffaloes | 1 | WJ-0335 |
| Chiba Lotte Marines | 1 | WJ-0336 |
| Yokohama | 1 | WJ-0337 |
| BayStars | 1 | WJ-0337 |
| Tokyo Yakult Swallows | 1 | WJ-0338 |
| Hokkaido Nippon-Ham Fighters | 1 | WJ-0340 |
| Chunichi Dragons | 1 | WJ-0341 |
