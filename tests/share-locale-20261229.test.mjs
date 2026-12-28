// 這次造訪的語言和記住的語言分開：打開分享連結不會改掉客人記住的語言；儲存被擋時靠網址帶語言。
// 實際畫面見 scripts/share-locale-check.cjs。
import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
const SITE='https://wujacky.com/',ALL=['zh','en','ja','ko','vi','th','id','es','pt'];let n=0;
const box=init=>{const m=new Map(Object.entries(init));return {m,getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,String(v)),removeItem:k=>m.delete(k)}};
// 一位客人（一個分頁）：open 載入一頁，回傳那一頁的語言模組。
function visitor({saved=null,phone='en-US',blocked=false}={}){const local=box(saved?{wj_store_locale:saved}:{}),session=box({}),deny={get(){throw Error('blocked')}};let listeners;
 const v={local,session,loc:null,remembered:()=>local.getItem('wj_store_locale'),newTab(){session.m.clear()},
  async open(url){v.loc={href:new URL(url,SITE).href,get origin(){return SITE.slice(0,-1)}};listeners={};const put=(k,d)=>Object.defineProperty(globalThis,k,{configurable:true,...d});
   put('location',{value:v.loc});put('navigator',{value:{languages:[phone],language:phone}});put('history',{value:{state:null,replaceState:(s,t,u)=>{v.loc.href=String(u)}}});put('localStorage',blocked?deny:{value:local});put('sessionStorage',blocked?deny:{value:session});
   put('document',{value:{getElementById:()=>({querySelector:()=>({})}),addEventListener:(e,f)=>{listeners[e]=f}}});return v.page=await import('../storefront-locale.mjs?visit='+n++)},
  // 點一個站內連結：回傳實際會打開的網址。
  click(href,target=''){const a={target,href:new URL(href,v.loc.href).href,getAttribute:()=>href};listeners.click?.({target:{closest:()=>a}});return a.href},
  done(){for(const k of ['location','history','localStorage','sessionStorage','document'])delete globalThis[k]}};return v}
const lang=v=>new URL(v.loc.href).searchParams.get('lang');
test('記住外語的客人打開中文分享再逛各頁：這次都是中文，記住的語言不變；新分頁恢復原本語言',async()=>{for(const mine of ALL.slice(1)){const v=visitor({saved:mine});assert.equal((await v.open('shop.html?product=x&src=share')).getLocale(),'zh');
  for(const url of ['index.html?lang=zh','shop.html','backgrounds.html?lang=zh','map.html?lang=zh','account.html','checkout.html','shop.html?product=y']){assert.equal((await v.open(url)).getLocale(),'zh',url);assert.equal(v.remembered(),mine,url)}
  v.newTab();assert.equal((await v.open('shop.html')).getLocale(),mine);v.done()}});
test('客人自己切換語言才更新記住的語言；切回中文網址不帶 lang',async()=>{for(const pick of ALL){const v=visitor({saved:pick==='ja'?'ko':'ja'}),p=await v.open('shop.html?product=x&src=share');p.setLocale(pick);assert.equal(v.remembered(),pick);assert.equal(lang(v),pick==='zh'?null:pick);v.newTab();assert.equal((await v.open('index.html')).getLocale(),pick);v.done()}});
test('?lang= 連結：這次照連結；已經記住別的語言就不改；完全沒記住過才當作第一次的語言',async()=>{for(const l of ALL){let v=visitor({saved:l==='ko'?'ja':'ko'});const mine=v.remembered();assert.equal((await v.open('index.html?lang='+l)).getLocale(),l);assert.equal(v.remembered(),mine);assert.equal((await v.open('shop.html')).getLocale(),l);assert.equal(lang({loc:{href:SITE}}),null);v.done();
  v=visitor({phone:'fr-FR'});await v.open('index.html?lang='+l);assert.equal(v.remembered(),l);v.newTab();assert.equal((await v.open('shop.html')).getLocale(),l);v.done()}
 const v=visitor();await v.open('shop.html?product=x&src=share');await v.open('index.html?lang=zh');assert.equal(v.remembered(),null,'從中文分享逛進來，不算客人選過中文');v.newTab();assert.equal((await v.open('index.html')).getLocale(),'en');v.done()});
test('暫時顯示中文（翻譯載不到）：不改記住的語言、這次的語言和網址',async()=>{const v=visitor({saved:'ja'}),p=await v.open('index.html?lang=es');p.setLocale('zh',false);assert.equal(p.getLocale(),'zh');assert.deepEqual([v.remembered(),lang(v)],['ja','es']);assert.equal((await v.open('shop.html')).getLocale(),'es');v.done()});
test('擋儲存、英文手機：中文頁面點到哪一頁都是中文；中文手機不多帶參數',async()=>{const v=visitor({blocked:true});for(const from of ['index.html?lang=zh','shop.html?product=x&src=share'])for(const href of ['shop.html?product=y','account.html','checkout.html?order=1','index.html','guide.html#mini-ptc']){assert.equal((await v.open(from)).getLocale(),'zh');const to=v.click(href);assert.equal(new URL(to).searchParams.get('lang'),'zh',href);assert.equal(new URL(to).hash,new URL(href,SITE).hash);assert.equal((await v.open(to)).getLocale(),'zh')}
 const p=await v.open('index.html');assert.equal(p.getLocale(),'en');p.setLocale('zh');assert.equal(lang(v),'zh','不能記住時，網址要留著語言，返回和重新整理才不會變');assert.equal((await v.open(v.loc.href)).getLocale(),'zh');v.done();
 const tw=visitor({blocked:true,phone:'zh-TW'}),q=await tw.open('index.html');assert.equal(tw.click('shop.html?product=y'),SITE+'shop.html?product=y');q.setLocale('ja');q.setLocale('zh');assert.equal(lang(tw),null);assert.equal(tw.click('account.html'),SITE+'account.html');tw.done()});
test('擋儲存時九種語言都跟著走；不動對外連結、分享網址、同頁錨點、已帶 lang 的連結',async()=>{for(const l of ALL.slice(2)){const v=visitor({blocked:true});await v.open('index.html?lang='+l);assert.equal(new URL(v.click('account.html')).searchParams.get('lang'),l);v.done()}
 const v=visitor({blocked:true});await v.open('shop.html?product=x&src=share');for(const href of ['https://lin.ee/x','https://example.com/shop.html','p/WJ-0005','#top','shop.html?lang=en','mailto:a@b.c'])assert.equal(v.click(href),new URL(href,v.loc.href).href,href);v.done()});
test('儲存正常：同分頁連結不多帶參數；另開新分頁的連結才補這次的語言',async()=>{const v=visitor({saved:'ja'});await v.open('shop.html?product=x&src=share');assert.equal(v.click('account.html'),SITE+'account.html');assert.equal(new URL(v.click('account.html','_blank')).searchParams.get('lang'),'zh');v.done()});
test('頁面裡提前判斷語言的小程式和購買須知也看這次的語言',()=>{const read=f=>readFileSync(new URL('../'+f,import.meta.url),'utf8');for(const f of ['index.html','shop.html','backgrounds.html','map.html','checkout.html','checkout-review.html','account.html']){const html=read(f);assert.equal(html.split('localStorage.getItem("wj_store_locale")').length,html.split('sessionStorage.getItem("wj_visit_locale")').length,f)}assert.match(read('guide.mjs'),/visitLocale\(\)/)});
