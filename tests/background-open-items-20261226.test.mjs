// 「官方活動已核對」和「未確認」不能互相矛盾：有沒確認的細項，要在 open_items 寫清楚是哪一項。
import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
const read=f=>readFileSync(new URL('../'+f,import.meta.url),'utf8'),data=JSON.parse(read('data/backgrounds.json')),byId=id=>data.records.find(r=>r.background_id===id);
const SHOWN=['date_note_zh','artwork_note_zh','method_zh','return_note_zh'],UNSURE=/未確認|待確認|待核對|尚未證實|仍待公告/;
export const contradicts=r=>r.verification==='official-event-confirmed'&&!r.open_items_zh&&(['artwork_status','method_status'].some(k=>['pending','unconfirmed'].includes(r[k]))||SHOWN.some(f=>UNSURE.test(r[f]??'')));
test('整筆寫「官方活動已核對」時，未確認的細項一定有說明',()=>{
 assert.deepEqual(data.records.filter(contradicts).map(r=>r.background_id),[]);
 assert.ok(contradicts({verification:'official-event-confirmed',method_zh:'調查未確認附背景。'}));assert.ok(!contradicts({verification:'official-event-confirmed',method_zh:'團體戰有機會取得。'}));
 for(const r of data.records){assert.equal(!!r.open_items_zh,!!r.open_items_en,r.background_id);if(r.open_items_zh)assert.ok(r.open_items_zh.length>8&&['official-event-confirmed','catalog-crosschecked'].includes(r.verification),r.background_id)}
});
test('現存官方頁沒寫到背景的 15 筆是名錄交叉核對，不寫成官方否認；至少兩份名錄',()=>{
 for(const id of ['0065','0066','0080','0285','0196','0197','0198','0199','0200','0062','0063','0034','0011','0122','0123']){const r=byId('BG-'+id);assert.equal(r.verification,'catalog-crosschecked',id);assert.ok(new Set(r.catalog_sources).size>=2,id);assert.ok(r.open_items_zh,id);assert.doesNotMatch(r.open_items_zh,/官方沒有這款|官方未推出/)}
});
test('每年換內容的固定網址不當長期證據：GO Tour、曠野地帶舊場次至少有一個 /news/ 公告，2026 的不再連到固定頁',()=>{
 for(const r of data.records){const o=r.official_sources??[];if(o.some(u=>/pokemongo\.com\/(?:[a-z-]+\/)?(?:gotour|gowildarea|gofest)\b/i.test(u))&&r.verification==='official-event-confirmed'&&/GO Tour 2026|Wild Area/.test(r.name_en))assert.ok(o.some(u=>/\/news\//.test(u)),r.background_id);
  assert.ok(!o.some(u=>/\/gotour\/(?:global|tainan|losangeles)/.test(u)),r.background_id)}
});
test('官方頁只寫到部分取得方式：其餘寫明依名錄；檔頭來源不留下架的玩法頁',()=>{
 for(const id of ['0241','0242','0243']){const r=byId('BG-'+id);assert.equal(r.verification,'official-event-confirmed');assert.match(r.open_items_zh,/依名錄/);assert.match(r.open_items_en,/follow(s)? catalogs/)}
 assert.match(byId('BG-0070').open_items_zh,/電龍/);assert.ok(!data.sources.some(u=>u.includes('/gotour/tainan/gameplay')));
 assert.ok(byId('BG-0196').official_sources.includes('https://pokemongo.com/en/news/city-safari-brisbane-know-before-you-go'));
});
test('counts 和資料一致（即將推出另計）',()=>{const n={};for(const r of data.records){const k=r.release_state==='upcoming'?'upcoming':r.verification;n[k]=(n[k]??0)+1}assert.deepEqual(data.counts,n)});
test('詳情在徽章後面顯示細項；九種語言都有標題',()=>{
 assert.match(read('backgrounds.mjs'),/addInfo\(badgeText\(backgroundState\(r\),r\)\);addInfo\(openItems\(r\),'open-items'\)/);
 const t=read('backgrounds-translations.mjs');for(const k of ['尚未確認的細項：','核對說明：'])assert.equal(t.match(new RegExp(`'${k}':\\[([^\\]]+)\\]`))[1].split("','").length,7,k);
});
