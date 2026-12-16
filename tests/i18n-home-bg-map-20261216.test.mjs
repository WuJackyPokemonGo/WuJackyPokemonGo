// 首頁、背景圖鑑、地圖的 tr() 字串在 ja～pt 都要有翻譯，不能退回英文。
import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
import {translatedLabel,additionalLocales} from '../storefront-translations.mjs';
test('首頁、背景圖鑑、地圖的 tr() 字串七種語言都有翻譯',()=>{
 const missing=[];
 for(const f of ['home-refresh.mjs','backgrounds.mjs','backgrounds-map.mjs']){
  const s=readFileSync(new URL('../'+f,import.meta.url),'utf8');
  for(const m of s.matchAll(/\btrf?\(\s*(['"])((?:(?!\1).)+)\1\s*,/g)){const k=m[2];if(k.includes('${'))continue;
   for(const l of additionalLocales)if(!translatedLabel(k,l))missing.push(`${f} ${l} ${k}`);}
 }
 assert.deepEqual(missing,[]);
});
test('這三頁的翻譯沒有殘留中文（日文以外）',()=>{
 const bad=[];
 for(const f of ['home-refresh.mjs','backgrounds.mjs','backgrounds-map.mjs']){
  const s=readFileSync(new URL('../'+f,import.meta.url),'utf8');
  for(const m of s.matchAll(/\btrf?\(\s*(['"])((?:(?!\1).)+)\1\s*,/g))for(const l of additionalLocales.filter(l=>l!=='ja')){const v=translatedLabel(m[2],l);if(v&&/[\u4e00-\u9fff]/.test(v))bad.push(l+' '+m[2]+' → '+v)}
 }
 assert.deepEqual(bad,[]);
});
