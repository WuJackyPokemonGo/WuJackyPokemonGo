import test from 'node:test';
import assert from 'node:assert/strict';
import {catalogPayload,createCatalogService,publicProduct} from '../catalog-service.mjs';
import {imageType} from '../image-upload.mjs';
const valid={sku:'A',name_zh:'木守宮',name_en:'Treecko',public_price_twd:'0',publication_status:'published',supply_status:'available',aliases:' Treecko, 木守宮,Treecko ',pokedex_number:'252',first_stocked_at:'2026-10-22',manual_sort_order:'1',low_stock_threshold:'3'};
test('catalog values preserve zero price, deduplicate aliases, and use Taiwan midnight',()=>{const p=catalogPayload(valid);assert.equal(p.public_price_twd,0);assert.deepEqual(p.aliases,['Treecko','木守宮']);assert.equal(p.first_stocked_at,'2026-10-22T00:00:00+08:00');assert.equal(p.pokedex_number,252)});
for(const [key,value] of [['pokedex_number','0'],['manual_sort_order','-1'],['low_stock_threshold','1.5'],['first_stocked_at','2026-02-30'],['aliases','x'.repeat(101)]])test(`invalid ${key} is rejected`,()=>assert.throws(()=>catalogPayload({...valid,[key]:value})));
test('atomic product save sends categories and exact server version, excludes stock',async()=>{let sent;const s=createCatalogService({rpc:async(name,args)=>{sent={name,args};return{data:{id:'p'},error:null}}});await s.save({...valid,quantity_on_hand:99},{id:'p',updated_at:'version'},['c','c']);assert.equal(sent.name,'admin_save_catalog_product');assert.deepEqual(sent.args.p_category_ids,['c']);assert.equal(sent.args.p_expected_updated_at,'version');assert.equal('quantity_on_hand' in sent.args.p_values,false)});
test('catalog pagination does not truncate at first 200 records',async()=>{const ranges=[];const s=createCatalogService({from:()=>({select(){return this},order(){return this},async range(a,b){ranges.push([a,b]);return{data:Array.from({length:a===0?200:1},(_,i)=>({id:a+i})),error:null}}})});assert.equal((await s.list()).length,201);assert.deepEqual(ranges,[[0,199],[200,399]])});
test('public DTO strips accidentally provided private fields',()=>{const p=publicProduct({id:'p',name_zh:'A',price_is_inquiry:true,public_price_twd:9,unit_cost_twd:5,quantity_on_hand:99,source_reference:'private',tags:[]});assert.equal(p.price,null);assert.equal('quantity_on_hand' in p,false);assert.equal('unit_cost_twd' in p,false);assert.equal('source_reference' in p,false)});
test('image header detection rejects SVG and spoofed formats',()=>{assert.equal(imageType(new Uint8Array([255,216,255])).mime,'image/jpeg');assert.equal(imageType(new Uint8Array([137,80,78,71,13,10,26,10])).mime,'image/png');assert.throws(()=>imageType(new TextEncoder().encode('<svg/>')))});
test('image metadata failure never deletes an uncertain upload',async()=>{const uploads=[];const s=createCatalogService({storage:{from:()=>({upload:async(path)=>{uploads.push(path);return{data:{},error:null}}})},from:()=>({insert(){return this},select(){return this},single:async()=>({error:Error('disconnected after metadata commit')})})});await assert.rejects(s.addImage('p',{original:new Blob(['x'],{type:'image/png'}),thumbnail:new Blob([new Uint8Array([82,73,70,70,0,0,0,0,87,69,66,80])],{type:'image/webp'}),extension:'png',alt:'x'}),/disconnected/);assert.equal(uploads.length,2);assert.match(uploads[0],/original.png$/);assert.match(uploads[1],/thumb.webp$/)});

test('admin sorting preserves the default order and supports newest and name without mutating input',async()=>{
 const {sortCatalogProducts}=await import('../catalog-service.mjs');
 const products=[{id:'b',name_zh:'B',created_at:'2026-11-01'},{id:'a',name_zh:'A',created_at:'2026-11-03'},{id:'c',name_zh:'C',created_at:null}];
 assert.deepEqual(sortCatalogProducts(products).map(p=>p.id),['b','a','c']);
 assert.deepEqual(sortCatalogProducts(products,'newest').map(p=>p.id),['a','b','c']);
 assert.deepEqual(sortCatalogProducts(products,'name').map(p=>p.id),['a','b','c']);
 assert.deepEqual(products.map(p=>p.id),['b','a','c']);
});

test('newest sorting prioritizes stock dates returned by the catalog list query',async()=>{
 const {sortCatalogProducts}=await import('../catalog-service.mjs');
 const records=[{id:'old',name_zh:'A',created_at:'2026-11-06T00:00:00Z',first_stocked_at:'2026-11-01T00:00:00Z'},{id:'new',name_zh:'Z',created_at:'2026-11-05T00:00:00Z',first_stocked_at:'2026-11-05T00:00:00Z'}];
 let selection;
 const service=createCatalogService({from:()=>({select(fields){selection=fields;return this},order(){return this},async range(){return {data:records.map(row=>Object.fromEntries(Object.entries(row).filter(([key])=>selection.split(',').includes(key)))),error:null}}})});
 const loaded=await service.list();
 assert.deepEqual(sortCatalogProducts(loaded,'newest').map(p=>p.id),['new','old']);
 assert.deepEqual(sortCatalogProducts(loaded,'name').map(p=>p.id),['old','new']);
});
test('aliases allow up to 100 entries (Jacky 2026-12-08: sets need many names)',()=>{
 const many=Array.from({length:100},(_,i)=>'別名'+i).join(',');
 assert.equal(catalogPayload({...valid,aliases:many}).aliases.length,100);
 assert.throws(()=>catalogPayload({...valid,aliases:many+',再一個'}),/最多 100 個/);
});
