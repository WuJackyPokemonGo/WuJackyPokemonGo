// 後台 SKU 排序與數字搜尋（全部假資料）
import test from 'node:test';import assert from 'node:assert/strict';
import {sortCatalogProducts,searchCatalogProducts,skuNumber} from '../catalog-service.mjs';
const P=[
 {id:'1',sku:'WJ-0187',name_zh:'皮卡丘-測試A',name_en:'Pikachu Test A',pokedex_numbers:[25],aliases:['比卡超'],publication_status:'published'},
 {id:'2',sku:'WJ-0025',name_zh:'毽子草-測試B',name_en:'Hoppip Test B',pokedex_numbers:[187],aliases:['hoppip'],publication_status:'published'},
 {id:'3',sku:'WJ-1870',name_zh:'耿鬼-萬聖節',name_en:'Gengar Halloween',pokedex_numbers:[94],aliases:['耿鬼','gengar'],publication_status:'published'},
 {id:'4',sku:null,name_zh:'超夢-十週年（2187 測試）',name_en:'Mewtwo',pokedex_numbers:[150],aliases:['超夢'],publication_status:'draft'},
 {id:'5',sku:'WJ-0002',name_zh:'皮皮-月光',name_en:'Clefairy Moon',pokedex_numbers:[35],aliases:['皮皮','clefairy'],publication_status:'published'},
 {id:'6',sku:'OLD-77',name_zh:'舊編號商品',name_en:'Legacy',pokedex_numbers:[1],aliases:[],publication_status:'published'},
 {id:'7',sku:'',name_zh:'空白編號商品',name_en:'Blank',pokedex_number:187,aliases:[],publication_status:'published'}];
const skus=r=>r.map(p=>p.sku||`(${p.id})`);
const group=(q,key,opt)=>searchCatalogProducts(P,q,opt).groups.find(g=>g.key===key)?.rows??[];
test('skuNumber only reads WJ-digits',()=>{assert.equal(skuNumber('WJ-0187'),187);assert.equal(skuNumber('wj-12'),12);for(const v of [null,'','OLD-77','WJ-','WJ-12a'])assert.equal(skuNumber(v),null,String(v))});
test('sku_asc: WJ numbers small→large, no or other SKU last',()=>{
 const r=skus(sortCatalogProducts(P,'sku_asc'));assert.deepEqual(r.slice(0,4),['WJ-0002','WJ-0025','WJ-0187','WJ-1870']);assert.deepEqual(new Set(r.slice(4)),new Set(['(4)','OLD-77','(7)']))});
test('sku_desc: WJ numbers large→small, no or other SKU still last',()=>{
 const r=skus(sortCatalogProducts(P,'sku_desc'));assert.deepEqual(r.slice(0,4),['WJ-1870','WJ-0187','WJ-0025','WJ-0002']);assert.deepEqual(new Set(r.slice(4)),new Set(['(4)','OLD-77','(7)']))});
test('187 / wj187 / WJ-187 / wj 0187 / WJ-0187 all find WJ-0187 in the SKU group',()=>{
 for(const q of ['187','wj187','WJ-187','wj 0187','WJ-0187',' 0187 '])assert.deepEqual(skus(group(q,'sku')),['WJ-0187'],q)});
test('WJ-1870 and a name containing 2187 do not count as 187',()=>{
 const all=searchCatalogProducts(P,'187').groups.flatMap(g=>g.rows).map(p=>p.id);assert.ok(!all.includes('3'),'WJ-1870');assert.ok(!all.includes('4'),'name has 2187')});
test('plain number: results split into 商品編號 and 圖鑑號 groups',()=>{
 const r=searchCatalogProducts(P,'187');assert.equal(r.numeric,true);assert.deepEqual(r.groups.map(g=>[g.key,g.label]),[['sku','商品編號'],['dex','圖鑑號']]);
 assert.deepEqual(skus(r.groups[0].rows),['WJ-0187']);assert.deepEqual(skus(r.groups[1].rows).sort(),['(7)','WJ-0025'],'dex #187 incl. legacy pokedex_number field');
 assert.deepEqual(skus(group('25','sku')),['WJ-0025']);assert.deepEqual(skus(group('25','dex')),['WJ-0187'],'pikachu #25 in dex group, not SKU group')});
test('WJ-prefixed number searches SKU only (no 圖鑑號 group results)',()=>{for(const q of ['wj187','WJ-187','wj 0187'])assert.deepEqual(group(q,'dex'),[],q)});
test('a product in both groups is listed once, under 商品編號',()=>{
 const extra=[...P,{id:'8',sku:'WJ-0035',name_zh:'雙重',pokedex_numbers:[35],aliases:[],publication_status:'published'}];
 const r=searchCatalogProducts(extra,'35');assert.deepEqual(skus(r.groups[0].rows),['WJ-0035']);assert.deepEqual(skus(r.groups[1].rows),['WJ-0002'])});
test('products without SKU never show up for unrelated text searches',()=>{
 for(const q of ['gengar','耿鬼','皮皮','clefairy','比卡超','hoppip','wj','測試A']){const ids=searchCatalogProducts(P,q).groups.flatMap(g=>g.rows).map(p=>p.id);assert.ok(!ids.includes('4')&&!ids.includes('7'),`${q} → ${ids}`);assert.ok(ids.length>=1,q)}
 assert.deepEqual(searchCatalogProducts(P,'超夢').groups[0].rows.map(p=>p.id),['4'],'but still found by its own name');
 assert.deepEqual(searchCatalogProducts(P,'null').groups[0].rows,[],'"null" text is not matched from a missing SKU')});
test('text search, status filter and chosen sort still apply within each group',()=>{
 assert.deepEqual(skus(searchCatalogProducts(P,'測試',{order:'sku_desc'}).groups[0].rows),['WJ-0187','WJ-0025','(4)']);
 assert.deepEqual(searchCatalogProducts(P,'超夢',{status:'published'}).groups[0].rows,[]);
 assert.equal(searchCatalogProducts(P,'',{}).groups[0].rows.length,P.length);assert.equal(searchCatalogProducts(P,'').numeric,false)});
test('admin page offers both SKU sort options and renders group headings',async()=>{
 const {readFile}=await import('node:fs/promises');for(const f of ['admin.html','cloud-admin.html']){const h=await readFile(new URL('../'+f,import.meta.url),'utf8');assert.match(h,/<option value="sku_asc">商品編號（小到大）<\/option><option value="sku_desc">商品編號（大到小）<\/option>/,f)}
 const js=await readFile(new URL('../cloud-admin.mjs',import.meta.url),'utf8');assert.match(js,/searchCatalogProducts\(products/);assert.match(js,/相符（\$\{g\.rows\.length\}）/)});
