import test from 'node:test';
import {imageURL} from '../storefront-service.mjs';import {sortStorefrontManual} from '../product-sort-groups.mjs';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync,mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';import {tmpdir} from 'node:os';import {fileURLToPath} from 'node:url';
import {MARKER,allProductsHtml,injectAllProducts,checkAllProducts,listedProducts,priceText} from '../scripts/all-products-list.mjs';
import {stage} from '../scripts/stage-pages.mjs';
import {LINE_CONTACT_URL} from '../contact.mjs';
const read=f=>readFileSync(new URL('../'+f,import.meta.url),'utf8');
const snapshot=JSON.parse(read('data/catalog-snapshot.json'));
const P=(o={})=>({id:'a',sku:'A',name:'甲',name_en:'Alpha',tags:['色違'],price:1200,status:'available',stock_quantity:2,...o});
const snap=products=>({generated_at:'2026-12-24T18:30:00.000Z',products});

test('只列可買與詢價；售完、庫存 0、即將推出不列；沒有價格寫請洽詢',()=>{
 const products=[P(),P({id:'b',status:'inquiry_only',price:null,stock_quantity:null}),P({id:'c',status:'sold_out'}),P({id:'d',stock_quantity:0}),P({id:'e',status:'coming_soon'}),P({id:'f',status:'low_stock',price:null}),P({id:'g',status:'low_stock',stock_quantity:0})];
 assert.deepEqual(listedProducts(products).map(p=>p.id),['a','b','f']);
 assert.deepEqual(listedProducts(products).map(priceText),['NT$1,200','請洽詢 / Ask','請洽詢 / Ask']);
 const html=allProductsHtml(snap(products));
 assert.match(html,/2026-12-25 02:30/,'台灣時間');assert.match(html,/實際價格與庫存以商品頁為準/);
 assert.doesNotMatch(html,/product=[cdeg]"/);
});
test('商品名稱有特殊字元時會跳脫，$ 符號不會被當成取代語法',()=>{
 const html=injectAllProducts('x'+MARKER+'y',snap([P({name:"<b>$&\"'",name_en:'two\nlines'})]));
 assert.ok(html.includes('&lt;b&gt;$&amp;&quot;&#39;'));assert.ok(html.startsWith('x<style>')&&html.endsWith('</details>y'));
});
test('清單和快照不一致會被抓到：改價、改名、少列、多列、時間不同、整份缺少',()=>{
 const s=snap([P(),P({id:'b',name:'乙'})]),html=injectAllProducts(MARKER,s);
 assert.deepEqual(checkAllProducts(html,s),[]);
 for(const other of [snap([P({price:1}),P({id:'b',name:'乙'})]),snap([P({name:'丙'}),P({id:'b',name:'乙'})]),snap([P(),P({id:'b',name:'乙'}),P({id:'c'})]),snap([P(),P({id:'b',status:'sold_out'})]),{...s,generated_at:'2026-12-25T00:00:00.000Z'}])assert.ok(checkAllProducts(html,other).length);
 assert.ok(checkAllProducts('<html>',s).length);
 assert.throws(()=>injectAllProducts('no marker',s));assert.throws(()=>allProductsHtml(snap([])));
});
test('時間用最後核對時間；沒有或壞掉才退回商品異動時間；一致性檢查也看核對時間',()=>{
 const s={...snap([P()]),checked_at:'2026-12-25T01:05:00.000Z'},html=allProductsHtml(s);
 assert.match(html,/最後核對: 2026-12-25 09:05 \(台灣時間\)/);assert.match(html,/Last checked: 2026-12-25 09:05/);assert.doesNotMatch(html,/02:30/);
 assert.equal((html.match(/2026-12-25 09:05/g)??[]).length,9,'九種語言同一個時間');
 for(const checked_at of [undefined,null,'壞掉'])assert.match(allProductsHtml({...s,checked_at}),/2026-12-25 02:30/);
 assert.deepEqual(checkAllProducts(html,s),[]);assert.ok(checkAllProducts(html,{...s,checked_at:'2026-12-25T04:05:00.000Z'}).length);
});
test('repo 的 shop.html 只放標記；打包後的 shop.html 才有清單，且和快照逐件一致',()=>{
 assert.equal(read('shop.html').split(MARKER).length,2);assert.doesNotMatch(read('shop.html'),/id="allProducts"/);
 const dest=mkdtempSync(join(tmpdir(),'all-products-'));
 try{
  stage(fileURLToPath(new URL('..',import.meta.url)),dest);
  const html=readFileSync(join(dest,'shop.html'),'utf8');
  assert.deepEqual(checkAllProducts(html,snapshot),[]);
  const preload=/<link rel="preload" as="image" href="([^"]+)" fetchpriority="high">/;const first=sortStorefrontManual([...snapshot.products])[0].images?.[0]?.path;assert.equal(html.match(preload)?.[1],first?imageURL(first):undefined,'預載推薦排序第一件的商品圖；第一件還沒有照片就不預載');
  assert.equal(html.replace(preload,'').replace(/<script type="application\/ld\+json" id="catalogData">[\s\S]*?<\/script>/,'').replace(/<style>(?:(?!<\/style>)[\s\S])*<\/style><details id="allProducts"[\s\S]*?<\/details>/,MARKER),read('shop.html'),'其他內容不變');
  assert.ok(html.indexOf('id="allProducts"')>html.indexOf('<footer'),'放在頁尾，不推動商品');
  for(const p of snapshot.products.filter(p=>p.status==='sold_out'))assert.ok(!html.includes('product='+p.id),p.sku);
 }finally{rmSync(dest,{recursive:true,force:true})}
});
test('分享頁維持 noindex；商品目錄原始檔不存標示，部署時才從快照產生',()=>{
 assert.match(read('p/'+readdirSync(new URL('../p/',import.meta.url)).find(f=>f.endsWith('.html'))),/noindex,follow/);
 assert.doesNotMatch(read('shop.html'),/ItemList|ld\+json/);
});
test('首頁商店結構化資料只用頁面上已公開的店名、信箱與官方 LINE',()=>{
 const home=read('index.html'),blocks=[...home.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)];
 assert.equal(blocks.length,2);const d=JSON.parse(blocks[0][1]),body=home.slice(home.indexOf('<body'));
 assert.equal(d['@type'],'OnlineStore');assert.equal(d.name,'Wu Jacky Pokémon GO');assert.equal(d.url,'https://wujacky.com/');
 assert.equal(d.sameAs[0],LINE_CONTACT_URL);assert.equal(d.sameAs.length,3);for(const u of d.sameAs.slice(1))assert.ok(body.includes(`href="${u}"`),u);assert.equal(d.contactPoint.url,LINE_CONTACT_URL);
 assert.ok(body.includes('mailto:'+d.email)&&body.includes('data-contact-line'));
 for(const k of ['aggregateRating','review','offers'])assert.ok(!(k in d),k);
});
test('供貨待確認但有價格：和詳情頁一樣顯示價格',()=>{
 const p=P({status:'inquiry_only',price:117,stock_quantity:null});assert.equal(priceText(p),'NT$117');assert.match(allProductsHtml(snap([p])),/<b>NT\$117<\/b>/);
 assert.match(read('storefront.mjs'),/p\.price/);for(const price of [0,-1,null,1.5])assert.equal(priceText(P({price})),'請洽詢 / Ask');
});
test('全部售完：顯示目前沒有上架商品（九種語言），不擋部署；快照損壞仍然擋下',()=>{
 const s=snap([P({status:'sold_out'}),P({id:'b',stock_quantity:0})]),html=injectAllProducts(MARKER,s);
 assert.deepEqual(checkAllProducts(html,s),[]);const none=html.match(/<p class="all-products-none">(.*?)<\/p>/)[1];assert.ok(none.includes('目前沒有上架商品'));assert.equal(new Set([...none.matchAll(/<span lang="[^"]+">([^<]+)</g)].map(m=>m[1])).size,9);assert.match(html,/上架中商品清單 \(0\)/);
 assert.match(allProductsHtml(snap([P()])),/class="all-products-none" hidden/);
 for(const bad of [snap([]),snap(null),snap([P({name:''})]),snap([P({id:null})]),snap([P(),P()]),snap([P({tags:null})]),snap([P({status:undefined})]),snap([P({price:'100'})]),snap([null]),{products:[P()]}])assert.throws(()=>injectAllProducts(MARKER,bad));
});
test('主程式接手前，商品連結不能點，也用 Tab 選不到；說明怎麼查看商品',()=>{
 const html=allProductsHtml(snap([P()]));assert.match(html,/\.all-products:not\(\.ready\) li a\{pointer-events:none/);assert.match(html,/<a href="shop\.html\?product=a" tabindex="-1">/);assert.match(html,/class="need-js">[^<]*JavaScript[^<]*@WuJacky/);
});

test('頁尾清單：一般點擊在原頁開詳情；另開分頁、中鍵、開不了的商品都照原本的連結走',async()=>{
 const {initAllProducts}=await import('../all-products.mjs');let click;const opened=[];
 const list={children:[],addEventListener:(k,f)=>{if(k==='click')click=f},replaceChildren(){}},host={ownerDocument:{},classList:{add(){}},querySelector:()=>list,querySelectorAll:()=>[]};
 initAllProducts(host,{t:x=>x,open:id=>{opened.push(id);return id!=='gone'}});
 const fire=(id,o={})=>{let stopped=false;click({button:0,target:{closest:()=>({href:'https://local.test/shop.html?product='+id})},preventDefault(){stopped=true},...o});return stopped};
 assert.equal(fire('a'),true);assert.equal(fire('gone'),false);for(const o of [{ctrlKey:true},{metaKey:true},{shiftKey:true},{altKey:true},{button:1},{defaultPrevented:true},{target:{closest:()=>null}}])assert.equal(fire('b',o),false);
 assert.deepEqual(opened,['a','gone']);
 assert.match(readFileSync(new URL('../storefront.mjs',import.meta.url),'utf8'),/wjListDetail\)\{history\.back\(\);return\}/);
});
test('供貨未知的商品標「供貨待確認」，換語言重畫也靠同一個記號',()=>{
 const pending=listedProducts(snapshot.products).filter(p=>p.status==='inquiry_only').length,html=allProductsHtml(snapshot);
 assert.equal((html.match(/<em>供貨待確認<\/em>/g)??[]).length,pending);assert.equal((html.match(/<li[^>]* data-pending>/g)??[]).length,pending);assert.doesNotMatch(allProductsHtml(snap([P()])),/<em>/);
});
test('備份也更新清單，時間用備份的核對時間；即時目錄用現在；數量 0 的庫存偏低算售完',async()=>{
 const {displayStatus}=await import('../storefront-service.mjs');assert.equal(displayStatus({status:'low_stock',stock_quantity:0}),'sold_out');assert.equal(displayStatus({status:'low_stock',stock_quantity:null}),'low_stock');
 const {initAllProducts}=await import('../all-products.mjs'),node=()=>({textContent:'2026-01-01 00:00',children:[],classList:{add(){}},append(){},setAttribute(){},replaceChildren(...c){this.children=c}}),time=node(),list=node(),none=node();
 const host={dataset:{},classList:{add(){}},ownerDocument:{createElement:node},querySelector:q=>q==='ul'?list:none,querySelectorAll:q=>q.includes('time')?[time]:[]};
 const all=initAllProducts(host,{t:x=>x,now:()=>new Date('2026-12-27T00:00:00Z')});all.update([P(),P({id:'z',status:'low_stock',stock_quantity:0})],'2026-12-01T03:04:05.000Z');
 assert.equal(time.textContent,'2026-12-01 11:04');assert.equal(host.dataset.checked,'2026-12-01T03:04:05.000Z');assert.equal(list.children.length,1);all.update([P()],null);assert.equal(time.textContent,'2026-12-27 08:00');
 assert.match(readFileSync(new URL('../storefront.mjs',import.meta.url),'utf8'),/'wj-products-ready',e=>allProducts\.update\(e\.detail,snapshotAt\)/);
});
