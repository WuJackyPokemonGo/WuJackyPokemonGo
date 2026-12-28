import test from 'node:test';
import assert from 'node:assert/strict';
import {searchMatch,inquiryText,stockLabel,loadPublicCatalog} from '../storefront-service.mjs';
import {setLocale,t,productName,productDescription,resolveLocale} from '../storefront-locale.mjs';
const expo={id:'expo',sku:'02',name:'皮卡丘、小火龍、傑尼龜、妙蛙種子-大阪萬博',name_en:'Pikachu / Charmander / Squirtle / Bulbasaur – EXPO 2025 Osaka',dex:1,aliases:['0001','0004','0007','0025'],tags:['背景'],images:[],status:'available',price:500};
test('bundle search matches every name and dex in either locale; numbers do not match unrelated years or substrings',()=>{for(const lang of ['zh','en']){setLocale(lang);for(const q of ['皮卡丘','小火龍','傑尼龜','妙蛙種子','Pikachu','Charmander','Squirtle','Bulbasaur','1','4','7','25','0001','0004','0007','0025','#0007','０００７'])assert.equal(searchMatch(expo,q),true,q);for(const q of ['2025','0002','9999'])assert.equal(searchMatch(expo,q),false,q)}setLocale('zh')});
test('language switches both ways without changing original product names, prices or category values',()=>{setLocale('en');assert.equal(t('背景'),'Background');assert.equal(productName(expo),expo.name_en);assert.equal(searchMatch(expo,'background'),true);setLocale('zh');assert.equal(t('背景'),'背景');assert.equal(productName(expo),expo.name);assert.equal(expo.price,500);assert.deepEqual(expo.tags,['背景'])});
test('English inquiry hides SKU and preserves product name, quantity, price and buyer notes',()=>{const text=inquiryText([expo],[{id:'expo',qty:2}],'Please confirm','en');assert.match(text,/Pikachu/);assert.ok(!text.includes('02｜'));assert.match(text,/× 2/);assert.match(text,/NT\$ 1,000/);assert.match(text,/not a confirmed order/);assert.match(text,/Please confirm/)});
test('English low-stock labels retain accurate quantity and tone',()=>assert.deepEqual(stockLabel({status:'low_stock',stock_quantity:5},'en'),{text:'5 left',tone:'low'}));
test('English landing cards, shop banner title and header prompt do not stay in Chinese',()=>{
 const pairs=[
  ['商品目錄','Collection'],
  ['色違、極巨化、限定背景，挑好加入購物車','Browse Shiny and Dynamax Pokémon and limited backgrounds, then add your picks to your cart.'],
  ['逛商品 →','Browse products →'],
  ['背景圖鑑','Backgrounds'],
  ['歷年地點與特殊背景，9種語言可查','Explore past Location and Special Backgrounds in nine languages.'],
  ['查背景 →','Explore backgrounds →'],
  ['世界地圖','World map'],
  ['按城市找活動與限定背景','Find events and limited backgrounds by city.'],
  ['看地圖 →','Open the map →'],
  ['九大地區','Nine regions'],
  ['🌐 選擇您的語言','🌐 Choose your language'],
  ['Language / 語言','Language'],
  ['聯絡方式 / Contact','Contact']
 ];
 for(const [zh,en] of pairs){assert.equal(t(zh,'en'),en,zh);assert.equal(t(zh,'zh'),zh);assert.doesNotMatch(en,/[\u4e00-\u9fff]/)}
 assert.match(t('🌐 選擇您的語言','ja'),/言語/);
});
test('Osaka individual-price notes translate both saved newline representations without changing amounts',()=>{for(const sep of ['\n','\\n']){const description=['小火龍1/200','皮卡丘、傑尼龜、妙蛙種子1/150','四隻各一套500'].join(sep);const translated=productDescription({description},'en');assert.match(translated,/Charmander: NT\$200/);assert.match(translated,/NT\$150/);assert.match(translated,/NT\$500/);assert.equal(productDescription({description},'zh'),description)}});

test('first visit follows the phone language list; any of the nine site languages is picked automatically',()=>{assert.equal(resolveLocale(null,['en-US']),'en');assert.equal(resolveLocale(null,['vi-VN','zh-TW']),'vi');assert.equal(resolveLocale(null,['zh-TW','en-US']),'zh');assert.equal(resolveLocale(null,['zh-CN']),'zh');assert.equal(resolveLocale(null,[],'en-GB'),'en');for(const[phone,want]of[['ja-JP','ja'],['ko-KR','ko'],['th-TH','th'],['id-ID','id'],['in-ID','id'],['es-MX','es'],['pt-BR','pt'],['pt_PT','pt']])assert.equal(resolveLocale(null,[phone]),want,phone);assert.equal(resolveLocale(null,['fr-FR','ja-JP']),'ja','skips unsupported languages to the next preference');assert.equal(resolveLocale(null,['fr-FR','de-DE'],'fr-FR'),'en','nothing supported falls back to English');assert.equal(resolveLocale(null,[]),'zh','no browser info keeps the Chinese default')});
test('explicit visitor language preference overrides browser language',()=>{assert.equal(resolveLocale('zh',['en-US']),'zh');assert.equal(resolveLocale('en',['zh-TW']),'en');assert.equal(resolveLocale('invalid',['en-US']),'en')});
test('share-link language takes priority; unsupported values retain normal fallback',()=>{assert.equal(resolveLocale('zh',['zh-TW'],'zh-Hant','en'),'en');assert.equal(resolveLocale('en',['en-US'],'en-US','zh'),'zh');for(const value of [null,'','fr','EN'])assert.equal(resolveLocale('zh',['en-US'],'en-US',value),'zh')});
test('share links set the language for this visit without replacing the remembered one, preserving background selection, even with storage blocked',async()=>{
 const previousLocation=Object.getOwnPropertyDescriptor(globalThis,'location'),previousStorage=Object.getOwnPropertyDescriptor(globalThis,'localStorage'),previousHistory=Object.getOwnPropertyDescriptor(globalThis,'history');
 try{
  for(const blocked of [false,true]){
   let saved='zh';
   const pageLocation={href:'https://example.com/backgrounds.html?background=BG-0001&lang=en&from=store#detail'};
   const historyState={fromCatalog:true};
   Object.defineProperty(globalThis,'location',{configurable:true,value:pageLocation});
   Object.defineProperty(globalThis,'history',{configurable:true,value:{state:historyState,replaceState(state,title,url){assert.equal(state,historyState);pageLocation.href=String(url)}}});
   Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem(){if(blocked)throw Error('blocked');return saved},setItem(key,value){if(blocked)throw Error('blocked');saved=value}}});
   const module=await import('../storefront-locale.mjs?share-link-test='+blocked);
   assert.equal(module.getLocale(),'en');if(!blocked)assert.equal(saved,'zh','a link does not replace the remembered language');
   assert.equal(new URL(location.href).searchParams.get('background'),'BG-0001');
   module.setLocale('zh');assert.equal(module.getLocale(),'zh');
   const params=new URL(location.href).searchParams;assert.deepEqual([params.get('background'),params.get('from'),new URL(location.href).hash],['BG-0001','store','#detail']);
   assert.equal(params.get('lang'),blocked?'zh':null);
   const reloaded=await import('../storefront-locale.mjs?share-link-reloaded='+blocked);
   // Chinese is the default, so switching back to zh drops ?lang=zh. When storage is blocked the choice cannot be remembered, so the URL keeps it.
   assert.equal(reloaded.getLocale(),'zh');
  }
 }finally{
  if(previousLocation)Object.defineProperty(globalThis,'location',previousLocation);else delete globalThis.location;
  if(previousStorage)Object.defineProperty(globalThis,'localStorage',previousStorage);else delete globalThis.localStorage;
  if(previousHistory)Object.defineProperty(globalThis,'history',previousHistory);else delete globalThis.history;
 }
});

import {productLink} from '../product-link.mjs';

test('new storefront locales localize categories, stock and inquiries and survive share links',()=>{
 const cases=[
  ['ja','背景','在庫'],
  ['ko','배경','재고'],
  ['vi','Phông nền','Tồn kho'],
  ['th','พื้นหลัง','ในสต็อก']
 ];
 for(const [lang,category,stock] of cases){
  const url=new URL(productLink('https://example.test/?extra=1','product-id',lang));
  assert.equal(url.searchParams.get('product'),'product-id');
  assert.equal(resolveLocale('zh',['en-US'],'zh-Hant',url.searchParams.get('lang')),lang);
  assert.equal(t('背景',lang),category);
  assert.notEqual(t('背景收藏圖鑑',lang),'背景收藏圖鑑');
  assert.equal(resolveLocale(lang,['zh-TW']),lang);
  assert.ok(searchMatch(expo,category));
  assert.ok(stockLabel({status:'available',stock_quantity:10},lang).text.includes(stock));
  assert.ok(inquiryText([expo],[], '',lang).includes(t('購物車',lang)));
  assert.equal(productName(expo,lang),expo.name_en);
 }
});
