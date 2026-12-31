import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync}from'node:fs';
const read=f=>readFileSync(new URL('../'+f,import.meta.url),'utf8');
const luminance=hex=>{const [r,g,b]=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255).map(v=>v<=0.03928?v/12.92:((v+0.055)/1.055)**2.4);return 0.2126*r+0.7152*g+0.0722*b};
const contrast=(a,b)=>{const [x,y]=[luminance(a),luminance(b)].sort((p,q)=>q-p);return (x+0.05)/(y+0.05)};

test('404 share fallback loads the storefront service only when the snapshot misses the product',()=>{
 const js=read('product-share-fallback.mjs');
 assert.doesNotMatch(js,/^import[^;]*storefront-service\.mjs/m,'a static import makes every 404 wait on about 18 modules');
 assert.match(js,/import\('\.\/storefront-service\.mjs'\)/);
 const snapshot=js.indexOf('loadSnapshot()',js.indexOf('const parsed'));
 assert.ok(snapshot>0&&snapshot<js.indexOf('loadPublicCatalog()',snapshot),'snapshot is tried first');
 assert.match(read('404.html'),/<link rel="modulepreload" href="\/product-share-path\.mjs">/);
});

test('404 small text keeps WCAG AA contrast on the cream background',()=>{
 const h=read('404.html');
 const bg=h.match(/body\{[^}]*background:(#[0-9a-f]{6})/)[1];
 for(const sel of ['.code','.en','p']){
  const color=h.match(new RegExp('(?:^|\\})'+sel.replace('.','\\.')+'\\{[^}]*color:(#[0-9a-f]{6})'))[1];
  assert.ok(contrast(color,bg)>=4.5,`${sel} ${color} on ${bg} is ${contrast(color,bg).toFixed(2)}:1`);
 }
});

test('404 English lines are marked lang="en" for screen readers',()=>{
 const h=read('404.html');
 const english=[...h.matchAll(/<p class="[^"]*\ben\b[^"]*"[^>]*>/g)].map(m=>m[0]);
 assert.equal(english.length,2);
 for(const tag of english)assert.match(tag,/lang="en"/);
});
