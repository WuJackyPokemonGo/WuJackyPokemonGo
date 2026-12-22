import test from 'node:test';
import assert from 'node:assert/strict';
import {readCatalogView,catalogViewUrl,detailViewUrl} from '../catalog-view-url.mjs';
const href='https://wujacky.com/shop.html?lang=ja&q=Champions&product=previous&from=bg#products';
test('stock, price, sort and categories round-trip without losing search or product context',()=>{
 const expected={onlyStock:true,min:'10',max:'200',sort:'price-low',tags:['色違','背景']};
 const url=catalogViewUrl(href,expected);
 assert.deepEqual(readCatalogView(url.href),expected);
 assert.equal(url.searchParams.get('q'),'Champions');
 assert.equal(url.searchParams.get('product'),'previous');
 assert.equal(url.hash,'#products');
 const reset=catalogViewUrl(url.href,{});
 assert.equal(reset.href,href);
});
test('opening, switching and closing details update only the active product',()=>{
 const next=detailViewUrl(href,'new-item');
 assert.equal(next.searchParams.get('product'),'new-item');
 assert.equal(detailViewUrl(next.href,null).href,'https://wujacky.com/shop.html?lang=ja&q=Champions&from=bg#products');
});
test('unsupported filter values are ignored',()=>{
 assert.deepEqual(readCatalogView('https://wujacky.com/shop.html?stock=yes&min=-1&max=Infinity&sort=other&tag=a&tag=a'),{onlyStock:false,min:'',max:'',sort:'manual',tags:['a']});
});
