// 離線翻譯檢查（F 組，2026-12-17）：只讀原始碼，不連網、不改資料。
// 用法：node scripts/translation-check.mjs [--json]
// 檢查 storefront-translations.mjs／backgrounds-translations.mjs 的七語對照表，以及前台程式 tr('中文','English') 的英文。
import {readFileSync, readdirSync} from 'node:fs';
import {additionalLocales} from '../storefront-translations.mjs';
import {backgroundLabels} from '../backgrounds-translations.mjs';

const HAN = /[\u3400-\u9fff]/;                 // 漢字（日文可合法使用，不檢查 ja）
const KANA_HANGUL = /[\u3040-\u30ff\uac00-\ud7af]/;
// 已知同義：{more} 與 {n}（背景地圖「等 {n} 款／+{more}」刻意不同算法）、「24/7」視為 24。
const tokens = s => [...String(s).replace(/\{more\}/g,'{n}').replace(/24\/7/g,'24').matchAll(/\{[a-z_]+\}|<\/?[a-z]+[^>]*>|NT\$|\d+(?:[.,]\d+)?/gi)].map(m => m[0]).sort().join(' ');
const issues = [];
const add = (type, where, key, detail='') => issues.push({type, where, key, detail});

function loadRows(file, name) {
  const src = readFileSync(file, 'utf8');
  const keys = [...src.matchAll(/^\s*(['"])(.+?)\1\s*:\s*\[/gm)].map(m => m[2]);
  const seen = new Map();
  for (const k of keys) seen.set(k, (seen.get(k) || 0) + 1);
  for (const [k, n] of seen) if (n > 1) add('重複 key', file, k, `${n} 次（後者覆蓋前者）`);
  return {keys, name};
}
const sf = loadRows('storefront-translations.mjs');
loadRows('backgrounds-translations.mjs');
const rows = await import('../storefront-translations.mjs').then(m => m.translatedLabel);
const allKeys = new Set([...sf.keys, ...Object.keys(backgroundLabels)]);

for (const key of allKeys) {
  const values = additionalLocales.map(l => rows(key, l));
  values.forEach((v, i) => {
    const loc = additionalLocales[i];
    if (v == null || String(v).trim() === '') return add('缺譯', loc, key);
    if (loc !== 'ja' && loc !== 'ko' && HAN.test(v)) add('其他語言出現中文', loc, key, v);
    if (loc === 'ko' && HAN.test(v)) add('其他語言出現中文', loc, key, v);
    if (!['ja', 'ko'].includes(loc) && KANA_HANGUL.test(v)) add('語言放錯欄', loc, key, v);
    if (tokens(key) !== tokens(v)) add('變數／數字／HTML 不一致', loc, key, `${tokens(key)} ≠ ${tokens(v)}`);
    if (/shiny/i.test(v) && !['es', 'pt', 'id', 'vi'].includes(loc)) add('Shiny 未譯', loc, key, v);
  });
}

// 前台 tr('中文','English')：英文不能有中文；七語表沒有的句子會退回英文（fallback）。
const files = readdirSync('.').filter(f => f.endsWith('.mjs') && !f.includes('admin') && !/^(crm|customers|finance|operations|cloud|checkout-admin|data-|backgrounds-admin)/.test(f));
let trCalls = 0, fallback = 0, zhEnOnly = 0;
const fallbackKeys = new Set();
for (const f of files) {
  const src = readFileSync(f, 'utf8');
  // 結帳、會員、購買須知目前設計就只有中英兩語，tr() 不查七語表，不算缺譯。
  const twoLang = /const tr=\(zh,en\)=>locale==='zh'\?zh:en/.test(src);
  for (const m of src.matchAll(/\btr\(\s*'((?:[^'\\]|\\.)*)'\s*,\s*'((?:[^'\\]|\\.)*)'\s*\)/g)) {
    trCalls++;
    const [, zh, en] = m;
    if (HAN.test(en)) add('英文介面出現中文', f, zh, en);
    if (tokens(zh) !== tokens(en)) add('變數／數字／HTML 不一致', `${f}(en)`, zh, `${tokens(zh)} ≠ ${tokens(en)}`);
    if (twoLang) zhEnOnly++;
    else if (!allKeys.has(zh)) { fallback++; fallbackKeys.add(`${f}｜${zh}`); }
  }
}

const byType = issues.reduce((a, i) => (a[i.type] = (a[i.type] || 0) + 1, a), {});
if (process.argv.includes('--json')) {
  console.log(JSON.stringify({rows: allKeys.size, trCalls, zhEnOnly, fallback, byType, issues, fallbackKeys: [...fallbackKeys]}, null, 2));
} else {
  console.log(`七語對照表 ${allKeys.size} 句；前台 tr() ${trCalls} 處：${zhEnOnly} 處在只有中英的頁面（結帳、會員、購買須知），${fallback} 處在多語頁面但不在對照表（日韓越泰印西葡會顯示英文）。`);
  console.log('問題統計：', byType);
  for (const i of issues) console.log(`- [${i.type}] ${i.where}｜${i.key}${i.detail ? '｜' + i.detail : ''}`);
}
