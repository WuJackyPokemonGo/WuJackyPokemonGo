import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {searchMatch} from '../storefront-service.mjs';
import {supportedLocales} from '../storefront-locale.mjs';
import {getSearchSuggestions,applySearchSuggestion} from '../search-suggestions.mjs';

const lego={sku:'WJ-0021',name:'皮卡丘-樂高聯名',name_en:'Pikachu - LEGO Collaboration',tags:['色違','背景'],aliases:['樂高聯名','LEGO']};
const champion={sku:'WJ-0369',name:'拉帝亞斯-冠軍色背',name_en:'Latias - Champion Background',tags:['色違','背景'],aliases:['冠軍色背']};
const products=[lego,champion];
const options={products,resultCount:0,locale:'zh'};

test('聯名背卡只提供建議，不成為同義詞',()=>{
 assert.ok(products.every(p=>!searchMatch(p,'聯名背卡')));
 assert.deepEqual(getSearchSuggestions('聯名背卡',options),['樂高聯名','Champions 聯名色背']);
});
test('有結果、空搜尋、空目錄時不顯示建議',()=>{
 assert.deepEqual(getSearchSuggestions('Champions',{...options,resultCount:1}),[]);
 assert.deepEqual(getSearchSuggestions('  ',options),[]);
 assert.deepEqual(getSearchSuggestions('聯名背卡',{...options,products:[]}),[]);
});
test('不提供在目前篩選條件下無結果的建議',()=>{
 assert.deepEqual(getSearchSuggestions('聯名背卡',{...options,products:[lego]}),['樂高聯名']);
});
test('未知搜尋詞提供有結果的備用建議',()=>{
 assert.deepEqual(getSearchSuggestions('無效關鍵字',options),['背景','色違']);
});
test('九種語言都有可搜尋的建議文字',()=>{
 assert.equal(supportedLocales.length,9);
 for(const locale of supportedLocales)assert.deepEqual(getSearchSuggestions('聯名背卡',{...options,locale}),locale==='zh'?['樂高聯名','Champions 聯名色背']:['LEGO','Champions Celebration']);
});
test('點擊建議替換搜尋框，觸發一次 input',()=>{
 const input=new EventTarget();input.value='聯名背卡';let calls=0;
 input.addEventListener('input',()=>++calls);
 applySearchSuggestion(input,'樂高聯名');
 assert.equal(input.value,'樂高聯名');assert.equal(calls,1);
});
test('商品頁在 0 件區塊、LINE 連結之前插入建議',()=>{
 const src=readFileSync(new URL('../storefront.mjs',import.meta.url),'utf8');
 assert.match(src,/appendSearchSuggestions\(empty,offersNow,list\.length\);(appendShowAll\(empty\);)?const link=applyContactLink/);
});
test('提示句「試試以下搜尋詞：」九種語言都有自己的文字',async()=>{
 const {tr}=await import('../storefront-locale.mjs');
 const seen=new Set();
 for(const locale of supportedLocales){
  const text=tr('試試以下搜尋詞：','Try these searches:',locale);
  assert.ok(text&&text.trim(),locale);
  if(!['zh','en'].includes(locale))assert.notEqual(text,'Try these searches:',locale);
  seen.add(text);
 }
 assert.equal(seen.size,9);
});
