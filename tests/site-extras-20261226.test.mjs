import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {noPhotoTone,noPhotoTitle} from '../no-photo-art.mjs';
import {coverTheme} from '../cover-theme.mjs';
import {imageURL} from '../storefront-service.mjs';
import {preloadFirstPhoto} from '../scripts/stage-pages.mjs';
const read=f=>readFileSync(new URL('../'+f,import.meta.url),'utf8');
const products=JSON.parse(read('tests/fixtures/catalog-snapshot.json')).products;

test('沒照片的色卡：單一寶可夢依圖鑑編號上色；套組、特殊地區型態、表上沒有的用中性色',()=>{
 assert.equal(noPhotoTone({name:'妙蛙種子-紫黑',dex_numbers:[1]}),'grass');
 assert.equal(noPhotoTone({name:'皮卡丘-東京人孔蓋',dex_numbers:[25]}),'electric');
 for(const p of [{name:'三隻套組',dex_numbers:[643,644,646]},{name:'洗翠卡蒂狗',dex_numbers:[58]},{name:'x',name_en:'Hisuian Growlithe',dex_numbers:[58]},{name:'x',dex_numbers:[9999]},{name:'x'},null])assert.equal(noPhotoTone(p),'neutral');
 const css=read('shop-regions.css');for(const p of products.filter(p=>!p.images.length))assert.ok(css.includes('.tone-'+noPhotoTone(p)+'{'),p.sku);
 assert.deepEqual(noPhotoTitle('皮卡丘-東京人孔蓋'),['皮卡丘','東京人孔蓋']);assert.deepEqual(noPhotoTitle('Pikachu - Tokyo Pokelids'),['Pikachu','Tokyo Pokelids']);assert.deepEqual(noPhotoTitle('Ho-Oh'),['Ho-Oh','']);
});
test('圖鑑代用封面：依活動、再依地區換色；每一筆都有對應的配色',()=>{
 assert.deepEqual(coverTheme({series:'MLB',region_en:'Japan'}),{tone:'red',icon:'ball'});
 assert.deepEqual(coverTheme({series:'Other',region_en:'Taiwan',type:'location'}),{tone:'teal',icon:'pin'});
 assert.deepEqual(coverTheme({}),{tone:'navy',icon:'pin'});
 const css=read('site-theme.css');for(const r of JSON.parse(read('data/backgrounds.json')).records){const {tone}=coverTheme(r);assert.ok(tone==='navy'||css.includes(`.reference-cover[data-tone=${tone}]`),r.background_id)}
});
test('背景圖檢視窗維持深色底，不被圖鑑的白底對話框蓋掉',()=>assert.match(read('site-theme.css'),/body\.atlas-page dialog:not\(\.bg-viewer\)\{background:#fff/));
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
test('會員頁：訂單在個人資料前面，最新的在最上面；光條只在沒有減少動態時出現',()=>{
 const html=read('account.html');assert.ok(html.indexOf('id="ordersCard"')<html.indexOf('id="signedIn"'));
 assert.match(read('account.mjs'),/\[\.\.\.orders\]\.sort\(\(a,b\)=>\(Date\.parse\(b\.created_at\)\|\|0\)-\(Date\.parse\(a\.created_at\)\|\|0\)\)/);
 const css=read('checkout.css'),at=css.indexOf('animation:track-light');assert.ok(css.lastIndexOf('prefers-reduced-motion:no-preference',at)>css.lastIndexOf('\n}',at));
});
test('價格欄：停約 0.6 秒或離開欄位才套用，打到一半不會清空商品',()=>{
 const js=read('storefront.mjs');assert.match(js,/priceTyping=setTimeout\(applyPrices,600\)/);assert.match(js,/field\.onchange=applyPrices/);
});
test('倒數條同一行寫金額和期限，排在進度和付款資料前面',()=>{
 const js=read('checkout.mjs');assert.match(js,/內付款/);assert.match(js,/Pay within/);
 for(const f of ['checkout.html','checkout-review.html']){const h=read(f);assert.ok(h.indexOf('id="holdTimer"')<h.indexOf('id="orderSteps"'),f)}
});

test('登入後先換載入畫面再讀資料；讀不到時只有一句並可重試；換帳號或登出時舊結果作廢',()=>{
 const js=read('account.mjs');
 assert.match(js,/async function refresh\(\)\{const mine=\+\+turn,[\s\S]*?loaded=false;[\s\S]*?\n render\(\);let found=null/);
 assert.equal(js.match(/then\(\(\)=>\{if\(done\)enter\(\)\}\)/g)?.length,3,'登入、註冊、改密碼');
 assert.match(js,/async function retry\(\)\{if\(!loaded\)return;/);
 assert.match(js,/if\(failed\)\{if\(members\.session\)unread=/);
 const html=read('account.html');assert.equal(html.match(/id="signOut"/g).length,1);assert.ok(html.indexOf('id="signOut"')<html.indexOf('id="ordersCard"'));
});

test('付款資訊：待付款時編號只留一行、付款方式不重複，其他狀態照舊列出付款方式',()=>{
 const js=read('checkout.mjs');
 assert.match(js,/if\(!paying\)lines\.push\(tr\('付款方式：','Payment: '\)/);
 assert.match(js,/\$\('orderDoneCode'\)\.textContent=current\?\.code&&mode!=='pay'\?/);
});

test('清單開商品：只攔一般點擊，在同一頁開啟，關閉後焦點回到那一件',()=>{
 const js=read('all-products.mjs');
 assert.match(js,/e\.button\|\|e\.ctrlKey\|\|e\.metaKey\|\|e\.shiftKey\|\|e\.altKey\)return/);
 assert.match(js,/if\(!open\(idOf\(href\)\)\)return;e\.preventDefault\(\)/);
 assert.match(js,/a\.focus\(\{preventScroll:true\}\)/);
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
