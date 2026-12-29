import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {productShareLink,productLink} from '../product-link.mjs';
import {buildProductShares,buildProductSkuShares,productSharePage} from '../scripts/build-product-shares.mjs';
import {
 parseProductSharePath,findProductByShareToken,resolveMissingProductShare,
 canonicalSku,shopProductUrl
} from '../product-share-path.mjs';

const snapshot=JSON.parse(readFileSync(new URL('./fixtures/catalog-snapshot.json',import.meta.url),'utf8'));
const shares=JSON.parse(readFileSync(new URL('../data/product-shares.json',import.meta.url),'utf8'));
const duck=snapshot.products.find(p=>p.sku==='WJ-0005');
const india=snapshot.products.find(p=>p.sku==='WJ-0019');
const catalog=snapshot.products;

test('SKU short paths accept case, trailing slash and .html without touching UUID links',()=>{
 assert.deepEqual(parseProductSharePath('/p/WJ-0005'),{kind:'sku',token:'WJ-0005',canonical:'WJ-0005'});
 assert.deepEqual(parseProductSharePath('/p/wj-0005'),{kind:'sku',token:'wj-0005',canonical:'WJ-0005'});
 assert.deepEqual(parseProductSharePath('/p/WJ-0005/'),{kind:'sku',token:'WJ-0005',canonical:'WJ-0005'});
 assert.deepEqual(parseProductSharePath('/p/wj-0005.html'),{kind:'sku',token:'wj-0005',canonical:'WJ-0005'});
 assert.equal(parseProductSharePath('/p/5976ec0f-a1fc-40c8-a8f2-dc7a94f6c5ed.html').kind,'uuid');
 assert.equal(parseProductSharePath('/p/5976ec0f').kind,'short');
 assert.equal(parseProductSharePath('/shop.html'),null);
 assert.equal(canonicalSku('wj-0005'),'WJ-0005');
 assert.equal(canonicalSku(''),'');
});

test('catalog lookup finds SKU case-insensitively and keeps UUID / 8-character codes working',()=>{
 assert.equal(findProductByShareToken(catalog,'WJ-0005').id,duck.id);
 assert.equal(findProductByShareToken(catalog,'wj-0005').id,duck.id);
 assert.equal(findProductByShareToken(catalog,duck.id).sku,'WJ-0005');
 assert.equal(findProductByShareToken(catalog,duck.id.slice(0,8)).id,duck.id);
 assert.equal(findProductByShareToken(catalog,'WJ-9999'),null);
 assert.equal(findProductByShareToken(catalog,'not-a-product'),null);
});

test('missing SKU URLs redirect to the canonical short page, or the shop page when that file is not published yet',async()=>{
 const published=async path=>path==='/p/WJ-0005.html'||path==='/p/WJ-0005';
 const lower=await resolveMissingProductShare('https://wujacky.com/p/wj-0005?lang=en',catalog,{pageExists:published});
 assert.equal(lower.status,'redirect');
 assert.equal(lower.href,'/p/WJ-0005?lang=en');
 const slash=await resolveMissingProductShare('https://wujacky.com/p/WJ-0005/',catalog,{pageExists:published});
 assert.equal(slash.href,'/p/WJ-0005');
 const pending=await resolveMissingProductShare('https://wujacky.com/p/WJ-0005?lang=ja',catalog,{pageExists:async()=>false});
 assert.equal(pending.href,'https://wujacky.com/shop.html?product='+duck.id+'&lang=ja&src=share');
 const chinese=await resolveMissingProductShare('https://wujacky.com/p/WJ-0005',catalog,{pageExists:async()=>false});
 assert.equal(chinese.href,'https://wujacky.com/shop.html?product='+duck.id+'&src=share');
 assert.equal(new URL(chinese.href).searchParams.get('lang'),null);
 const missing=await resolveMissingProductShare('https://wujacky.com/p/WJ-9999',catalog,{pageExists:published});
 assert.equal(missing.status,'missing');
 const unknown=await resolveMissingProductShare('https://wujacky.com/p/not-a-sku',catalog,{pageExists:published});
 assert.equal(unknown,null);
});

test('share language helper keeps English and drops default Chinese',()=>{
 assert.equal(shopProductUrl('https://wujacky.com','abc','?lang=zh').searchParams.get('lang'),null);
 assert.equal(shopProductUrl('https://wujacky.com','abc','?lang=en').searchParams.get('lang'),'en');
 assert.equal(shopProductUrl('https://wujacky.com','abc','?lang=th').searchParams.get('lang'),'th');
 assert.equal(shopProductUrl('https://wujacky.com','abc','').searchParams.get('src'),'share');
});

test('copy-link buttons use SKU short URLs; products without SKU keep the previous fallback',()=>{
 const base='https://wujacky.com/shop.html?product='+duck.id;
 assert.equal(productShareLink(base,duck.id,'zh'),'https://wujacky.com/p/WJ-0005');
 assert.equal(productShareLink(base,duck.id,'en'),'https://wujacky.com/p/WJ-0005?lang=en');
 assert.equal(productShareLink(base,india.id,'ja'),'https://wujacky.com/p/WJ-0019?lang=ja');
 assert.equal(productLink(base,duck.id,'zh'),'https://wujacky.com/shop.html?product='+duck.id);
 assert.equal(productShareLink(base,'00000000-0000-4000-8000-000000000099','zh'),'https://wujacky.com/shop.html?product=00000000-0000-4000-8000-000000000099');
});

test('every published product keeps UUID and 8-character pages, and SKU pages carry the same preview',()=>{
 const pages=buildProductShares(),skuPages=buildProductSkuShares();
 assert.equal(pages.size,shares.length);
 assert.ok(skuPages.size>=1);
 for(const row of shares){
  const uuidPage=new URL('../p/'+row.id+'.html',import.meta.url);
  const shortPage=new URL('../p/'+row.id.slice(0,8)+'.html',import.meta.url);
  assert.equal(existsSync(uuidPage),true,row.id);
  assert.equal(existsSync(shortPage),true,row.id.slice(0,8));
  assert.equal(readFileSync(uuidPage,'utf8'),pages.get(row.id));
  assert.equal(readFileSync(shortPage,'utf8'),pages.get(row.id));
  const sku=canonicalSku(row.sku)||catalog.find(p=>p.id===row.id)?.sku;
  if(!canonicalSku(sku))continue;
  const skuHtml=readFileSync(new URL('../p/'+canonicalSku(sku)+'.html',import.meta.url),'utf8');
  const lowerHtml=readFileSync(new URL('../p/'+canonicalSku(sku).toLowerCase()+'.html',import.meta.url),'utf8');
  assert.equal(skuHtml,skuPages.get(canonicalSku(sku)));
  assert.equal(lowerHtml,skuHtml);
  assert.match(skuHtml,new RegExp('og:url" content="https://wujacky.com/p/'+canonicalSku(sku)+'"'));
  assert.match(skuHtml,new RegExp('shop.html\\?product='+row.id));
  assert.match(skuHtml,/og:image" content="https:\/\//);
 }
 const duckHtml=readFileSync(new URL('../p/WJ-0005.html',import.meta.url),'utf8');
 assert.equal(duckHtml.includes('可達鴨-禮賓部色背'),true);
 assert.equal(readFileSync(new URL('../p/'+duck.id+'.html',import.meta.url),'utf8').includes('og:url" content="https://wujacky.com/p/'+duck.id.slice(0,8)+'"'),true);
});

test('SKU share pages stay escaped and 404 fallback is wired for future products',()=>{
 const crafted=productSharePage({id:'00000000-0000-4000-8000-000000000001',name:'<name>',name_en:'"title"',image:'javascript:alert(1)'},'WJ-0005');
 assert.match(crafted,/og:url" content="https:\/\/wujacky.com\/p\/WJ-0005"/);
 const notFound=readFileSync(new URL('../404.html',import.meta.url),'utf8');
 assert.match(notFound,/product-share-fallback\.mjs/);
 assert.match(notFound,/share-pending/);
 assert.match(readFileSync(new URL('../product-share-fallback.mjs',import.meta.url),'utf8'),/catalog-snapshot\.json/);
 assert.match(readFileSync(new URL('../product-share-fallback.mjs',import.meta.url),'utf8'),/loadPublicCatalog/);
 assert.match(crafted,/\^\(en\|ja\|ko\|vi\|th\|id\|es\|pt\)\$/);
 assert.doesNotMatch(crafted,/product-share-redirect\.mjs|type="module"/);
});

test('shared product links without ?lang= open in Traditional Chinese and do not rewrite ?lang=zh',async()=>{
 const previousLocation=Object.getOwnPropertyDescriptor(globalThis,'location'),previousStorage=Object.getOwnPropertyDescriptor(globalThis,'localStorage'),previousHistory=Object.getOwnPropertyDescriptor(globalThis,'history');
 try{
  let saved='en';
  const pageLocation={href:'https://wujacky.com/shop.html?product='+duck.id+'&src=share'};
  Object.defineProperty(globalThis,'location',{configurable:true,value:pageLocation});
  Object.defineProperty(globalThis,'history',{configurable:true,value:{state:null,replaceState(state,title,url){pageLocation.href=String(url)}}});
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem(){return saved},setItem(key,value){saved=value}}});
  const module=await import('../storefront-locale.mjs?sku-share-zh=1');
  assert.equal(module.getLocale(),'zh');
  assert.equal(pageLocation.href,'https://wujacky.com/shop.html?product='+duck.id+'&src=share');
  module.setLocale('en');
  assert.equal(new URL(pageLocation.href).searchParams.get('lang'),'en');
  module.setLocale('zh');
  assert.equal(new URL(pageLocation.href).searchParams.get('lang'),null);
 }finally{
  if(previousLocation)Object.defineProperty(globalThis,'location',previousLocation);else delete globalThis.location;
  if(previousStorage)Object.defineProperty(globalThis,'localStorage',previousStorage);else delete globalThis.localStorage;
  if(previousHistory)Object.defineProperty(globalThis,'history',previousHistory);else delete globalThis.history;
 }
});

test('explicit ?lang=en on a shared product link still wins over the Chinese default',async()=>{
 const previousLocation=Object.getOwnPropertyDescriptor(globalThis,'location'),previousStorage=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
 try{
  const pageLocation={href:'https://wujacky.com/shop.html?product='+duck.id+'&src=share&lang=en'};
  Object.defineProperty(globalThis,'location',{configurable:true,value:pageLocation});
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem(){return 'zh'},setItem(){}}});
  const module=await import('../storefront-locale.mjs?sku-share-en=1');
  assert.equal(module.getLocale(),'en');
 }finally{
  if(previousLocation)Object.defineProperty(globalThis,'location',previousLocation);else delete globalThis.location;
  if(previousStorage)Object.defineProperty(globalThis,'localStorage',previousStorage);else delete globalThis.localStorage;
 }
});
