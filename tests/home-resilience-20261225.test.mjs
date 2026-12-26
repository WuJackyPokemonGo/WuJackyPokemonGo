// 首頁和頁首在不順利時的表現。實際操作見 scripts/home-resilience-check.cjs。
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {createSpotlight} from '../showcase.mjs';
const read=f=>readFileSync(new URL('../'+f,import.meta.url),'utf8'),home=read('index.html');
test('進站後才開減少動態：輪播立刻停下來，按播放才會再動',()=>{
 let onMotion=null,reduced=false;const timers=[],old={m:globalThis.matchMedia,s:globalThis.setTimeout,r:globalThis.requestAnimationFrame};
 globalThis.matchMedia=q=>({get matches(){return /reduced-motion/.test(q)&&reduced},addEventListener:(_,f)=>{onMotion=f}});globalThis.requestAnimationFrame=()=>{};globalThis.setTimeout=(f,ms)=>{timers.push({f,ms});return timers.length};
 const clear=globalThis.clearTimeout;globalThis.clearTimeout=id=>{if(timers[id-1])timers[id-1].off=true};
 try{
  const el=()=>{const e={children:[],attrs:{},dataset:{},classList:{add(){},toggle(){}},style:{setProperty(){}},append(...c){e.children.push(...c)},replaceChildren(...c){e.children=c},setAttribute:(k,v)=>e.attrs[k]=v,getAttribute:k=>e.attrs[k],addEventListener(){},querySelector:()=>null,scrollTo(){},childNodes:[],replaceWith(){},offsetLeft:0};return e};
  const parts={},host=Object.assign(el(),{ownerDocument:{createElement:el,addEventListener(){},hidden:false},querySelector:s=>parts[s]??=el()});
  const render=createSpotlight(host,{url:()=>'x',name:p=>p.id,price:()=>'',href:()=>'#',buyLabel:()=>'',tags:()=>[]});
  render(['a','b','c'].map(id=>({id,images:[{path:id}],tags:[]})));const running=()=>timers.filter(t=>t.ms===6000&&!t.off).length;
  assert.equal(running(),1);reduced=true;assert.ok(onMotion,'沒有監聽');onMotion({matches:true});assert.equal(running(),0);assert.equal(parts['.spot-toggle'].textContent,'▶');
  parts['.spot-toggle'].onclick();assert.equal(running(),1);
 }finally{globalThis.matchMedia=old.m;globalThis.setTimeout=old.s;globalThis.requestAnimationFrame=old.r;globalThis.clearTimeout=clear}
});
test('影片網址不寫在 src：關閉 JavaScript 時沒有東西可以下載',()=>{
 const video=home.match(/<video[\s\S]*?<\/video>/)[0];assert.equal((video.match(/ data-src="/g)||[]).length,2);assert.doesNotMatch(video,/ src="/);
});
test('四頁的手機選單都不等主程式，主程式載入後也不會重複綁定',async()=>{
 const codes=['index','shop','map','backgrounds'].map(p=>{const s=read(p+'.html'),m=s.match(/<script>([^<]*menuToggle[^<]*)<\/script><\/header>/);assert.ok(m,p);assert.ok(m.index<s.indexOf('.bundle.js"')||m.index<s.lastIndexOf('<script type="module"'),p);return m[1]});assert.equal(new Set(codes).size,1);
 const cls=new Set(),attr={'aria-expanded':'false'},on=[];let key,focused=0;
 const button={dataset:{},closest:()=>({classList:{toggle:(c,v)=>v?cls.add(c):cls.delete(c)}}),setAttribute:(k,v)=>attr[k]=v,getAttribute:k=>attr[k],addEventListener:(_,f)=>on.push(f),focus:()=>focused++},document={getElementById:()=>button,addEventListener:(_,f)=>key=f};
 runInNewContext(codes[0],{document});const {initMenu}=await import('../header-menu.mjs');initMenu(document);
 assert.equal(on.length,1,'綁了兩次，按一下會開了又關');on[0]();assert.ok(cls.has('menu-open'));assert.equal(attr['aria-expanded'],'true');key({key:'Escape'});assert.ok(!cls.has('menu-open'));assert.equal(focused,1);
});
test('首頁主打按鈕一律是「查看商品」（按了是開商品頁，不是結帳）；備援資料顯示核對時間',()=>{
 const js=read('landing.mjs');assert.match(js,/buyLabel:\(\)=>t\('查看商品'\)/);assert.doesNotMatch(js,/立即購買/);assert.match(js,/snapshotAt=r\.snapshotAt/);assert.match(js,/backup\.hidden=!snapshotAt;backup\.textContent=snapshotAt\?catalogBackupNotice\(snapshotAt,undefined,catalogWaiting\)/);assert.match(home,/id="homeBackup"[^>]*hidden/);
});
test('矮螢幕：封面不再限高裁掉店名',()=>assert.match(read('showcase.css'),/@media\(max-width:600px\) and \(max-height:700px\)\{body\.landing-page \.hero-banner \.hero-frame\{max-height:none\}\}/));
