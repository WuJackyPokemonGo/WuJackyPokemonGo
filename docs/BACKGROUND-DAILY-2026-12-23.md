# 2026-12-23 活動快訊補登

起始 main：43334167e288f37cf5e928fa18772bd763dd79e6。查核日期：2026-12-23（台灣）。英文與繁中官方頁都逐頁讀過，時間互相核對。

## 逐項結果

| 活動 | 處理 | 主活動時段 | 分開的時段 | 官方來源 |
| --- | --- | --- | --- | --- |
| 木守宮經典社群日 `season-25-2027-01-02` | 原位更新 | 1/2 當地 14:00–17:00 | 誘餌與進化招式到 21:00 | https://pokemongo.com/news/communitydayclassic-treecko-jan-2027 |
| 雪妖女極致超級團體戰日 `season-25-2027-01-09` | 原位更新 | 1/9 當地 14:00–17:00 | 遠距 20 次：台灣 1/9 08:00–1/10 12:00；全球大挑戰：台灣 1/9 09:00–1/10 12:00 | https://pokemongo.com/news/froslass-super-mega-raid-day-2027 |
| 炭小侍社群日 `season-25-2027-01-16` | 原位更新 | 1/16 當地 14:00–17:00 | 誘餌、交換、進化條件與招式到 21:00 | https://pokemongo.com/news/communityday-january-2027-charcadet |
| 超極巨千面避役補辦場 `gmax-inteleon-returns-2027` | 新增 | 1/17 當地 14:00–17:00，限 GMT+8～+14 | 探索粒子 00:00–17:00；遠距 20 次：台灣 1/17 08:00–17:00 | https://pokemongo.com/news/gmax-inteleon-returns |
| 極巨對戰日 `season-25-2027-01-23` | 原位更新 | 待確認（官方只公布日期） | 待確認 | https://pokemongo.com/news/save-the-date-s25 |
| GO Tour 阿羅拉：高雄 `go-tour-alola-kaohsiung-2027` | 新增 | 2/19–2/21 每日 09:00–17:00（台灣） | 究極之夜 17:00–19:00，另外售票 | https://pokemongo.com/en/gotour/kaohsiung |
| GO Tour 阿羅拉：洛杉磯 `go-tour-alola-los-angeles-2027` | 新增 | 2/19–2/21 每日 09:00–17:00 PST | 究極之夜 18:00–20:00 PST，另外售票 | https://pokemongo.com/en/gotour/losangeles |
| GO Tour 阿羅拉：全球 `go-tour-alola-global-2027` | 新增 | 2/27–2/28 每日當地 10:00–18:00 | 全員加成 00:00–23:59；特殊調查自 2/22 10:00 | https://pokemongo.com/en/gotour/global |
| 冬季遠足：暖身 `winter-marathon-warming-up-2027` | 新增 | 當地 1/5 10:00–1/11 20:00 | GO Pass 領獎到 1/13 20:00 | https://pokemongo.com/news/winter-marathon-warming-up-2027 |
| 出門釣魚中 `gone-fishing-2027` | 新增 | 當地 1/19 10:00–1/25 20:00 | GO Pass 領獎到 1/27 20:00 | https://pokemongo.com/news/gone-fishing-2027 |

## 待確認

- 1/23 極巨對戰日：LeekDuck 列超極巨顫弦蠑螈、當地 14:00–17:00（https://leekduck.com/events/gigantamax-toxtricity-max-battle-day-2027/ ）。找不到官方公告，寶可夢與時間不當成已確認。
- 1/2、1/16 社群日：官方確認有特殊背景，圖樣未公布，是否沿用 2026 年度背景（BG-0240）未說明，因此不連結 BG-0240，也不新建背景卡。
- 全球 GO Tour：入場券限時調查的索爾迦雷歐／露奈雅拉附特殊背景，圖樣未公布；團體戰是否附背卡未公告。
- 高雄、洛杉磯 GO Tour：內文沒有提到背景。究極之夜頁面的區塊代號含 location-background，但內容是限時調查與加成，不能當作發放證據。
- 雪妖女、千面避役補辦場：公告只提高遠距額度，未說明能否遠距參加。

## 狀態檢查

已結束的活動（12/1 熱帶樂園、12/5 千面避役、12/12–13 年終社群日、12/19 複製團體戰日、Champions、雅加達等）由程式依時間判定，前台都顯示「已結束」，不需改資料。資料欄位 release_state 是背景發放狀態，不是活動狀態。未推出的背景卡只有曼谷 BG-0279 與素材預覽 BG-0290，日期沒有過期。

## 範圍

測試 1112/1112、check-site、build、git diff --check 通過；390 與 1366 中英文實際打開 10 張卡片，沒有橫向溢出。

背景紀錄 283 筆與 counts 不變；活動 48 → 54 筆。商品、庫存、售價沒有改動。本輪沒有比對 PokéXperience 新圖樣，也沒有查正式站檔案。

## 同日第二次查核（21:30 台灣時間）

更正（2026-12-24）：官方已刪除馬尼拉公告中 1/23 超極巨顫弦蠑螈的時段說明，下表第 2 列與馬尼拉的時段調整作廢，見 BACKGROUND-DAILY-2026-12-24.md。

| 項目 | 處理 | 官方來源（發布時間，台灣） |
| --- | --- | --- |
| PokéXciting 馬尼拉（1/23–1/24，每日當地 10:00–22:00） | 更新既有卡片：集章、限時調查、超極巨對戰時段、交換加成。背景仍是既有的 BG-0194，沒有新背景 | https://pokemongo.com/en/news/event-manila-30th-anniversary-2027 （12/23 14:00） |
| 1/23 極巨對戰日 | 更新待確認說明：馬尼拉場官方寫明超極巨顫弦蠑螈、當地 14:00–17:00；全球場公告未發布，卡片時間仍只標日期 | 同上 |
| GO Tour 阿羅拉：全球 | 補「記憶碟碎片」與 3/1 起的特殊調查；日期不變，沒有新背景 | https://pokemongo.com/en/news/type-null-and-silvally （12/19 08:00） |

- 其餘 1 月活動、GO Tour 三場的日期和時間重讀官方英文頁，和卡片相同，沒有改期。
- GO Pass：1 月（1/5–2/2）沒有公告背景，未建卡：https://pokemongo.com/en/news/go-pass-january-2027
- 馬尼拉公告的繁中網址目前仍是英文內容，中文為自行翻譯。
- 待確認：1/30、2/6、2/13 的主角與時間，社群日、GO Tour 背景圖樣，曼谷場地點。
