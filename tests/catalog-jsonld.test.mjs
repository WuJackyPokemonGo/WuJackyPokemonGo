// 商品標示（JSON-LD）和頁面上的清單來自同一份快照，部署時一起產生；不寫沒有查證或沒有依據的內容。
import test from 'node:test';import assert from 'node:assert/strict';import {mkdtempSync,mkdirSync,readFileSync,rmSync,writeFileSync} from 'node:fs';import {join} from 'node:path';import {tmpdir} from 'node:os';import {fileURLToPath} from 'node:url';
import {stampAllProducts} from '../scripts/stage-pages.mjs';import {catalogData,checkCatalogData} from '../scripts/catalog-jsonld.mjs';import {listedProducts} from '../all-products.mjs';import {imageURL} from '../storefront-service.mjs';
const root=fileURLToPath(new URL('..',import.meta.url)),read=f=>readFileSync(join(root,f),'utf8'),snapshot=JSON.parse(read('tests/fixtures/catalog-snapshot.json'));
const build=s=>{const dest=mkdtempSync(join(tmpdir(),'jsonld-'));try{mkdirSync(join(dest,'data'));writeFileSync(join(dest,'data/catalog-snapshot.json'),JSON.stringify(s));stampAllProducts(root,dest);return readFileSync(join(dest,'shop.html'),'utf8')}finally{rmSync(dest,{recursive:true,force:true})}};
const blockOf=html=>html.match(/<script type="application\/ld\+json" id="catalogData">([\s\S]*?)<\/script>/)[1],dataOf=html=>JSON.parse(blockOf(html));
const page=build(snapshot),data=dataOf(page);
test('標示逐件等於快照應列的商品：名稱、連結、圖片、新台幣價格',()=>{
 const want=listedProducts(snapshot.products);assert.ok(want.length>0);assert.equal(data['@type'],'OfferCatalog');assert.equal(data.numberOfItems,want.length);
 assert.deepEqual(data.itemListElement.map(o=>[o.name,o.url,o.image??null,o.price??null,o.priceCurrency??null]),want.map(p=>[p.name,'https://wujacky.com/shop.html?product='+encodeURIComponent(p.id),p.images?.[0]?new URL(imageURL(p.images[0].path),'https://wujacky.com/').href:null,p.price>0?p.price:null,p.price>0?'TWD':null]));
 assert.deepEqual(checkCatalogData(page),[]);
});
test('只寫有依據的欄位：不寫庫存、評價、星等、銷量，也不標成 Google 不支援清單頁的 Product',()=>{
 const keys=new Set(),types=new Set();JSON.stringify(data,(k,v)=>{if(k&&!/^\d+$/.test(k))keys.add(k);if(v?.['@type'])types.add(v['@type']);return v});
 assert.deepEqual([...types].sort(),['Offer','OfferCatalog']);
 assert.deepEqual([...keys].filter(k=>!['@context','@type','@id','name','alternateName','url','numberOfItems','itemListElement','image','price','priceCurrency'].includes(k)),[]);
});
test('快照更新後，標示跟著更新：改價、改名、售完、沒有價格',()=>{
 const s=structuredClone(snapshot),[a,b,c]=listedProducts(s.products).filter(p=>p.price>0);a.price=98765;b.name='新名稱 </script><b>"&';c.price=null;const sold=listedProducts(s.products).find(p=>![a,b,c].includes(p));sold.status='sold_out';
 const html=build(s),d=dataOf(html),at=p=>d.itemListElement.find(o=>o.url.endsWith(p.id));
 assert.equal(at(a).price,98765);assert.equal(at(b).name,b.name);assert.ok(!('price' in at(c))&&!('priceCurrency' in at(c)));assert.equal(at(sold),undefined);assert.equal(d.numberOfItems,data.numberOfItems-1);assert.ok(!blockOf(html).includes('<'));
});
test('標示和頁面清單不同、缺件、壞掉或重複都會被擋下',()=>{
 const o=data.itemListElement.find(x=>x.price),swap=(from,to)=>page.replace(blockOf(page),()=>{const t=blockOf(page).replace(from,()=>to);assert.notEqual(t,blockOf(page));return t});
 assert.ok(checkCatalogData(swap(`"price":${o.price},`,`"price":${o.price+1},`)).length);assert.ok(checkCatalogData(swap(JSON.stringify(o.name),'"別的名稱"')).length);
 assert.ok(checkCatalogData(swap(JSON.stringify(o)+',','')).length);assert.ok(checkCatalogData(swap('{','')).length);assert.ok(checkCatalogData(page+page).length);assert.ok(checkCatalogData(read('shop.html')).length);
});
test('首頁網站名稱標示：和分享名稱一致，指向同一間商店',()=>{
 const home=read('index.html'),[store,site]=[...home.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map(m=>JSON.parse(m[1]));
 assert.equal(site['@type'],'WebSite');assert.equal(site.url,home.match(/rel="canonical" href="([^"]+)"/)[1]);assert.equal(site.name,home.match(/og:site_name" content="([^"]+)"/)[1]);assert.equal(site.publisher['@id'],store['@id']);
 for(const f of ['index.html','shop.html','guide.html'])assert.doesNotMatch(read(f),/aggregateRating|"review"|ratingValue|"availability"|InStock/,f);
});
