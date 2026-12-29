// 首頁頁尾「隱私說明」新增的兩段。文字由 Jacky 確認後才上線；改字要九種語言一起改。
import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
import {labels} from '../storefront-locale.mjs';import {additionalLocales,translatedLabel} from '../storefront-translations.mjs';
const note=/<details class="privacy-note">[\s\S]*?<\/details>/.exec(readFileSync(new URL('../index.html',import.meta.url),'utf8'))[0],texts=[...note.matchAll(/<p>([^<]+)<\/p>/g)].map(m=>m[1]);
test('原本的說明保留，後面接兩段：結帳步驟的暫時記錄、匿名估算人數',()=>{assert.match(note,/<\/summary>匿名統計只累計瀏覽與清單操作/);assert.equal(texts.length,2);
 for(const s of ['登入會員','結帳步驟和最後動作時間','離開或完成下單就移除','約 5 分鐘後不再顯示','不保留歷史紀錄'])assert.ok(texts[0].includes(s),s);for(const s of ['最近 5 分鐘','不會知道是誰','停用匿名統計後就不會計入'])assert.ok(texts[1].includes(s),s)});
test('兩段九種語言都有，5 分鐘沒有翻掉',()=>{for(const k of texts){assert.match(labels[k]??'',/5 minutes/);for(const l of additionalLocales){const v=translatedLabel(k,l);assert.ok(v,l);assert.match(v,/5/);if(l!=='ja')assert.doesNotMatch(v,/[\u4e00-\u9fff]/)}}});
