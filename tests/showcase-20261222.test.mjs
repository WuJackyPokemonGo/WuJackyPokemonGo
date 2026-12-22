// 首頁與商品目錄的展示效果：卡片裁切、手機頁首、開場。
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {CROP_LAYOUTS,cropFor,cropIds,cropKey,cardFrame} from '../card-crops.mjs';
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
 const {products}=JSON.parse(read('data/catalog-snapshot.json'));
 for(const p of products){const c=cropFor(p.images?.[0]?.path);if(!c)continue;const [x,y,w]=c;assert(x>=0&&y>=0&&w>0&&x+w<=1,p.sku);assert(y<.35,p.sku)}
});

test('only cards are cropped; the detail view, gallery and lists keep the full photo',()=>{
 const js=read('storefront.mjs');
 assert.equal(js.split('cardFrame(').length,2);
 assert.match(js,/media\.append\(cover\(p\),status\(p\)\);const photo=media\.querySelector\('img\.cover'\);if\(photo\?\.parentElement===media\)addFoil\(cardFrame\(photo,/);
 assert.match(js,/\$\('detailMedia'\)\.replaceChildren\(cover\(p,p\.images\[0\],true\)\)/);
});

// 真正執行 index.html 的開頭程式
function opening(url,{seen=false,reduce=false,storage=true}={}){
 const src=[...read('index.html').matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m=>m[1]).find(s=>s.includes('opening-on'));
 const u=new URL(url,'https://wujacky.test/'),cls=new Set(),store=new Map(seen?[['wj_opening','1']]:[]),on={},timers=[];let gone=null;
 vm.runInNewContext(src,{location:{search:u.search,hash:u.hash,replace:v=>gone=v},document:{documentElement:{classList:{add:c=>cls.add(c),remove:c=>cls.delete(c)}}},
  sessionStorage:{getItem:k=>{if(!storage)throw Error('blocked');return store.get(k)??null},setItem:(k,v)=>store.set(k,v)},matchMedia:()=>({matches:reduce}),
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

import {foilTone,spotlightPicks} from '../showcase.mjs';
import {newestInStock} from '../storefront-service.mjs';
test('foil strength comes only from product tags, never from the name',()=>{
 assert.equal(foilTone(['色違','背景']),'rainbow');assert.equal(foilTone(['背景']),'gold');assert.equal(foilTone(['大師球']),'soft');assert.equal(foilTone(),'soft');
 const {products}=JSON.parse(read('data/catalog-snapshot.json'));
 for(const p of products)assert.equal(foilTone(p.tags)==='rainbow',p.tags.includes('色違'),p.sku);
 assert.match(read('storefront.mjs'),/addFoil\(cardFrame\(photo,p\.images\[0\]\.path\),p\)/);
});
test('spotlight keeps the newest order, and never shows sold-out, hidden, set or uncropped items',()=>{
 const {products}=JSON.parse(read('data/catalog-snapshot.json')),newest=newestInStock(products,13),picks=spotlightPicks(newest);
 assert.equal(picks.length,5);assert.deepEqual(picks,newest.filter(p=>picks.includes(p)));
 for(const p of picks){assert(p.status!=='sold'&&p.stock!==0,p.sku);assert(cropFor(p.images[0].path));assert.doesNotMatch(p.name,/各一|套組/)}
 assert.deepEqual(spotlightPicks([{name:'x',images:[]}]),[]);
});
test('motion: reduced-motion users get the final picture, and slides can be paused',()=>{
 const css=read('showcase.css'),js=read('showcase.mjs');
 assert.match(css,/prefers-reduced-motion:reduce\)\{\.foil\{display:none\}/);assert.match(js,/paused=reduce/);assert.match(read('index.html'),/class="spot-toggle"/);
 for(const [,frames] of css.matchAll(/@keyframes \w+\{((?:[^{}]*\{[^{}]*\})+)\}/g))assert.doesNotMatch(frames,/width|height|left|top:|filter/);
});
test('finale reuses the existing order and LINE buttons',()=>{
 const f=read('index.html').split('class="finale"')[1].split('</section>')[0];assert.match(f,/href="shop\.html"/);assert.match(f,/data-contact-line /);
});
