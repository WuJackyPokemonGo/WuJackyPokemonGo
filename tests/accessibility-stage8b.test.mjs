import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const read=name=>readFileSync(new URL('../'+name,import.meta.url),'utf8');
const shop=read('shop.html'),home=read('index.html'),css=read('site-refresh.css'),store=read('storefront.mjs');

test('one main per page; homepage wraps all three content areas but not the header or footer',()=>{
 for(const html of [shop,home]) {
  assert.equal(html.match(/<main\b/g)?.length,1);
  assert.equal(html.match(/<\/main>/g)?.length,1);
  assert.equal(html.match(/<h1\b/g)?.length,1);
  assert.match(html,/<\/header>[\s\S]*<main\b[\s\S]*<h1\b[\s\S]*<\/main>[\s\S]*<footer/);
 }
 assert.match(home,/<main>[\s\S]*id="heroTitle"[\s\S]*id="newestProducts"[\s\S]*id="entries"[\s\S]*<\/main>/);
});

test('a visible phone title and a direct guide even when the self-service notice is hidden',()=>{
 assert.match(css,/body\.shop-page \.catalog-intro\{display:flex;/);
 assert.doesNotMatch(css,/\.catalog-intro\{[^}]*display:none/);
 assert.match(shop,/class="catalog-intro"[^>]*>[\s\S]*?<h1>商品目錄<\/h1>[\s\S]*?class="catalog-mobile-guide" href="guide\.html">購買須知 ›<\/a>/);
 assert.match(css,/:has\(#selfOrderNotice\[hidden\]\) \.catalog-mobile-guide\{display:inline-flex/);
});

test('counter captions follow the live count and card labels use the final caption',()=>{
 for(const id of ['headerWatch','headerCart']){
  assert.ok(shop.includes('aria-labelledby="'+id+' '+id+'Count"'));
  assert.ok(shop.includes('id="'+id+'Count"'));
 }
 assert.match(store,/media\.append\(cover\(p\),status\(p\)\);labelMedia\(media,p\)/);
 assert.match(store,/old\.replaceWith\(next\);\s*if\(media\)labelMedia\(media,p\)/);
 assert.ok(store.indexOf("action.setAttribute('aria-label',action.textContent+")>store.indexOf("detail.textContent=t('查看商品詳情 ›')"));
});

test('contact buttons, restock and inverse hero text meet 4.5:1 against white',()=>{
 for (const [file,selector,prop] of [
  ['storefront.css','.line-link','background'],['site-refresh.css','.header-actions>.header-email','background'],
  ['site-refresh.css','.hero-ctas-order .hero-btn.line','color'],['site-refresh.css','body.atlas-page .line-link','background'],
  ['site-refresh.css','#cartDialog .cart-fix .cart-fix-line','background'],['site-refresh.css','a.detail-contact[data-contact-line]','background']
 ]) {
  const rule=read(file).split(selector+'{')[1]?.split('}')[0];
  const hex=rule?.match(new RegExp('(?:^|;)'+prop+':#([0-9a-f]{6})'))?.[1];
  assert.ok(hex,selector);
  const [r,g,b]=hex.match(/../g).map(v=>parseInt(v,16)/255).map(v=>v<=0.04045?v/12.92:((v+0.055)/1.055)**2.4);
  const contrast=1.05/(0.05+0.2126*r+0.7152*g+0.0722*b);
  assert.ok(contrast>=4.5,selector+' '+contrast);
 }
});
