// 首頁圖和影片：用回原本的版本。檔案、網址版本、入口圖裁切、分享圖，以及減少動態／省流量不下載影片。
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,statSync,readdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
const read=f=>readFileSync(new URL('../'+f,import.meta.url),'utf8'),size=f=>statSync(new URL('../'+f,import.meta.url)).size;
const home=read('index.html'),V='?v=20261227',FILM=V;
test('首頁影片、封面、入口圖都用新網址；預先載入的封面和影片封面是同一個檔',()=>{
 for(const f of ['landing/card-shop.webp','landing/card-atlas.webp','landing/card-map.webp'])assert.ok(home.includes('assets/'+f+FILM+'"'),f);
 for(const f of ['hero/intro.mp4','hero/intro-960.mp4'])assert.ok(home.includes('assets/'+f+FILM+'"'),f);assert.doesNotMatch(home,/hero\/intro[^"?]*(?:"|\?v=(?!20261227))/,'舊影片網址');
 const poster=home.match(/poster="([^"]+)"/)[1];assert.equal(poster,'assets/hero/intro.jpg'+FILM);
 assert.ok(home.includes(`<link rel="preload" as="image" href="${poster}" fetchpriority="high">`));
 assert.ok(size('assets/hero/intro.jpg')<40*1024,'封面是首頁最大的主畫面圖，要輕');
});
test('沒有整片深色的開場動畫、主打輪播、底部大字',()=>{
 assert.doesNotMatch(home,/opening|spotlight|finale/);const css=read('showcase.css');assert.match(css,/\.landing-page :is\(\.opening,\.spotlight,\.finale,/,'改版前就開著的頁面也不顯示');assert.doesNotMatch(css,/@keyframes|foil/);
 const next=home.slice(home.indexOf('id="heroTitle"')).match(/<\/section>\n<p id="homeBackup"[^\n]*\n<section id="newestProducts"/);assert.ok(next,'第一屏後面直接是最新上架');
});
test('入口圖是站內固定檔案：電腦橫圖、手機方圖，不連商品資料，商品下架也不會壞圖',()=>{
 for(const n of ['shop','atlas','map']){assert.ok(home.includes(`<source media="(max-width:700px)" srcset="assets/landing/card-${n}-m.webp${FILM}"><img src="assets/landing/card-${n}.webp${FILM}"`),n);assert.ok(size(`assets/landing/card-${n}.webp`)<80*1024);assert.ok(size(`assets/landing/card-${n}-m.webp`)<50*1024)}
});
test('改版前就開著的首頁還會要這兩張圖，先保留檔案',()=>{for(const f of ['intro.webp','opening-ball.webp'])assert.ok(size('assets/hero/'+f)>0,f)});
test('減少動態或省流量：在影片開始下載前就關掉自動播放',()=>{
 assert.match(home,/<\/video><script>[^<]*saveData[^<]*prefers-reduced-motion: reduce[^<]*removeAttribute\("autoplay"\);v\.preload="none"/);
 assert.match(read('landing.mjs'),/motion\.matches\|\|!!navigator\.connection\?\.saveData/);
});
test('分享圖：所有頁面都換成新網址，沒有殘留舊版',()=>{
 let n=0;for(const dir of ['.','bg','p','zh','en','ja','ko','es','vi','id','th','pt']){let list=[];try{list=readdirSync(new URL('../'+dir+'/',import.meta.url))}catch{}
  for(const f of list.filter(f=>f.endsWith('.html')))for(const m of read(dir+'/'+f).matchAll(/assets\/og\/(store|backgrounds)\.jpg([^"'<\s]*)/g)){assert.equal(m[2],m[1]==='store'?'?v=2026122702':V,dir+'/'+f);n++}}
 assert.ok(n>200,String(n));
});
test('開場影片：換檔就要換網址版本',()=>{
 const hash=f=>createHash('sha256').update(readFileSync(new URL('../assets/hero/'+f,import.meta.url))).digest('hex').slice(0,12);
 assert.deepEqual([FILM,...['intro.mp4','intro-960.mp4','intro.jpg'].map(hash)],['?v=20261227','16be5da94c41','e8fff9173fab','558e0e0a6ff7']);
 assert.ok(size('assets/hero/intro-960.mp4')<=376671);assert.ok(size('assets/hero/intro.mp4')<=2307464);
});
