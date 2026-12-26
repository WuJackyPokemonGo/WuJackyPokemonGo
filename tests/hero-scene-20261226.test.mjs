// 首頁分層場景與光點地圖（概念版）。
import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync,statSync} from 'node:fs';import {createHash} from 'node:crypto';
import {cardPose,initHeroScene,CARD_COUNT} from '../hero-scene.mjs';import {landDots} from '../scripts/build-world-dots.mjs';
const url=f=>new URL('../'+f,import.meta.url),read=f=>readFileSync(url(f),'utf8'),home=read('index.html'),css=read('showcase.css');
test('場景：大字、地球、八張卡都在；大字和卡片不影響操作，也不念給報讀軟體',()=>{
 const scene=home.match(/<div class="hero-scene"[\s\S]*?<div class="hero-inner/)[0];
 assert.match(scene,/<p class="scene-word" aria-hidden="true">WU JACKY<\/p>/);assert.equal([...scene.matchAll(/<img class="scene-card c\d" src="assets\/hero\/card-\d\.webp\?v=\d+" alt="" width="360" height="504"/g)].length,CARD_COUNT);
 assert.ok(!/<a |<button/.test(scene));assert.match(css,/\.hero-scene\{[^}]*pointer-events:none/);
 const z=s=>+css.match(new RegExp(s+'\\{[^}]*z-index:(\\d)'))[1];assert.ok(scene.indexOf('scene-word')<scene.indexOf('scene-globe')&&z('\\.scene-word')<=z('\\.scene-globe')&&z('\\.scene-globe')<z('\\n\\.scene-card'),'大字在地球後面，前排卡片在地球前面');
});
test('卡片位置：分前後兩排；捲動時前排放大飛過，但下緣不超出場景，不蓋到標題和按鈕',()=>{
 const rest=Array.from({length:CARD_COUNT},(_,i)=>cardPose(i,.06));assert.ok(rest.some(p=>p.front)&&rest.some(p=>!p.front));
 for(let t=0;t<1;t+=.05)for(let l=0;l<=1;l+=.1)for(let i=0;i<CARD_COUNT;i++)for(const tall of [.2,.3,.45]){const p=cardPose(i,t,l,tall);assert.ok(p.y+tall*p.scale<=.971,JSON.stringify({i,t,l,p}))}
 const front=rest.findIndex(p=>p.front&&p.scale>.95);assert.ok(cardPose(front,.06,.8).scale>cardPose(front,.06,0).scale*1.8);
});
const fake=(reduce,saveData=false)=>{let frames=0,change;const cards=Array.from({length:8},()=>({style:{},offsetHeight:80,removeAttribute(){this.style={}}})),live=new Set(),mq={matches:reduce,addEventListener:(n,f)=>{change=f}};
 return {cards,live,mq,change:()=>change(),frames:()=>frames,scene:{querySelectorAll:()=>cards,clientWidth:390,clientHeight:280,classList:{toggle:(n,on)=>on?live.add(n):live.delete(n)}},win:{matchMedia:()=>mq,navigator:{connection:{saveData}},scrollY:0,addEventListener(){},requestAnimationFrame:f=>{frames++;if(frames<4)f(frames*16);return frames},cancelAnimationFrame(){}},doc:{hidden:false,addEventListener(){}}}};
test('減少動態、省流量：不啟動動畫，停在靜態排列；中途開啟減少動態也會停',()=>{
 for(const f of [fake(true),fake(false,true)]){initHeroScene(f.scene,f);assert.equal(f.frames(),0);assert.ok(f.cards.every(c=>!c.style.transform));assert.equal(f.live.size,0)}
 const f=fake(false);initHeroScene(f.scene,f);assert.ok(f.frames()>0&&f.cards.every(c=>c.style.transform));f.mq.matches=true;const at=f.frames();f.change();assert.equal(f.frames(),at);assert.ok(f.cards.every(c=>!c.style.transform));
});
test('素材：雜湊相符、大小在上限內',()=>{
 const want={'globe-480.mp4':['428f2ece24d5',300],'globe-720.mp4':['921e3be235ef',700],'globe.webp':['fad84d19c4b8',30],'card-1.webp':['444423d68d4e',25],'card-8.webp':['02ae27429172',25]};
 for(const [f,[hash,kb]] of Object.entries(want)){assert.equal(createHash('sha256').update(readFileSync(url('assets/hero/'+f))).digest('hex').slice(0,12),hash,f);assert.ok(statSync(url('assets/hero/'+f)).size<=kb*1024,f)}
});
test('地圖光點：和陸地輪廓資料一致，沒有手改',()=>{
 const land=JSON.parse(read('data/world-land.json')),dots=JSON.parse(read('data/world-dots.json')),built=landDots(land.land);assert.equal(dots.dots,built.d);assert.equal(dots.count,built.count);assert.ok(built.count>3000);
});
test('地圖：有在售商品的地點才亮，數字照舊；亮點按鈕用同一個在售篩選',()=>{
 const map=read('backgrounds-map.mjs'),page=read('backgrounds.mjs');
 assert.match(map,/\(c\.sale\?' is-lit':''\)/);assert.match(map,/t\.textContent=String\(rows\)/);assert.match(page,/onSaleCount:rows=>stockState==='ready'\?/);
 assert.match(page,/\$\('mapLit'\)\?\.addEventListener\('click',\(\)=>\{\$\('stockOnly'\)\.checked=!\$\('stockOnly'\)\.checked/);assert.match(read('map.html'),/<button id="mapLit"[^>]*aria-pressed="false" disabled>/);
});
