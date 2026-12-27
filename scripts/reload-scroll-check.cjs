// 商品頁重新整理後要停在原來的位置：目錄回應慢一點時，商品比較晚插入，瀏覽器不能把畫面推到頁尾。
// Usage: node scripts/reload-scroll-check.cjs；ROOT=<stage-pages 打包後的目錄>（全部商品清單只在打包時加進去，要用打包後的檔案才測得到），DELAY=<毫秒> 調整目錄回應時間（預設 300）。
const http=require('http'),fs=require('fs'),path=require('path'),assert=require('assert/strict');const {chromium}=require('playwright');
const root=path.resolve(process.env.ROOT||path.resolve(__dirname,'..')),delay=Number(process.env.DELAY||300),results=[],wait=ms=>new Promise(r=>setTimeout(r,ms));
const step=async(n,f)=>{try{const x=await f();results.push(1);console.log('PASS',n,x||'')}catch(e){results.push(0);console.log('FAIL',n,'-',e.message.split('\n')[0])}};
const types={'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.webp':'image/webp','.jpg':'image/jpeg'};
(async()=>{
 const server=http.createServer((q,r)=>{const f=path.join(root,decodeURIComponent(q.url.split('?')[0]));if(!f.startsWith(root)||!fs.existsSync(f)||fs.statSync(f).isDirectory()){r.writeHead(404);return r.end()}r.writeHead(200,{'content-type':types[path.extname(f)]||'application/octet-stream'});fs.createReadStream(f).pipe(r)});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin=`http://127.0.0.1:${server.address().port}`,b=await chromium.launch();
 const rows=JSON.parse(fs.readFileSync(path.join(root,'data/catalog-snapshot.json'),'utf8')).products;
 const open=async(width,q='')=>{const ctx=await b.newContext({viewport:{width,height:width<700?844:768},locale:'zh-TW'});ctx.setDefaultTimeout(15000);
  await ctx.route(u=>!u.href.startsWith(origin),async r=>{const u=r.request().url();if(/\/rpc\/storefront_catalog/.test(u)){let a={};try{a=JSON.parse(r.request().postData()||'{}')}catch{}await wait(delay);const from=a.p_offset||0;return r.fulfill({json:rows.slice(from,from+(a.p_limit||100))}).catch(()=>{})}
   if(u.includes('/functions/v1/self-checkout')){await wait(delay);return r.fulfill({json:{data:{enabled:true,allow_guest_checkout:false,max_units:20,payment_methods:['bank'],terms_zh:'1. 測試',terms_en:'1. Test'}}}).catch(()=>{})}return r.abort().catch(()=>{})});
  const p=await ctx.newPage();p.ready=async()=>{await p.waitForFunction(()=>document.querySelectorAll('#products .card').length>3);await p.waitForTimeout(1200)};p.y=()=>p.evaluate(()=>Math.round(scrollY));
  await p.goto(origin+'/shop.html?lang=zh'+q);await p.ready();p.done=()=>ctx.close();return p};
 const go=async(p,y)=>{await p.evaluate(y=>scrollTo({top:y,behavior:'instant'}),y);await p.waitForTimeout(700);return p.y()};
 const near=(a,b,h=422)=>assert.ok(Math.abs(a-b)<=h,`捲到 ${b}，重新整理後停在 ${a}`);
 // 捲得比「商品還沒出來時的頁面」更深時，瀏覽器只能停在當時的最底；這裡只要求不會被推到更下面。
 const notPushed=(a,b)=>assert.ok(a<=b+60,`捲到 ${b}，重新整理後停在 ${a}`);
 for(const w of [390,1366]){
  for(const y of [1500,2600])await step(`${w} 捲到 ${y} 再重新整理`,async()=>{const p=await open(w),at=await go(p,y);await p.reload();await p.ready();const now=await p.y();await p.done();(y>2000?notPushed:near)(now,at);return `${at} → ${now}`});
  await step(`${w} 載入更多商品後重新整理`,async()=>{const p=await open(w);await p.getByRole('button',{name:/載入更多商品/}).click();await p.waitForTimeout(1200);const at=await go(p,1500);await p.reload();await p.ready();const now=await p.y();await p.done();near(now,at);return `${at} → ${now}`});
  await step(`${w} 開關商品詳情：位置不動`,async()=>{const p=await open(w);await go(p,w<700?1500:700);const media=p.locator('#products .card .product-media');const i=await media.evaluateAll(l=>l.findIndex(e=>{const r=e.getBoundingClientRect();return r.top>90&&r.bottom<innerHeight-90}));if(i<0){await p.done();return '（這個位置沒有整張卡片）'}const at=await p.y();await media.nth(i).click();await p.waitForSelector('#detailDialog[open]');await p.waitForTimeout(300);await p.keyboard.press('Escape');await p.waitForTimeout(500);const now=await p.y();await p.done();near(now,at,60);return `${at} → ${now}`});
  await step(`${w} 搜尋後重新整理`,async()=>{const p=await open(w);await p.locator('#search').first().fill('皮卡丘');await p.waitForTimeout(1200);const at=await go(p,1200);await p.reload();await p.ready();const now=await p.y();await p.done();near(now,at);return `${at} → ${now}`});
 }
 console.log(`\n${results.filter(Boolean).length}/${results.length} passed`);await b.close();server.close();process.exitCode=results.every(Boolean)?0:1;
})();
