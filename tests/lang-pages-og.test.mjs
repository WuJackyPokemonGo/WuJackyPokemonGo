import test from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';
import {LANGS,OG,langPage} from '../scripts/build-lang-pages.mjs';
// 語言短網址（wujacky.com/en 等）貼到社群時要有自己語言的分享預覽。
test('語言短網址：每種語言都有分享標題、說明、大圖，且檔案是最新的',async()=>{
 for(const lang of LANGS){
  const html=langPage(lang),[,,title]=OG[lang];
  for(const p of ['og:title','og:description','og:image','og:url'])assert.match(html,new RegExp(`property="${p}" content="[^"]+"`),`${lang} ${p}`);
  assert.match(html,/name="twitter:card" content="summary_large_image"/);
  assert.ok(html.includes(`content="https://wujacky.com/${lang}/"`));
  assert.ok(html.includes(title.replace(/&/g,'&amp;')),lang);
  assert.match(html,new RegExp(`url=\\.\\./\\?lang=${lang}`),'still redirects');
  assert.equal(await readFile(new URL(`../${lang}/index.html`,import.meta.url),'utf8'),html,`${lang}/index.html is up to date (npm run build)`);
 }
 assert.equal(new Set(LANGS.map(l=>OG[l][3])).size,LANGS.length,'each language has its own description');
});
