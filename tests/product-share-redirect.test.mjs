import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync,existsSync} from 'node:fs';
import vm from 'node:vm';
import {productSharePage,buildProductShares,buildProductSkuShares} from '../scripts/build-product-shares.mjs';
import {visitSource} from '../analytics.mjs';

const duckId='5976ec0f-a1fc-40c8-a8f2-dc7a94f6c5ed';
const sample=productSharePage({id:duckId,name:'可達鴨-禮賓部色背',name_en:'Psyduck - Pokémon Concierge',image:''},'WJ-0005');

function inlineScript(html){
 const match=html.match(/<script>([\s\S]*?)<\/script>/);
 assert.ok(match,'share page has a blocking inline redirect');
 return match[1];
}

function runRedirect(html,href,referrer=''){
 let replaced=null;
 vm.runInNewContext(inlineScript(html),{
  URL,
  document:{referrer},
  location:{href,replace(url){replaced=String(url)}}
 });
 return replaced;
}

test('product share pages redirect from a blocking inline head script with no module waterfall',()=>{
 assert.match(sample,/<script>\(function\(\)/);
 assert.doesNotMatch(sample,/type="module"|product-share-redirect\.mjs|analytics\.mjs|src="\.\.\//);
 assert.match(sample,/<style>html,body\{margin:0;background:#fbf8f1/);
 assert.match(sample,/<a id="product" href="\.\.\/shop\.html\?product=5976ec0f-a1fc-40c8-a8f2-dc7a94f6c5ed">/);
 assert.equal(existsSync(new URL('../product-share-redirect.mjs',import.meta.url)),false);
 const head=sample.slice(0,sample.indexOf('</head>'));
 assert.ok(head.includes('<script>'),'redirect runs in head before the fallback link paints');
 assert.ok(sample.indexOf('<script>')<sample.indexOf('<body>'));
});

test('share pages keep Open Graph, Twitter, canonical and title tags for LINE, Facebook and X',()=>{
 for(const tag of ['og:type','og:site_name','og:locale','og:title','og:description','og:url','og:image','twitter:card']){
  assert.ok(sample.includes(tag),tag);
 }
 assert.match(sample,/<title>可達鴨-禮賓部色背<\/title>/);
 assert.match(sample,/<link rel="canonical" href="https:\/\/wujacky.com\/shop.html\?product=5976ec0f-a1fc-40c8-a8f2-dc7a94f6c5ed">/);
 assert.match(sample,/og:url" content="https:\/\/wujacky.com\/p\/WJ-0005"/);
});

test('inline redirect forwards language and matches visitSource attribution',()=>{
 const cases=[
  ['https://wujacky.com/p/WJ-0005',''],
  ['https://wujacky.com/p/WJ-0005?lang=zh',''],
  ['https://wujacky.com/p/WJ-0005?lang=en',''],
  ['https://wujacky.com/p/WJ-0005?lang=ja',''],
  ['https://wujacky.com/p/WJ-0005?lang=ko',''],
  ['https://wujacky.com/p/WJ-0005?lang=vi',''],
  ['https://wujacky.com/p/WJ-0005?lang=th',''],
  ['https://wujacky.com/p/WJ-0005?lang=id',''],
  ['https://wujacky.com/p/WJ-0005?lang=es',''],
  ['https://wujacky.com/p/WJ-0005?lang=pt',''],
  ['https://wujacky.com/p/WJ-0005?lang=de',''],
  ['https://wujacky.com/p/WJ-0005.html?lang=en&src=line',''],
  ['https://wujacky.com/p/WJ-0005?src=IG',''],
  ['https://wujacky.com/p/WJ-0005?src=twitter',''],
  ['https://wujacky.com/p/WJ-0005?src=weird',''],
  ['https://wujacky.com/p/WJ-0005?src=',''],
  ['https://wujacky.com/p/WJ-0005','https://www.facebook.com/'],
  ['https://wujacky.com/p/WJ-0005','https://l.facebook.com/l.php'],
  ['https://wujacky.com/p/WJ-0005','https://line.me/'],
  ['https://wujacky.com/p/WJ-0005','https://t.co/abc'],
  ['https://wujacky.com/p/WJ-0005','https://wujacky.com/shop.html'],
  ['https://wujacky.com/p/WJ-0005','https://wujackypokemongo.github.io/'],
  ['https://wujacky.com/p/WJ-0005','https://google.com/']
 ];
 for(const [href,referrer] of cases){
  const dest=new URL(runRedirect(sample,href,referrer));
  const lang=new URL(href).searchParams.get('lang');
  assert.equal(dest.origin+dest.pathname,'https://wujacky.com/shop.html',href);
  assert.equal(dest.searchParams.get('product'),duckId,href);
  assert.equal(dest.searchParams.get('src'),visitSource(href,referrer)||'share',href+' '+referrer);
  if(/^(en|ja|ko|vi|th|id|es|pt)$/.test(lang))assert.equal(dest.searchParams.get('lang'),lang,href);
  else assert.equal(dest.searchParams.get('lang'),null,href);
 }
});

test('published SKU, short and UUID share pages use the inline redirect and keep previews',()=>{
 const pages=buildProductShares(),skuPages=buildProductSkuShares();
 const files=['p/WJ-0005.html','p/wj-0005.html','p/'+duckId+'.html','p/'+duckId.slice(0,8)+'.html'];
 for(const file of files){
  const html=readFileSync(new URL('../'+file,import.meta.url),'utf8');
  assert.doesNotMatch(html,/type="module"|product-share-redirect\.mjs|analytics\.mjs/,file);
  assert.match(html,/<script>\(function\(\)/,file);
  assert.match(html,/background:#fbf8f1/,file);
  assert.match(html,/og:title/,file);
  assert.match(html,/twitter:card/,file);
  assert.match(html,/rel="canonical"/,file);
  const dest=new URL(runRedirect(html,'https://wujacky.com/'+file.replace(/\.html$/,'')+'?lang=en','https://www.instagram.com/'));
  assert.equal(dest.searchParams.get('product'),duckId,file);
  assert.equal(dest.searchParams.get('lang'),'en',file);
  assert.equal(dest.searchParams.get('src'),'instagram',file);
 }
 assert.equal(readFileSync(new URL('../p/WJ-0005.html',import.meta.url),'utf8'),skuPages.get('WJ-0005'));
 assert.equal(readFileSync(new URL('../p/'+duckId+'.html',import.meta.url),'utf8'),pages.get(duckId));
 for(const file of readdirSync(new URL('../p/',import.meta.url))){
  if(!file.endsWith('.html'))continue;
  const html=readFileSync(new URL('../p/'+file,import.meta.url),'utf8');
  assert.doesNotMatch(html,/product-share-redirect\.mjs|type="module"/,file);
 }
});

test('404 share fallback paints the cream loading state before the catalog module runs',()=>{
 const html=readFileSync(new URL('../404.html',import.meta.url),'utf8');
 assert.match(html,/background:#fbf8f1/);
 assert.match(html,/share-pending/);
 assert.match(html,/正在開啟商品頁/);
 assert.ok(html.indexOf('share-pending')<html.indexOf('product-share-fallback.mjs'));
});
