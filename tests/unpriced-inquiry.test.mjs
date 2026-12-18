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
 assert.match(src,/export async function loadCatalogWithFallback\(fetcher=fetch\)\{const r=await loadCatalogWithFallbackRaw\(fetcher\);return \{\.\.\.r,products:withListedPrices\(r\.products\)\}\}/);
 assert.match(src,/export async function loadCurrentCatalog\(fetcher=fetch\)\{return withListedPrices\(await loadCurrentCatalogRaw\(fetcher\)\)\}/);
});
