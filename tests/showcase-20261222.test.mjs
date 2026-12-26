// 首頁與商品目錄的展示效果：卡片裁切、手機頁首、開場。
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {CROP_LAYOUTS,cropFor,cropIds,cropKey,cardFrame,setTilesFor,setIds,fitTile,TILES_HEIGHT} from '../card-crops.mjs';
import {say,showcaseKeys} from '../showcase-text.mjs';
const read=f=>readFileSync(new URL('../'+f,import.meta.url),'utf8');
const fakeDoc={createElement:()=>({className:'',children:[],append(x){this.children.push(x)}})};

test('crops follow the image, not the product: a replaced or unknown photo is shown whole',()=>{
 const path='f4931cdc-67fb-4e97-b984-5d3b8e881991/ff66089a-0563-4055-b058-a3b41b86a8fc-thumb.webp';
 assert.equal(cropKey(path),'ff66089a');assert.deepEqual(cropFor(path),CROP_LAYOUTS.pair);
 assert.equal(cropFor(path.replace('/ff66089a','/00000000')),null);
 for(const bad of [null,'','x','https://example.com/ff66089a.webp'])assert.equal(cropFor(bad),null);
 const whole={style:{}},frame=cardFrame(whole,'unknown',fakeDoc);assert.equal(frame.className,'card-frame');assert.deepEqual(whole.style,{});
 const img={style:{}};assert.equal(cardFrame(img,path,fakeDoc).className,'card-frame is-cropped');
 assert.match(img.style.transform,/^translate\(-1\.2%,/);assert.match(img.style.width,/^217\.39/);
});

test('every crop stays inside its photo',()=>{
 const ids=cropIds();assert.equal(new Set(ids).size,ids.length);assert(ids.length>200);
 const {products}=JSON.parse(read('tests/fixtures/catalog-snapshot.json'));
 for(const p of products){const c=cropFor(p.images?.[0]?.path);if(!c)continue;const [x,y,w]=c;assert(x>=0&&y>=0&&w>0&&x+w<=1,p.sku);assert(y<.35,p.sku)}
});

test('only cards are cropped; the detail view, gallery and lists keep the full photo',()=>{
 const js=read('storefront.mjs');
 assert.equal(js.split('cardFrame(').length,2);
 assert.match(js,/media\.append\(cover\(p\),status\(p\)\);labelMedia\(media,p\);dressCard\(media,p\)/);
 assert.match(js,/\$\('detailMedia'\)\.replaceChildren\(cover\(p,p\.images\[0\],true\)\)/);
});

// 真正執行 index.html 的開頭程式
function opening(url,{seen=false,reduce=false,storage=true}={}){
 const src=[...read('index.html').matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m=>m[1]).find(s=>s.includes('opening-on'));
 const u=new URL(url,'https://wujacky.test/'),cls=new Set(),store=new Map(seen?[['wj_opening','1']]:[]),on={},timers=[];let gone=null;
 vm.runInNewContext(src,{location:{search:u.search,hash:u.hash,replace:v=>gone=v},document:{documentElement:{classList:{add:c=>cls.add(c),remove:c=>cls.delete(c)}}},
  sessionStorage:{getItem:k=>{if(!storage)throw Error('blocked');return store.get(k)??null},setItem:(k,v)=>store.set(k,v)},matchMedia:()=>({matches:reduce}),requestAnimationFrame:f=>f(),
  addEventListener:(n,f)=>on[n]=f,removeEventListener:n=>delete on[n],setTimeout:(f,ms)=>timers.push([f,ms])});
 return {on,timers,store,get playing(){return cls.has('opening-on')},get gone(){return gone}};
}
test('opening plays once per visit, only on a plain home address',()=>{
 for(const url of ['/','/index.html','/?lang=ja','/?lang=en&src=threads','/?src=fb'])assert(opening(url).playing,url);
 for(const url of ['/#entries','/?category=shiny','/?lang=zh&tag=x','/?event=1','/?language=zh'])assert(!opening(url).playing,url);
 for(const url of ['/?product=abc','/?q=pikachu','/#products']){const o=opening(url);assert(!o.playing,url);assert.match(o.gone,/^shop\.html/)}
 assert(!opening('/',{seen:true}).playing);assert(!opening('/',{reduce:true}).playing);assert(!opening('/',{storage:false}).playing);
 assert.equal(opening('/').store.get('wj_opening'),'1');
});
test('opening ends within two seconds, or at once on tap, scroll or key',()=>{
 for(const n of ['click','touchmove','wheel','keydown','scroll']){const o=opening('/');o.on[n]();assert(!o.playing,n);assert.equal(Object.keys(o.on).length,0)}
 const o=opening('/');assert.equal(o.timers.length,1);assert(o.timers[0][1]<=2000);o.timers[0][0]();assert(!o.playing);
 const [,len,delay]=/openingOut ([\d.]+)s ([\d.]+)s/.exec(read('showcase.css'));assert(+len+ +delay<=2);
});

test('phone menu: links stay reachable without JavaScript, and every label has nine languages',()=>{
 for(const f of ['index.html','shop.html']){const h=read(f);assert.match(h,/id="menuToggle"[^>]*aria-expanded="false"[^>]*data-say-label="menu"/);for(const page of ['shop.html','backgrounds.html','map.html'])assert(h.includes(`href="${page}"`));assert.match(h,/id="language"/);assert.match(h,/class="line-link" data-contact-line/);assert.match(h,/header-member/)}
 assert.match(read('showcase.css'),/html:not\(\.js\) \.menu-toggle\{display:none\}/);
 for(const k of showcaseKeys())for(const l of ['zh','en','ja','ko','vi','th','id','es','pt'])assert(say(k,l)?.trim(),k+l);
});

test('showcase text stays out of the shared dictionary so checkout bundles are untouched',()=>{
 for(const f of ['checkout.mjs','account.mjs','cloud-admin.mjs','backgrounds.mjs'])assert.doesNotMatch(read(f),/showcase|card-crops/);
});

import {foilTone,spotlightPicks,cardMarks,isMaster} from '../showcase.mjs';
import {newestInStock} from '../storefront-service.mjs';
test('foil strength comes only from product tags, never from the name',()=>{
 assert.equal(foilTone(['色違','背景']),'rainbow');assert.equal(foilTone(['背景']),'gold');assert.equal(foilTone(['大師球']),'soft');assert.equal(foilTone(),'soft');
 const {products}=JSON.parse(read('tests/fixtures/catalog-snapshot.json'));
 for(const p of products)assert.equal(foilTone(p.tags)==='rainbow',p.tags.includes('色違'),p.sku);
 assert.match(read('storefront.mjs'),/addFoil\(cardFrame\(photo,p\.images\[0\]\.path\),p\)/);
});
test('spotlight keeps the newest order, and never shows sold-out, hidden, set or uncropped items',()=>{
 const {products}=JSON.parse(read('tests/fixtures/catalog-snapshot.json')),newest=newestInStock(products,13),picks=spotlightPicks(newest);
 assert.equal(picks.length,5);assert.deepEqual(picks,newest.filter(p=>picks.includes(p)));
 for(const p of picks){assert(p.status!=='sold'&&p.stock!==0,p.sku);assert(cropFor(p.images[0].path));assert.doesNotMatch(p.name,/各一|套組/)}
 assert.deepEqual(spotlightPicks([{name:'x',images:[]}]),[]);
 assert.deepEqual(spotlightPicks([{...picks[0],name:'測試（3隻套組）'}]),[]);
});
test('a Master Ball version is marked from its category on every card, in nine languages',()=>{
 const doc={createElement:tag=>({tag,className:'',childNodes:[],set innerHTML(v){this.icon=v},append(...x){this.childNodes.push(...x)}})};
 const {products}=JSON.parse(read('tests/fixtures/catalog-snapshot.json'));
 for(const p of products){assert.equal(isMaster(p),p.tags.includes('大師球'));assert.equal(isMaster(p),/大師球/.test(p.name),p.sku);const marks=(cardMarks(p,doc)?.childNodes??[]).map(m=>m.className);assert.equal(marks.includes('mark-master'),isMaster(p),p.sku)}
 const eight=products.find(p=>p.sku==='WJ-0384');assert.deepEqual(cardMarks(eight,doc).childNodes.map(m=>m.childNodes[0]),[say('master'),say('setOf').replace('{n}',8)]);
 assert.equal(cardMarks({name:'皮卡丘',tags:['色違']},doc),null);
 for(const f of ['landing.mjs','storefront.mjs','showcase.mjs'])assert.match(read(f),/cardMarks\(p/);
 assert.doesNotMatch(read('showcase.mjs'),/master.*\.(png|webp|jpg)/i);
});
test('set photos become tiles that stay inside the photo and keep their proportions',()=>{
 const {products}=JSON.parse(read('tests/fixtures/catalog-snapshot.json')),found=new Set();
 for(const p of products){const path=p.images?.[0]?.path,set=setTilesFor(path);if(!set)continue;found.add(p.sku);assert.equal(cropFor(path),null,p.sku);
  const [cols,rows]=set.to;assert(set.cells.length>=cols*rows,p.sku);
  for(const cell of set.cells.slice(0,cols*rows)){const [x,y,w,h]=fitTile(cell,set.to,1);assert(x>=-1e-9&&y>=-1e-9&&x+w<=1+1e-9&&y+h<=1+1e-9,p.sku);assert(Math.abs(w/h-(4/cols)/(3*TILES_HEIGHT/rows))<1e-9,p.sku)}}
 assert.equal(found.size,setIds().length);assert.match(read('showcase.css'),/\.set-tiles\{position:absolute;inset:0 0 22%/);
});
test('English cart wording: Clear cart, not Empty cart',()=>{
 const js=read('storefront-locale.mjs');assert.match(js,/'清空購物車':'Clear cart'/);assert.match(js,/'確定清空購物車？':'Clear your cart\?'/);assert.doesNotMatch(js,/Empty (your )?cart/);
 assert.match(read('showcase.css'),/#clearCart\{[^}]*min-height:44px/);
});
test('motion: reduced-motion users get the final picture, and slides can be paused',()=>{
 const css=read('showcase.css'),js=read('showcase.mjs');
 assert.match(css,/prefers-reduced-motion:reduce\)\{\.foil\{display:none\}/);assert.match(js,/paused=reduce/);assert.match(read('index.html'),/class="spot-toggle"/);
 for(const [,frames] of css.matchAll(/@keyframes \w+\{((?:[^{}]*\{[^{}]*\})+)\}/g))assert.doesNotMatch(frames,/width|height|left|top:|filter/);
});
test('finale reuses the existing order and LINE buttons',()=>{
 const f=read('index.html').split('class="finale"')[1].split('</section>')[0];assert.match(f,/href="shop\.html"/);assert.match(f,/data-contact-line /);
});

test('商品目錄：九大地區在第一整列商品後面，不佔首屏',async()=>{
 const html=read('shop.html'),js=read('storefront.mjs');
 assert.ok(html.indexOf('id="products"')<html.indexOf('id="shopRegions"'),'原始頁面就排在商品後面，載入時不會往下推');
 const fn=js.slice(js.indexOf('function positionShopRegions'),js.indexOf('let catalogWidth'));
 assert.match(fn,/leadingCards\[Math\.min\(cols, leadingCards\.length\) - 1\] \?\? productGrid/);assert.doesNotMatch(fn,/activeFilters|narrowCatalog/);
 assert.match(read('shop-regions.css'),/\n\.shop-page #products > \.region-showcase\[data-layout="banner"\] \{\n {2}grid-column: 1 \/ -1;/,'所有寬度都橫跨整列');
});
test('頁首放不下時導覽才改到第二列',async()=>{
 const {initHeaderFit}=await import('../showcase.mjs');
 for(const [wide,scroll,want] of [[true,500,true],[true,300,false],[false,500,false]]){
  const cls=new Set(['header-wrap']),listeners={},nav={scrollWidth:scroll,clientWidth:300},header={classList:{add:c=>cls.add(c),remove:c=>cls.delete(c)},querySelector:()=>nav};
  const win={matchMedia:()=>({matches:wide}),addEventListener:(k,f)=>listeners[k]=f,requestAnimationFrame:f=>f()};
  initHeaderFit('q',{querySelector:()=>header},win);assert.equal(cls.has('header-wrap'),want);
  nav.scrollWidth=want?300:500;listeners['wj-language-change']();assert.equal(cls.has('header-wrap'),wide&&!want,'換語言會重新判斷');
 }
});

test('套組拼貼：手機留件數標示的位置，761px 以上格子填滿整張圖而且不變形、不超出原圖',()=>{
 for(const id of setIds()){const {cells,to:[cols,rows],to}=setTilesFor(`assets/products/${id}.webp`);
  for(const cell of cells.slice(0,cols*rows))for(const ratio of [.6,1,1.5]){const [x,y,w,h]=fitTile(cell,to,ratio,1);assert(x>=-1e-9&&y>=-1e-9&&x+w<=1+1e-9&&y+h<=1+1e-9,id);assert(Math.abs(w*ratio/h-(4/cols)/(3/rows))<1e-9,id)}}
 const css=read('showcase.css');assert.match(css,/\.set-tiles\{position:absolute;inset:0 0 22%/);assert.match(css,/@media\(min-width:761px\)\{\.set-tiles\{inset:0\}\.set-tiles>i\{background-size:var\(--size-full\)/);
 assert.match(css,/@container \(max-width:150px\)\{[\s\S]*?\.set-tiles>i\{background-size:var\(--size\)/,'搜尋縮圖的比例和手機相同');
});

test('全站配色：獨立樣式檔最後載入，結帳和會員頁不受影響；主要文字對比達 4.5:1',()=>{
 for(const f of ['shop.html','backgrounds.html','map.html']){const css=[...read(f).matchAll(/rel="stylesheet" href="([^"?]+)/g)].map(m=>m[1]);assert.equal(css.at(-1),'site-theme.css',f);assert.match(read(f),/name="theme-color" content="#0b1424"/)}
 for(const f of ['checkout.html','checkout-review.html','account.html','index.html'])assert.doesNotMatch(read(f),/site-theme/);
 const css=read('site-theme.css'),v=k=>css.match(new RegExp(`--${k}:(#[0-9a-f]{6})`))[1];
 const lum=h=>[1,3,5].map(i=>parseInt(h.slice(i,i+2),16)/255).map(c=>c<=.03928?c/12.92:((c+.055)/1.055)**2.4).reduce((a,c,i)=>a+c*[.2126,.7152,.0722][i],0);
 const ratio=(a,b)=>{const [x,y]=[lum(a),lum(b)].sort((p,q)=>q-p);return (x+.05)/(y+.05)};
 for(const [a,b] of [['#ffffff',v('night')],['#ffffff',v('navy-btn')],[v('on-gold'),v('gold-btn')],[v('wj-muted'),v('wj-cream')],[v('muted'),v('wj-cream')],[v('wj-ink'),v('wj-cream')],[v('gold-btn'),v('night')]])assert.ok(ratio(a,b)>=4.5,`${a} on ${b}`);
});

test('圖鑑和地圖手機版：頁首一排、連結收進選單，統計可左右滑，沒有 JavaScript 時連結仍看得到',()=>{
 for(const f of ['backgrounds.html','map.html']){const h=read(f),top=h.slice(h.indexOf('<header'),h.indexOf('<nav class="wrap site-nav"'));
  for(const part of ['id="language"','data-contact-line','class="header-email','id="menuToggle"'])assert(top.includes(part),f+part);
  assert.match(h,/<script>document\.documentElement\.classList\.add\('js'\)<\/script>/,f);
  for(const id of ['bgSearch','stockOnly','stats','activityShortcut','sortOrder','state','series','region','year'])assert(h.includes(`id="${id}"`),f+id)}
 const css=read('site-theme.css');assert.match(css,/\.js body\.atlas-page header:not\(\.menu-open\) \.site-nav\{display:none\}/);assert.doesNotMatch(css,/(^|\n) ?body\.atlas-page header:not\(\.menu-open\)/);
 assert.match(css,/\.hero \.stats\{grid-area:auto;grid-column:2;[^}]*overflow-x:auto/);
 const js=read('backgrounds.mjs');assert.match(js,/initMenu\(\);/);assert.match(js,/scrollLeft=left/);
});
test('選單按鈕：開關、Esc 關閉並把焦點還給按鈕',async()=>{
 const {initMenu}=await import('../header-menu.mjs');const cls=new Set(),attr={},on={};let focused=0,key;
 const header={classList:{toggle:(c,v)=>v?cls.add(c):cls.delete(c)}};
 const button={closest:s=>s==='header'?header:null,setAttribute:(k,v)=>attr[k]=v,getAttribute:k=>attr[k],addEventListener:(n,f)=>on[n]=f,focus:()=>focused++};
 initMenu({getElementById:()=>button,addEventListener:(n,f)=>key=f});
 assert.equal(attr['aria-expanded'],'false');on.click();assert(cls.has('menu-open'));assert.equal(attr['aria-expanded'],'true');key({key:'Escape'});assert(!cls.has('menu-open'));assert.equal(focused,1);
});
test('地圖：按鈕名稱包含看得到的「圖片暫缺」，標記的地名和數字順序與名稱一致',()=>{
 const js=read('backgrounds-map.mjs');assert(js.indexOf("class:'label'")<js.indexOf("class:'count'"),'地名在數字前面，和 aria-label 的順序一致');assert.match(js,/zoom\.setAttribute\('aria-label',zoomName\+' · '\+text\)/);assert.match(js,/img\.onerror=\(\)=>img\.replaceWith\(noImage\(\)\)/);
});
