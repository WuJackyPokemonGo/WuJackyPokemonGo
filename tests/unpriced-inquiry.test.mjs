// 第九階段 P0-3 決策 6：未定價商品顯示「請洽詢」，不能直接結帳，不得當作免費。
import test from 'node:test';import assert from 'node:assert/strict';
import {listedPrice,withListedPrices} from '../storefront-service.mjs';
import {itemState} from '../checkout-service.mjs';
test('只有正整數才算有售價；0、負數、小數、文字、null 都當請洽詢',()=>{
 for(const v of [0,-1,1.5,'100',null,undefined,NaN,2**60])assert.equal(listedPrice(v),null,String(v));
 assert.equal(listedPrice(1),1);assert.equal(listedPrice(1200),1200);
 assert.deepEqual(withListedPrices([{id:'a',price:0},{id:'b',price:300},{id:'c',price:null}]).map(p=>p.price),[null,300,null]);
});
test('售價 0 的商品在購物車／結帳是「詢價」狀態，不能結帳',()=>{
 const p={id:'a',price:0,status:'available',stock_quantity:5};
 assert.equal(itemState(p,1),'inquiry');
 assert.equal(itemState({...p,price:500},1),'ok');
});
test('商店與結帳兩條讀商品的路都經過售價轉換',async()=>{
 const src=(await import('node:fs')).readFileSync(new URL('../storefront-service.mjs',import.meta.url),'utf8');
 // 每一條路（最新、第一批、先給的備份、最後的備份）都要轉換，直接跑一次。
 const {loadCatalogWithFallback}=await import('../storefront-service.mjs'),free=i=>({id:'p'+i,name:'A',aliases:[],tags:[],images:[],price:0}),hundred=Array.from({length:100},(_,i)=>free(i)),file={generated_at:'2026-12-01T00:00:00Z',products:[free(1)]},seen=[];
 const reply=(d,status=200)=>new Response(JSON.stringify(d),{status});
 const live=async(url,o)=>String(url).startsWith('data/')?reply(file):String(url).endsWith('version')?reply({catalog:'a',overrides:'b'}):reply(JSON.parse(o.body).p_offset?[free(100)]:hundred);
 seen.push((await loadCatalogWithFallback(live,{onFirst:r=>seen.push(r)})).products);
 const dead=async url=>String(url).startsWith('data/')?reply(file):new Promise((_,no)=>setTimeout(()=>no(Error('down')),30));
 seen.push((await loadCatalogWithFallback(dead,{waitMs:5,onBackup:b=>seen.push(b.products)})).products);
 assert.equal(seen.length,4);for(const rows of seen)assert.ok(rows.length&&rows.every(p=>p.price===null));
 assert.match(src,/export async function loadCurrentCatalog\(fetcher=fetch\)\{return withListedPrices\(await loadCurrentCatalogRaw\(fetcher\)\)\}/);
});
