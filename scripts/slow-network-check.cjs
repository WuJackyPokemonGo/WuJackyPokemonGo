// 慢網路、載入失敗、無障礙（JHQ-1225-107）。用法：node scripts/stage-pages.mjs <目錄>，再 ROOT=<目錄> node scripts/slow-network-check.cjs
// 全部在本機跑，不連正式資料庫。
const http=require('http'),fs=require('fs'),path=require('path');const {chromium}=require('playwright');
const root=path.resolve(process.env.ROOT||path.join(__dirname,'..'));
const types={'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.webp':'image/webp','.jpg':'image/jpeg'};
let pass=0,fail=0;const ok=(c,n,x='')=>{c?pass++:fail++;console.log((c?'通過 ':'失敗 ')+n+(x!==''?'｜'+x:''))};
const rows=JSON.parse(fs.readFileSync(path.join(root,'data/catalog-snapshot.json'))).products;
(async()=>{
 const server=http.createServer((q,r)=>{const f=path.join(root,decodeURIComponent(q.url.split('?')[0]));if(!f.startsWith(root)||!fs.existsSync(f)||fs.statSync(f).isDirectory()){r.writeHead(404);return r.end()}r.writeHead(200,{'content-type':types[path.extname(f)]||'application/octet-stream'});r.end(fs.readFileSync(f))});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+server.address().port,browser=await chromium.launch();
 // db：'live' 正常、'hang' 不回應、'down' 失敗、函式＝自己決定
 async function open(url,{db='live',size=[390,844],before,init}={}){
  const c=await browser.newContext({viewport:{width:size[0],height:size[1]},locale:'zh-TW',serviceWorkers:'block'}),state={db,urls:[]};
  await c.route('**/*',async r=>{const u=r.request().url();state.urls.push(u.replace(origin,''));
   if(before&&before(u))return r.abort();if(u.startsWith(origin))return r.continue();if(!u.includes('supabase.co'))return r.abort();
   while(state.db==='hang')await new Promise(x=>setTimeout(x,100));
   if(state.db==='down')return r.fulfill({status:503,json:{}}).catch(()=>{});
   if(u.endsWith('storefront_catalog')){let o=0;try{o=JSON.parse(r.request().postData()).p_offset||0}catch{}return r.fulfill({json:rows.map(p=>({...p,name:p.name})).slice(o,o+100)}).catch(()=>{})}
   if(/checkout/.test(u)&&/"config"/.test(r.request().postData()||''))return r.fulfill({json:{data:{enabled:true,allow_guest_checkout:true,max_units:20,payment_methods:['bank'],terms_version:'t',terms_zh:'測試',terms_en:'Test'}}}).catch(()=>{});
   return r.fulfill({status:404,json:{}}).catch(()=>{})});
  const p=await c.newPage();if(init)await p.addInitScript(init);await p.goto(origin+'/'+url,{waitUntil:'domcontentloaded'});return {p,c,state}}
 const step=async(name,fn)=>{try{await fn()}catch(e){ok(false,name,String(e.message).split('\n')[0])}};
 for(const f of ['shop','backgrounds','map','index','account','checkout'])await step(f,async()=>{const {p,c}=await open(f+'.html?lang=zh',{before:u=>/\/assets\/(storefront|backgrounds|landing|account|checkout)\.bundle\.js/.test(u)});
  await p.waitForTimeout(700);const r=await p.evaluate(()=>{const b=document.getElementById('loadFailed'),v=b?.getBoundingClientRect(),l=document.querySelector('[data-contact-line],#lineLink');return {text:b?.innerText||'',seen:!!b&&v.width>200&&v.right<=innerWidth+1&&(document.getElementById('loadStatus')?.hidden??true),line:l?.href||''}});
  ok(r.seen&&/重新載入[\s\S]*LINE[\s\S]*@WuJacky/i.test(r.text),f+' 程式載不到：有說明、重新載入、LINE、Email',r.text.slice(0,18));ok(r.line==='https://lin.ee/ZN3AanG',f+' 程式載不到：頁面原本的 LINE 可以按');await c.close()});
 await step('資料庫不回應',async()=>{const id=rows.find(p=>p.status==='available'&&p.price>0)?.id??rows[0].id;const {p,c,state}=await open('shop.html?lang=zh',{db:'hang',init:`localStorage.getItem('wj_live_inquiry_cart_v1')||localStorage.setItem('wj_live_inquiry_cart_v1',JSON.stringify([{id:'gone-from-backup',qty:1}]))`});const at=Date.now();
  await p.waitForSelector('#products .card',{timeout:40000});const ms=Date.now()-at;ok(ms<5500,'資料庫不回應：目錄先顯示備份',(ms/1000).toFixed(1)+' 秒');
  const paused=()=>p.evaluate(()=>({banner:!document.getElementById('backupBanner').hidden,buy:[...document.querySelectorAll('#products .buy-now')].filter(b=>!b.disabled).length,cart:localStorage.getItem('wj_live_inquiry_cart_v1')}));
  const a=await paused();ok(a.banner&&a.buy===0,'備份時暫停下單、上方有說明','能按的立即購買 '+a.buy);ok(a.cart.includes('gone-from-backup'),'備份時不刪購物車');
  await p.locator('#products .product-media').first().click();const name=await p.textContent('#detailName');state.db='live';
  await p.waitForFunction(()=>document.getElementById('backupBanner').hidden,null,{timeout:30000});
  await p.waitForFunction(()=>[...document.querySelectorAll('#products .buy-now')].some(b=>!b.disabled),null,{timeout:8000}).catch(()=>{});const b=await paused();ok(b.buy>0,'最新資料到了：恢復下單','能按的立即購買 '+b.buy);ok(await p.evaluate(n=>document.getElementById('detailDialog').open&&document.getElementById('detailName').textContent===n,name),'換上最新資料時，開著的商品詳情不關、不換');await c.close()});
 await step('讀取失敗',async()=>{const {p,c}=await open('shop.html?lang=zh',{db:'down',before:u=>u.includes('catalog-snapshot')});await p.waitForFunction(()=>/無法載入/.test(document.getElementById('loadStatus').textContent),null,{timeout:30000});
  ok(await p.evaluate(()=>/商品讀取後才能篩選/.test(document.getElementById('filterStatus')?.textContent||'')),'讀取失敗：篩選欄有文字');await c.close()});
 await step('目錄下載量',async()=>{const {p,c,state}=await open('shop.html?lang=zh',{size:[1280,800]});await p.waitForSelector('#products .bg-preview',{timeout:30000}).catch(()=>{});await p.waitForTimeout(9000);
  ok(!state.urls.some(u=>u.startsWith('/data/backgrounds.json')),'目錄不下載整份圖鑑');const n=()=>state.urls.filter(u=>u.startsWith('/assets/regions/')&&!u.includes('thumb')).length;
  const top=await p.evaluate(()=>document.getElementById('shopRegions').getBoundingClientRect().top-innerHeight);const first=n();if(top>=0)ok(first===0,'九大地區沒進畫面不載桌布','載了 '+first+' 張');else console.log('（略過：輪播一開始就在畫面裡 '+Math.round(top)+'）');
  await p.evaluate(()=>document.getElementById('shopRegions').scrollIntoView());await p.waitForTimeout(1500);ok(n()>0,'捲到輪播才載桌布','載了 '+n()+' 張');
  await p.locator('#products .product-media').first().click();const x=n();await p.waitForTimeout(6500);ok(n()===x,'商品詳情開著時輪播停住');await c.close()});
 await step('按鈕名稱',async()=>{const {p,c}=await open('shop.html?lang=en');await p.waitForSelector('#products .card-marks',{timeout:30000});
  const bad=await p.evaluate(()=>[...document.querySelectorAll('#products .product-media')].filter(b=>!b.getAttribute('aria-label').startsWith(b.textContent.replace(/\s+/g,' ').trim())).length);ok(bad===0,'英文版商品圖按鈕：名稱包含看得到的字','不符 '+bad+' 個');await c.close()});
 for(const size of [[844,390],[667,375],[932,430]])await step('橫向',async()=>{const {p,c}=await open('shop.html?lang=zh',{size});await p.waitForSelector('#products .buy-now:not([disabled])',{timeout:30000});await p.evaluate(()=>document.querySelector('#products .buy-now:not([disabled])').closest('.card').querySelector('.product-media').click());await p.waitForTimeout(400);
  for(const y of [0,250]){await p.evaluate(v=>{document.getElementById('detailDialog').scrollTop=v},y);await p.waitForTimeout(300);const r=await p.evaluate(()=>{const a=document.querySelector('#detailDialog .actions'),b=a.getBoundingClientRect();return {h:Math.round(b.height),cut:[...a.querySelectorAll('button')].some(x=>x.offsetParent&&(x.scrollWidth>x.clientWidth+1||x.getBoundingClientRect().right>b.right+1||x.getBoundingClientRect().height<43))}});ok(r.h<=Math.round(size[1]*.2)&&!r.cut,'橫向 '+size.join('×')+' 購買列'+(y?'（捲動後）':''),r.h+' px')}await c.close()});
 await step('圖鑑詳情',async()=>{const {p,c}=await open('backgrounds.html?lang=zh',{before:u=>/\.(webp|png|jpg)/.test(u)});await p.waitForSelector('#backgrounds .cardbutton',{timeout:30000});await p.waitForTimeout(1500);
  await p.locator('#backgrounds .cardbutton').nth(2).focus();const id=await p.evaluate(()=>document.activeElement.closest('[data-bg]').dataset.bg);await p.keyboard.press('Enter');await p.waitForTimeout(800);
  const contrast=await p.evaluate(()=>{const box=document.querySelector('#detailImage .reference-cover');if(!box)return 0;const lum=c=>{const v=c.map(x=>{x/=255;return x<=.03928?x/12.92:((x+.055)/1.055)**2.4});return .2126*v[0]+.7152*v[1]+.0722*v[2]},rgb=s=>[...s.matchAll(/rgba?\((\d+), (\d+), (\d+)/g)].map(m=>[+m[1],+m[2],+m[3]]);const s=getComputedStyle(box),image=rgb(s.backgroundImage),bg=image.length?image:rgb(s.backgroundColor),fg=rgb(getComputedStyle(box.querySelector('.cover-series')).color)[0];return Math.min(...bg.map(b=>{const [a,d]=[lum(b),lum(fg)].sort((x,y)=>y-x);return (a+.05)/(d+.05)}))});
  ok(contrast>=4.5,'代用封面詳情的字看得清楚',contrast.toFixed(2)+':1');
  await p.evaluate(()=>document.getElementById('refreshStock').click());await p.waitForTimeout(1500);await p.click('#closeDetail');await p.waitForTimeout(200);
  ok(await p.evaluate(v=>document.activeElement?.closest?.('[data-bg]')?.dataset.bg===v,id),'狀態更新後關閉詳情，焦點回到原本的卡片',await p.evaluate(()=>document.activeElement.className||document.activeElement.tagName));
  await p.evaluate(v=>{if(!document.getElementById('backgroundDialog').open)document.querySelector(`#backgrounds [data-bg="${v}"] .cardbutton`).click()},id);await p.waitForTimeout(400);
  for(const lang of ['zh','en','es'])for(const width of [320,390]){await p.setViewportSize({width,height:844});await p.evaluate(v=>{const l=document.getElementById('language');l.value=v;l.dispatchEvent(new Event('change'))},lang);await p.waitForTimeout(300);
   const r=await p.evaluate(()=>{const d=document.getElementById('backgroundDialog'),all=[...d.querySelectorAll('.dialoghead h2,.dialog-actions button')];for(const n of all)n.style.removeProperty('font-size');const sizes=all.map(n=>parseFloat(getComputedStyle(n).fontSize));all.forEach((n,i)=>n.style.setProperty('font-size',sizes[i]*2+'px','important'));const b=document.getElementById('closeDetail').getBoundingClientRect(),v=d.getBoundingClientRect(),out={right:Math.round(b.right-v.left),inside:Math.round(v.width),ok:b.width>0&&b.right<=v.right&&b.left>=v.left&&d.scrollWidth<=d.clientWidth+1};return out});ok(r.ok,`圖鑑詳情字放大 200%：關閉鈕在框內 ${lang} ${width}`,r.right+' / '+r.inside)}await c.close()});
 await browser.close();server.close();console.log(`通過 ${pass}，失敗 ${fail}`);process.exitCode=fail?1:0;
})();
