// 首頁原創圖：檔案、網址版本、開場的球、入口圖裁切、分享圖，以及減少動態／省流量不下載影片。
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,statSync,readdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
const read=f=>readFileSync(new URL('../'+f,import.meta.url),'utf8'),size=f=>statSync(new URL('../'+f,import.meta.url)).size;
const home=read('index.html'),V='?v=20261224',FILM='?v=2026122602',SCENE='?v=2026122602';
test('首頁影片、封面、入口圖都用新網址；預先載入的封面和影片封面是同一個檔',()=>{
 for(const f of ['landing/card-shop.webp','landing/card-atlas.webp','landing/card-map.webp'])assert.ok(home.includes('assets/'+f+V+'"'),f);
 for(const f of ['hero/globe-480.mp4','hero/globe-720.mp4'])assert.ok(home.includes('assets/'+f+SCENE+'"'),f);assert.ok(!home.includes('hero/intro'),'概念版首頁不下載開場影片');
 const poster=home.match(/poster="([^"]+)"/)[1];assert.equal(poster,'assets/hero/globe.webp'+SCENE);
 assert.ok(home.includes(`<link rel="preload" as="image" href="${poster}" fetchpriority="high">`));
 assert.ok(size('assets/hero/globe.webp')<30*1024,'封面是首頁最大的主畫面圖，要輕');
});
test('開場的球用獨立圖檔，不從封面裁；入口圖從中間裁',()=>{
 const css=read('showcase.css');assert.match(css,/\.opening-half::before\{[^}]*opening-ball\.webp\?v=20261224\) center\/100% 100% no-repeat/);assert.ok(!css.includes('hero/intro.'));
 assert.ok(home.includes('opening-ball.webp'+V));assert.ok(size('assets/hero/opening-ball.webp')<30*1024);
 assert.ok(!/\.entry-pic img\{object-position:center top\}/.test(read('site-refresh.css')));
});
test('減少動態或省流量：在影片開始下載前就關掉自動播放',()=>{
 assert.match(home,/<\/video><script>[^<]*saveData[^<]*prefers-reduced-motion: reduce[^<]*removeAttribute\("autoplay"\);v\.preload="none"/);
 assert.match(read('landing.mjs'),/motion\.matches\|\|!!navigator\.connection\?\.saveData/);
});
test('分享圖：所有頁面都換成新網址，沒有殘留舊版',()=>{
 let n=0;for(const dir of ['.','bg','p','zh','en','ja','ko','es','vi','id','th','pt']){let list=[];try{list=readdirSync(new URL('../'+dir+'/',import.meta.url))}catch{}
  for(const f of list.filter(f=>f.endsWith('.html')))for(const m of read(dir+'/'+f).matchAll(/assets\/og\/(?:store|backgrounds)\.jpg([^"'<\s]*)/g)){assert.equal(m[1],V,dir+'/'+f);n++}}
 assert.ok(n>200,String(n));
});
test('開場影片：換檔就要換網址版本',()=>{
 const hash=f=>createHash('sha256').update(readFileSync(new URL('../assets/hero/'+f,import.meta.url))).digest('hex').slice(0,12);
 assert.deepEqual([FILM,...['intro.mp4','intro-960.mp4','intro.webp'].map(hash)],['?v=2026122602','3f81500666cf','41a009a601fe','02eca664f197']);
 assert.ok(size('assets/hero/intro-960.mp4')<=376671);assert.ok(size('assets/hero/intro.mp4')<=2307464);
});
