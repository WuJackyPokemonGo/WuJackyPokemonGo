import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {searchMatch} from '../storefront-service.mjs';
import {filterBackgrounds,referenceArtwork} from '../backgrounds-service.mjs';
import {productShareLink} from '../product-link.mjs';
import {buildProductShares,productSharePage} from '../scripts/build-product-shares.mjs';

const read=path=>JSON.parse(readFileSync(new URL('../'+path,import.meta.url),'utf8'));
const {records}=read('data/backgrounds.json');
const indiaId='363df33c-f836-4bf9-8cfe-f7ddb527ad31';
test('local Pokémon, region, costume and reordered words find the correct India listing',()=>{
 const p={name:'皮卡丘-2026印度色彩節限定背景（2款）',name_en:'Pikachu - Festival of Colors 2026 India Background (2 Costumes)',dex:25,aliases:['Saree Pikachu','Kurta Pikachu'],tags:[]};
 for(const query of ['ピカチュウ インド','インド ピカチュウ','クルタ ピカチュウ','ホーリー祭','Pikachu Festival','Ấn Độ','0025'])assert.equal(searchMatch(p,query),true,query);
 assert.equal(searchMatch(p,'Festival of Lights'),false);
 assert.ok(records.find(r=>r.background_id==='BG-0250').related_product_ids.includes(indiaId));
 assert.ok(!records.find(r=>r.background_id==='BG-0283').related_product_ids.includes(indiaId));
});

test('the atlas shows Wild Area Global after its shared artwork became available during Into the Wild',()=>{
 const wild=records.find(r=>r.background_id==='BG-0284');
 assert.equal(wild.release_state,'released');
 assert.ok(filterBackgrounds(records).includes(wild));
 assert.ok(filterBackgrounds(records,{query:'Wild Area'}).includes(wild));
 assert.ok(!filterBackgrounds(records,{state:'upcoming'}).includes(wild));
});

test('published atlas card images do not depend on the deferred reference document',()=>{
 const references=read('data/background-reference-facts.json');
 for(const row of records)assert.equal(referenceArtwork(row),referenceArtwork(row,references),row.background_id);
});

test('product shares render an escaped static preview and preserve a direct-link fallback',()=>{
 const pages=buildProductShares(),html=pages.get(indiaId);
 assert.ok(html.includes('og:title" content="'+JSON.parse(readFileSync(new URL('../data/product-shares.json',import.meta.url),'utf8')).find(r=>r.id===indiaId).name+'"'),'preview title is the Chinese name');
 assert.ok(html.includes('og:description" content="'+JSON.parse(readFileSync(new URL('../data/product-shares.json',import.meta.url),'utf8')).find(r=>r.id===indiaId).name_en+'・'),'English name moves to the description');
 assert.ok(html.includes('og:image" content="https://wujacky.com/assets/og/p/'+indiaId+'.jpg?v='),'landscape preview image made for share cards');assert.ok(html.includes('og:image:width" content="1200"'));
 assert.equal(readFileSync(new URL('../p/'+indiaId+'.html',import.meta.url),'utf8'),html);
 const crafted=productSharePage({id:'00000000-0000-4000-8000-000000000001',name:'<name>',name_en:'"title"',image:'javascript:alert(1)'});
 assert.ok(crafted.includes('<title>&lt;name&gt;</title>'));
 assert.ok(crafted.includes('content="&quot;title&quot;・'));
 assert.ok(crafted.includes('assets/og/store.jpg'));
 const base='https://example.test/shop/index.html?src=threads';
 assert.equal(productShareLink(base,indiaId,'ja'),'https://example.test/shop/p/'+indiaId.slice(0,8));
 assert.equal(readFileSync(new URL('../p/'+indiaId.slice(0,8)+'.html',import.meta.url),'utf8'),html,'short page matches the long page');
 assert.equal(productShareLink(base,'new-id','ja'),'https://example.test/shop/index.html?product=new-id&lang=ja');
});
