// 首頁說清楚賣的是什麼、品名不切掉關鍵規格。
import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
import {purchaseRows} from '../purchase-info.mjs';
globalThis.localStorage??={getItem:()=>null,setItem(){}};
const {t,setLocale}=await import('../storefront-locale.mjs');const read=f=>readFileSync(new URL('../'+f,import.meta.url),'utf8');
test('首頁寫出買到的是帳號：和購物車同一句，九種語言都有翻譯，不寫交付時間',()=>{
 const m=read('index.html').match(/<p class="hero-gets"><strong>([^<]+)<\/strong><span>([^<]+)<\/span><\/p>/);assert.ok(m);assert.equal(m[2],purchaseRows(null)[0].text[0]);
 for(const l of ['en','ja','ko','vi','th','id','es','pt']){setLocale(l);for(const s of m.slice(1)){assert.notEqual(t(s),s,l+' '+s)}assert.doesNotMatch(t(m[2]),/小時|hour|時間/)}setLocale('zh')});
test('最新上架的品名不限兩行',()=>assert.match(read('showcase.css'),/#newestGrid \.newest-name\{display:block;overflow:visible\}/));
