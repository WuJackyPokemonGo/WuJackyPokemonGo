// 手機：詳情頁價格捲出畫面後在購買列顯示；輸入框 16px 防 iPhone 自動放大；不禁止縮放（12/16）。
import test from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';
import {watchDetailPrice} from '../detail-price-bar.mjs';
const read=f=>readFile(new URL('../'+f,import.meta.url),'utf8');
function fakeDialog(){const set=new Set();return {open:true,classList:{toggle:(c,on)=>on?set.add(c):set.delete(c),has:c=>set.has(c)}}}
test('上方價格離開畫面才在購買列顯示；回到畫面就收起；沒有價格不顯示',()=>{
 let cb,opts,observed;class Obs{constructor(f,o){cb=f;opts=o}observe(el){observed=el}}
 const dialog=fakeDialog(),price={textContent:'NT$ 300'};
 assert.ok(watchDetailPrice(dialog,price,{Observer:Obs}));assert.equal(observed,price);assert.equal(opts.root,dialog);
 cb([{isIntersecting:false}]);assert.equal(dialog.classList.has('price-away'),true);
 cb([{isIntersecting:true}]);assert.equal(dialog.classList.has('price-away'),false);
 price.textContent='';cb([{isIntersecting:false}]);assert.equal(dialog.classList.has('price-away'),false,'沒有價格');
 dialog.open=false;price.textContent='NT$ 1';cb([{isIntersecting:false}]);assert.equal(dialog.classList.has('price-away'),false,'關閉中');
 assert.equal(watchDetailPrice(dialog,price,{Observer:undefined}),null,'舊瀏覽器不動');
});
test('CSS：購買列價格只在 price-away 時顯示；手機輸入 16px；各頁 viewport 不禁止縮放',async()=>{
 const css=await read('storefront.css');
 assert.match(css,/@media\(max-width:700px\)\{#detailDialog\.price-away \.actions \.bar-price:not\(:empty\)\{display:block\}\}/);
 assert.match(css,/@media\(max-width:700px\)\{#detailDialog \.actions \.bar-price\{display:none\}\}/,'預設仍隱藏，避免與上方價格重複');
 for(const f of ['checkout.css','storefront.css','backgrounds.css','guide.css'])assert.match(await read(f),/@media\(max-width:700px\)\{input:not\(\[type=checkbox\]\)[^{]*,select,textarea\{font-size:16px\}\}/,f);
 for(const f of ['index.html','shop.html','account.html','checkout.html','guide.html','backgrounds.html','map.html','404.html']){const h=await read(f);const m=/<meta name="viewport" content="([^"]+)"/.exec(h);assert.ok(m,f);assert.doesNotMatch(m[1],/user-scalable=no|maximum-scale=1(?!\d)/,f)}
});

test('被更具體規則蓋過的選單也拉到 16px；窄螢幕排序選單改整列，避免截字',async()=>{
 for(const f of ['storefront.css','backgrounds.css'])assert.match(await read(f),/@media\(max-width:700px\)\{#language,\.sort-control select,#sort,#sortOrder,#orderNote\{font-size:16px!important\}\}/,f);
 assert.match(await read('guide.css'),/@media\(max-width:700px\)\{#language\{font-size:16px!important\}\}/);
 const sr=await read('site-refresh.css');
 assert.match(sr,/@media\(max-width:600px\)\{body\.home-page \.toolbar\{grid-template-columns:minmax\(0,1fr\) auto\}body\.home-page \.toolbar select\{grid-column:1\/-1;padding-left:6px;padding-right:20px\}\}/);
 assert.ok(sr.lastIndexOf('@media(max-width:600px){body.home-page .toolbar{grid-template-columns:minmax(0,1fr) auto}')>sr.lastIndexOf('grid-template-columns:minmax(0,1fr) auto 104px'),'新規則在舊規則之後');
});
