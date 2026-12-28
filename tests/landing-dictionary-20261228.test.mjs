// 首頁只載目前語言的字典（假的網路回應，不連外）。實際畫面見 scripts/landing-dictionary-check.cjs。
import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync,existsSync} from 'node:fs';
import {additionalLocales,translatedLabel,singularLabel,rows,singular,backgroundLabels} from '../storefront-translations.mjs';
import {labels,resolveLocale,supportedLocales} from '../storefront-locale.mjs';
import * as build from '../scripts/build-landing.mjs';
const read=f=>readFileSync(new URL('../'+f,import.meta.url),'utf8');
globalThis.__I18N_VERSION__='test';let n=0;const fresh=()=>import('../storefront-translations-lazy.mjs?case='+n++);
const files=build.localeFiles(),body=l=>files.get(`assets/i18n/${l}.json`);
async function withFetch(fn,run){const real=globalThis.fetch;globalThis.fetch=fn;try{await run()}finally{globalThis.fetch=real}}

test('首頁程式不帶其他語言的字典；商店、結帳照舊內含全部語言',()=>{
 const text=f=>read(f).replace(/\\u([0-9a-f]{4})/gi,(_,h)=>String.fromCharCode(parseInt(h,16))).replace(/\\u\{([0-9a-f]+)\}/gi,(_,h)=>String.fromCodePoint(parseInt(h,16))),js=text('assets/landing.bundle.js');for(const l of additionalLocales)for(const key of ['只看有貨','查看商品詳情 ›'])assert.ok(!js.includes(translatedLabel(key,l)),l+' '+key);
 assert.ok(js.length<130_000,'首頁程式 '+js.length);assert.ok(text('assets/storefront.bundle.js').includes(translatedLabel('只看有貨','ja')));
});
test('每種語言的字典檔和原本的翻譯逐句相同',async()=>{
 const keys=new Set([...Object.keys(rows),...Object.keys(backgroundLabels)]);assert.ok(keys.size>400);
 await withFetch(async url=>new Response(body(/i18n\/(\w+)\.json/.exec(url)[1])),async()=>{const lazy=await fresh();assert.deepEqual(lazy.additionalLocales,additionalLocales);
  for(const l of additionalLocales){assert.equal(read(`assets/i18n/${l}.json`),body(l),l+' 請重跑 npm run build');assert.equal(lazy.localeReady(l),false);assert.equal(await lazy.loadLocale(l),true);assert.equal(lazy.localeReady(l),true);
   for(const k of keys)assert.equal(lazy.translatedLabel(k,l),translatedLabel(k,l),l+' '+k);for(const k of Object.keys(singular))assert.equal(lazy.singularLabel(k,l),singularLabel(k,l),l+' '+k)}
  for(const k of ['constructor','toString','沒有這一句'])assert.equal(lazy.translatedLabel(k,'ja'),undefined);assert.equal(lazy.translatedLabel('搜尋','zh'),undefined)})});
test('中文、英文不下載字典；同一種語言同時要兩次只下載一次',async()=>{let calls=0;
 await withFetch(async()=>{calls++;return new Response(body('ja'))},async()=>{const lazy=await fresh();assert.equal(await lazy.loadLocale('zh'),true);assert.equal(await lazy.loadLocale('en'),true);assert.equal(calls,0);
  assert.deepEqual(await Promise.all([lazy.loadLocale('ja'),lazy.loadLocale('ja')]),[true,true]);await lazy.loadLocale('ja');assert.equal(calls,1)})});
test('載入失敗：再試一次；仍失敗回 false、不丟錯誤，下次可以重新載入',async()=>{for(const bad of [async()=>{throw TypeError('Failed to fetch')},async()=>new Response('',{status:404}),async()=>new Response('<!doctype html>'),async()=>new Response('{}')]){let calls=0,ok=false;
  await withFetch(async()=>{calls++;return ok?new Response(body('ko')):bad()},async()=>{const lazy=await fresh();assert.equal(await lazy.loadLocale('ko'),false);assert.equal(calls,2);assert.equal(lazy.localeReady('ko'),false);assert.equal(lazy.translatedLabel('搜尋','ko'),undefined);
   ok=true;assert.equal(await lazy.loadLocale('ko'),true);assert.equal(lazy.translatedLabel('搜尋','ko'),'검색')})}});
test('一直沒回應：6 秒後放棄，不會一直等',async t=>{t.mock.timers.enable({apis:['setTimeout']});
 await withFetch((url,{signal})=>new Promise((_,no)=>signal.addEventListener('abort',()=>no(signal.reason))),async()=>{const lazy=await fresh();let r;lazy.loadLocale('es').then(v=>r=v);t.mock.timers.tick(5999);await new Promise(setImmediate);assert.equal(r,undefined);t.mock.timers.tick(1);await new Promise(setImmediate);assert.equal(r,false)})});
test('首頁固定文字在主程式的中英對照裡都有：字典晚到也換得到、切得回來',()=>{
 const html=read('index.html').replace(/<(script|style)[\s\S]*?<\/\1>/g,''),keys=new Set([...html.matchAll(/>([^<]+)</g)].map(m=>m[1].trim()));for(const m of html.matchAll(/ (?:placeholder|aria-label|data-contact-label)="([^"]*)"/g))keys.add(m[1]);
 const known=[...keys].filter(k=>translatedLabel(k,'ja')!==undefined);assert.ok(known.length>15);assert.deepEqual(known.filter(k=>!Object.hasOwn(labels,k)),[])});
test('提前下載：語言判斷和主程式相同，網址只差在相對位置，版本一致',()=>{
 const html=read('index.html'),code=/<script>(\/\* 目前語言的翻譯檔[\s\S]*?)<\/script>/.exec(html)[1];
 const run=(lang,saved,languages,visit=null)=>{const added=[];new Function('location','localStorage','sessionStorage','navigator','document',code)({search:lang===null?'':'?lang='+lang},{getItem:()=>saved},{getItem:()=>visit},{languages,language:languages[0]},{createElement:()=>({}),head:{appendChild:x=>added.push(x)}});return added};
 for(const lang of [null,'ja','zh','xx',''])for(const visit of [null,'th','zh','bad'])for(const saved of [null,'ko','en','bad'])for(const languages of [['zh-TW'],['th-TH','en'],['in-ID'],['fr','pt-BR'],['fr']]){const want=resolveLocale(supportedLocales.includes(visit)?visit:saved,languages,languages[0]||'zh-Hant',lang),got=run(lang,saved,languages,visit);
  assert.deepEqual(got.map(x=>x.href),additionalLocales.includes(want)?[`assets/i18n/${want}.json?v=${build.i18nVersion()}`]:[],JSON.stringify([lang,visit,saved,languages]));if(got[0])assert.deepEqual([got[0].rel,got[0].as,got[0].crossOrigin],['preload','fetch','anonymous'])}
 assert.ok(supportedLocales.every(l=>['zh','en',...additionalLocales].includes(l)));assert.ok(html.indexOf(code)<html.indexOf('assets/landing.bundle.js?v=h',html.indexOf('</head>')))});
test('發布前檢查抓得到缺檔、內容不符、版本不符',()=>{assert.deepEqual(build.checkLocaleFiles(read),[]);
 const change=(file,fn)=>f=>f===file?fn(read(f)):read(f),v=build.i18nVersion();
 assert.match(build.checkLocaleFiles(read,f=>f!=='assets/i18n/th.json').join(),/th\.json 不存在/);assert.match(build.checkLocaleFiles(change('assets/i18n/vi.json',s=>s.slice(0,-9))).join(),/vi\.json 與翻譯內容不符/);
 for(const f of ['assets/landing.bundle.js','index.html'])assert.equal(build.checkLocaleFiles(change(f,s=>s.replaceAll(v,'h000'))).length,1,f);assert.ok(existsSync(new URL('../assets/i18n/ja.json',import.meta.url)))});
test('首頁商品連結：中文不帶 lang，其他語言帶；翻譯載不到、暫時顯示中文時帶原本選的語言',()=>{const js=read('landing.mjs'),code=/^const langPart=.*$/m.exec(js)[0],run=(wanted,shown,need=false)=>new Function('linkLocale','zhNeedsLang',code+';return langPart()')(()=>wanted??shown,()=>need);
 assert.equal(run(null,'zh'),'');assert.equal(run(null,'zh',true),'&lang=zh','儲存被擋、手機是外語');assert.equal(run(null,'en'),'&lang=en');assert.equal(run('ja','zh'),'&lang=ja');assert.equal(js.split('+langPart()').length-1,2);assert.doesNotMatch(js,/product=[^\n]*getLocale\(\)/)});
