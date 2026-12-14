import test from 'node:test';
import assert from 'node:assert/strict';
import {PAGE_SIZE,contactAction,matchesOffer} from '../catalog-browse.mjs';
import {supportedLocales,tr} from '../storefront-locale.mjs';
const p={status:'available',stock_quantity:1,price:50};
test('catalog filters include bounds, exclude unknown prices only when filtering by price',()=>{
 const filter={onlyStock:true,min:'50',max:'100'};
 assert.equal(PAGE_SIZE,24);
 assert.ok(matchesOffer(p,filter));
 assert.ok(matchesOffer({...p,status:'low_stock',price:100},filter));
 for(const price of [49,101,null])assert.ok(!matchesOffer({...p,price},filter));
 assert.ok(matchesOffer({...p,price:null},{onlyStock:true,min:'',max:''}));
 for(const status of ['inquiry_only','sold_out','coming_soon'])assert.ok(!matchesOffer({...p,status},filter));
 for(const stock_quantity of [0,null])assert.ok(!matchesOffer({...p,stock_quantity},filter));
});
test('restock takes precedence over missing price, unreleased items have no inquiry action',()=>{
 assert.equal(contactAction(p),null);
 assert.equal(contactAction({...p,price:null}),'LINE 詢問');
 assert.equal(contactAction({...p,stock_quantity:null}),'LINE 詢問');
 assert.equal(contactAction({...p,status:'inquiry_only'}),'LINE 詢問');
 assert.equal(contactAction({...p,status:'sold_out',price:null}),'LINE 詢問補貨');
 assert.equal(contactAction({...p,status:'coming_soon',price:null}),null);
});
test('offer filters and paging have translations',()=>{
 for(const code of supportedLocales.slice(2))for(const label of ['只看有貨','最低價','最高價','載入更多商品'])assert.ok(tr(label,'',code));
});
