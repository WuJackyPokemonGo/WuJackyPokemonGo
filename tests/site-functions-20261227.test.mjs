// 從外觀分支搬過來的功能（配色和版面沒有搬）。不連網、沒有真實資料。
import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import vm from 'node:vm';
import {PAGE_DESCRIPTIONS,syncPageMeta} from '../page-meta.mjs';import {OG} from '../scripts/build-lang-pages.mjs';import {preloadFirstPhoto} from '../scripts/stage-pages.mjs';
import {pricesReversed} from '../catalog-browse.mjs';import {stockLabel,imageURL} from '../storefront-service.mjs';import {t} from '../storefront-locale.mjs';import {guideChoice} from '../guide.mjs';
const read=f=>readFileSync(new URL('../'+f,import.meta.url),'utf8'),LANGS=['zh','en','ja','ko','vi','th','id','es','pt'],shop=read('shop.html'),js=read('storefront.mjs');
const products=JSON.parse(read('tests/fixtures/catalog-snapshot.json')).products;
test('最低價大於最高價才說填反；相同、只填一個都不算',()=>{const p=(floor,ceiling)=>pricesReversed({floor,ceiling,min:floor,max:ceiling});assert.ok(p('500','100'));for(const [a,b] of [['100','500'],['100','100'],['','100'],['500','']])assert.ok(!p(a,b),a+'/'+b)});
test('庫存看得懂單位：單件是帳號，套組是套',()=>{const one={status:'available',stock_quantity:7,name:'皮卡丘',tags:[]};assert.equal(stockLabel(one,'en').text,'In stock: 7 accounts');assert.equal(stockLabel(one,'zh').text,'庫存：7 帳');assert.match(read('storefront-service.mjs'),/In stock: \{n\} set\(s\)/)});
test('其他七種語言：結帳前先說結帳頁是英文，每種語言都有翻譯',()=>{const key=js.match(/ENGLISH_CHECKOUT='([^']+)'/)[1];const texts=LANGS.slice(2).map(l=>t(key,l));assert.equal(new Set(texts).size,7);assert.ok(texts.every(x=>x&&x!==key));assert.match(js,/checkoutInEnglish=\(\)=>!\['zh','en'\]\.includes\(getLocale\(\)\)/)});
test('換語言時說明和分享標題一起換；首頁說明和短網址預覽相同',()=>{for(const [k,row] of Object.entries(PAGE_DESCRIPTIONS)){assert.equal(row.length,9,k);assert.equal(new Set(row).size,9,k)}LANGS.forEach((l,i)=>assert.equal(PAGE_DESCRIPTIONS.home[i],OG[l][3],l));
 const set={},doc={title:'標題',querySelector:q=>({setAttribute:(_,v)=>{set[q]=v}})};syncPageMeta('shop','ja',doc);assert.equal(set['meta[name="description"]'],PAGE_DESCRIPTIONS.shop[2]);assert.equal(set['meta[property="og:title"]'],'標題');assert.equal(set['meta[property="og:description"]'],PAGE_DESCRIPTIONS.shop[2]);
 assert.ok(shop.includes(PAGE_DESCRIPTIONS.shop[0])&&read('backgrounds.html').includes(PAGE_DESCRIPTIONS.atlas[0])&&read('map.html').includes(PAGE_DESCRIPTIONS.map[0]))});
test('首圖預載：依推薦排序取第一件；售完排後面；沒有照片就不加',()=>{
 const html='<head><link rel="stylesheet" href="a.css">',[a,b]=products.filter(p=>p.images.length&&p.status!=='sold_out'),out=preloadFirstPhoto(html,{products:[{...a,name:'甲',status:'sold_out'},b]});
 assert.ok(out.includes(`<link rel="preload" as="image" href="${imageURL(b.images[0].path)}" fetchpriority="high"><link rel="stylesheet"`));
 assert.equal(preloadFirstPhoto(html,{products:[{...a,images:[]},b]}),html);
});
test('各語言網址的 canonical 和 sitemap 一致；沒帶語言或亂帶的維持原網址',()=>{
 const sitemap=read('sitemap.xml'),locs=[...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m=>m[1]);let n=0;
 for(const page of ['index','shop','backgrounds','map','guide']){
  const html=read(page+'.html'),base=html.match(/<link rel="canonical" href="([^"]+)">/)[1],code=html.match(/rel="canonical"[^>]*><script>([\s\S]*?)<\/script>/)[1];
  const run=search=>{const link={href:base};vm.runInNewContext(code,{URLSearchParams,location:{search},document:{querySelector:()=>link}});return link.href};
  for(const loc of locs.filter(l=>l.startsWith(base+'?lang='))){assert.equal(run(new URL(loc).search),loc);n++}
  assert.equal(run(''),base);assert.equal(run('?lang=xx'),base);assert.equal(run('?background=a&lang=en'),base+'?lang=en');
 }
 assert.equal(n,locs.filter(l=>l.includes('?lang=')).length,'sitemap 每個語言網址都檢查到');
});
test('價格欄：停約 0.6 秒或離開欄位才套用，打到一半不會清空商品',()=>{
 const js=read('storefront.mjs');assert.match(js,/priceTyping=setTimeout\(applyPrices,600\)/);assert.match(js,/field\.onchange=applyPrices/);
});
test('會員資料讀取的時限只在會員頁指定時才有；改資料、改密碼、結帳頁讀取都不帶時限',async()=>{
 const {createMemberService}=await import('../member-service.mjs');
 const KEY='wj_member_session_v1',m=new Map([[KEY,JSON.stringify({access_token:'a',refresh_token:'r',expires_at:9e15,user:{id:'u'}})]]),seen=[];
 let hang=true;
 const s=createMemberService({storage:{getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)},fetcher:async(url,o)=>{seen.push([o.method,!!o.signal]);
  if(hang)return new Promise((_,no)=>{const keep=setTimeout(()=>no(Error('沒有逾時')),3000);o.signal?.addEventListener('abort',()=>{clearTimeout(keep);no(o.signal.reason)})});
  return new Response(JSON.stringify([{user_id:'u'}]))}});
 await assert.rejects(s.profile({timeout:30}),e=>e.name==='TimeoutError');assert.ok(s.session,'逾時不登出');
 hang=false;seen.length=0;await s.profile();await s.updateProfile({line_name:'x'});await s.changePassword('password-1','password-1');
 assert.deepEqual(seen,[['GET',false],['PATCH',false],['POST',false]]);
 assert.match(read('account.mjs'),/members\.profile\(\{timeout:left\(\)\}\)/);assert.match(read('checkout.mjs'),/profile=await members\.profile\(\)/);
});
test('登出先清掉訂單和個資，再等伺服器回應',()=>{
 assert.match(read('account.mjs'),/run\(async\(\)=>\{turn\+\+;[^}]*profile=null;orders=\[\];[^}]*const left=members\.signOut\(\);render\(\);await left;/);
});
test('登入後先換載入畫面再讀資料；讀不到時可重試；換帳號或登出時舊結果作廢；最新訂單在最上面',()=>{
 const js=read('account.mjs');assert.match(js,/async function refresh\(\)\{const mine=\+\+turn,[\s\S]*?loaded=false;[\s\S]*?\n render\(\);let found=null/);
 assert.equal(js.match(/then\(\(\)=>\{if\(done\)enter\(\)\}\)/g)?.length,3,'登入、註冊、改密碼');assert.match(js,/async function retry\(\)\{if\(!loaded\)return;/);assert.match(js,/if\(failed\)\{if\(members\.session\)unread=/);
 assert.match(js,/\[\.\.\.orders\]\.sort\(/);assert.match(read('account.html'),/id="ordersTitle" tabindex="-1"/);
});
test('備份資料時每件都改成 LINE 詢問；詳情圖片可放大；第一張圖先載',()=>{
 assert.match(js,/snapshotAt&&p\.status!=='coming_soon'\?'LINE 詢問':null/);assert.match(shop,/id="detailZoom"[^>]*hidden/);assert.match(js,/photo\.loading='eager';photo\.fetchPriority='high'/);assert.match(js,/afterFirstPhoto\(loadPreviewCovers\)/);assert.match(shop,/data-wait="photo"/);assert.doesNotMatch(shop,/<img src="assets\/regions/);
});
test('購買須知：回其他頁時維持客人的語言，內文仍是中英文',()=>{assert.equal(guideChoice('?lang=ja'),'ja');assert.equal(guideChoice('?lang=zh-TW'),'zh');assert.equal(guideChoice('?lang=xx'),'en');assert.equal(guideChoice('','ko',['en-US']),'ko');for(const l of LANGS)assert.ok(read('guide.html').includes(`<option value="${l}">`),l)});
test('只搬功能：外觀照正式站，沒有深藍色票、開場、共用選單和內嵌樣式',()=>{
 for(const f of ['shop-regions.css','site-theme.css','checkout.css','guide.css','site-refresh.css'])assert.doesNotMatch(read(f),/--navy-btn|--gold-btn/,f);
 for(const f of ['index.html','shop.html','guide.html','account.html','checkout.html','map.html','backgrounds.html'])assert.doesNotMatch(read(f),/class="opening"|data-from=|class="flow"|nav-cart/,f);
});
