// Shop and checkout pages when Supabase cannot answer (402 quota, 15 s timeout, 500, network failure):
// the shop falls back to data/catalog-snapshot.json and says the latest data can't be loaded (banner + LINE link),
// the checkout page says checkout data failed to load. Neither says "paused" (that is only for the owner's switch, 12/14). Every Supabase request is failed locally; nothing
// reaches any Supabase project. Usage: node scripts/catalog-fallback-check.cjs [screenshotDir]
const http=require('http'),fs=require('fs'),path=require('path');const {chromium,devices}=require('playwright');const assert=require('assert/strict');
const root=path.resolve(__dirname,'..'),shots=process.argv[2]||null;
const types={'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.webp':'image/webp','.jpg':'image/jpeg'};
const results=[];const step=async(name,fn)=>{try{await fn();results.push('PASS');console.log('PASS',name)}catch(e){results.push('FAIL');console.log('FAIL',name,'-',e.message.split('\n')[0])}};
(async()=>{
 const server=http.createServer((req,res)=>{const f=path.join(root,decodeURIComponent(req.url.split('?')[0]));if(!f.startsWith(root)||!fs.existsSync(f)||fs.statSync(f).isDirectory()){res.writeHead(404);return res.end()}res.writeHead(200,{'content-type':types[path.extname(f)]||'application/octet-stream'});fs.createReadStream(f).pipe(res)});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin=`http://127.0.0.1:${server.address().port}`;
 const snapshot=JSON.parse(fs.readFileSync(path.join(root,'data/catalog-snapshot.json'),'utf8'));
 const browser=await chromium.launch();
 const page=async mode=>{const ctx=await browser.newContext({...devices['iPhone 13'],locale:'zh-TW',timezoneId:'Asia/Taipei'});
  // Every Supabase request fails the chosen way; the site files (including the snapshot) are served normally.
  await ctx.route(/supabase\.co/,r=>mode==='402'?r.fulfill({status:402,contentType:'application/json',body:'{"message":"exceed_cached_egress_quota"}'}):mode==='timeout'?undefined:mode==='500'?r.fulfill({status:500,body:'{}'}):r.abort('failed'));
  const p=await ctx.newPage();return p};
 for(const [mode,label,wait] of [['402','402 額度被擋',20000],['timeout','逾時（15 秒無回應）',40000],['500','伺服器錯誤 500',20000],['network','斷線',20000]]){
  // 12/14（72c6a3e）起備份模式不說「暫停」（以免買家以為店主停止營業），改成「無法取得最新商品資料…請透過 LINE 聯絡」。
  await step(`商店頁 ${label}：改讀備份、顯示「目前無法取得最新商品資料…請透過 LINE 聯絡」、商品與 LINE 詢價可用`,async()=>{
   const p=await page(mode);await p.goto(origin+'/shop.html?lang=zh');
   await p.waitForFunction(()=>/目前無法取得最新商品資料，暫時顯示備份內容.*請透過 LINE 聯絡/.test(document.getElementById('loadStatus')?.textContent||''),null,{timeout:wait});
   await p.evaluate(()=>window.scrollTo(0,0));
   const banner=await p.evaluate(()=>{const b=document.getElementById('backupBanner'),r=b.getBoundingClientRect(),l=b.querySelector('a');return {text:b.innerText,visible:!b.hidden&&r.height>0,bottom:r.bottom,line:l&&l.getAttribute('href')}});
   assert.equal(banner.visible,true,'banner visible');assert.ok(banner.bottom<=844,'banner on the first screen, bottom '+banner.bottom);
   assert.match(banner.text,/目前無法取得最新商品資料，暫時顯示備份內容.*請透過 LINE 聯絡/);assert.doesNotMatch(banner.text,/暫停/,'備份模式不說暫停');assert.match(banner.line||'',/^https:\/\/(lin\.ee|line\.me)\//,'LINE button links to LINE: '+banner.line);
   const status=await p.innerText('#loadStatus');assert.match(status,/暫時顯示備份內容（\d+\/\d+.*）/,'備份日期');assert.equal(await p.isVisible('#loadStatus'),true);
   const cards=await p.$$eval('.product-card, [data-product-id], article',a=>a.length);assert.ok(cards>=20,'products shown: '+cards);
   assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,'no horizontal scroll');
   const line=await p.$$eval('a[href*="line.me"], a[href*="lin.ee"]',a=>a.length);assert.ok(line>=1,'LINE link present');
   if(mode==='402'||mode==='timeout'){await p.evaluate(()=>window.scrollTo(0,0));if(shots)await p.screenshot({path:path.join(shots,`F-shop-${mode}-390.png`)})}
   await p.context().close();
  });
 }
 await step("英文：We can't load the latest product data…please contact us on LINE.（橫幅與清單上方都有）",async()=>{const p=await page('402');await p.goto(origin+'/shop.html?lang=en');await p.waitForFunction(()=>/can't load the latest product data.*contact us on LINE/.test(document.getElementById('loadStatus')?.textContent||'')&&/can't load the latest product data.*contact us on LINE/.test(document.getElementById('backupBannerText')?.textContent||''),null,{timeout:20000});if(shots)await p.screenshot({path:path.join(shots,'F-shop-402-en-390.png')});await p.context().close()});
 await step('自助下單頁讀不到 Supabase：說明暫時載入失敗（不說暫停）並導向 LINE，不能下單',async()=>{
  const p=await page('402');await p.evaluate(()=>{});await p.goto(origin+'/checkout.html?lang=zh');
  await p.waitForFunction(()=>/結帳資料暫時載入失敗.*官方 LINE 洽購/.test(document.getElementById('message')?.textContent||''),null,{timeout:20000});
  assert.doesNotMatch(await p.innerText('#message'),/暫停/,'讀不到資料不是店主暫停');
  assert.equal(await p.evaluate(()=>getComputedStyle(document.querySelector('.layout')).display),'none','order form hidden');
  if(shots)await p.screenshot({path:path.join(shots,'F-checkout-402-390.png')});await p.context().close();
 });
 console.log('snapshot products:',snapshot.products.length,'generated_at',snapshot.generated_at,'checked_at',snapshot.checked_at);
 await browser.close();server.close();console.log(`\n${results.filter(r=>r==='PASS').length}/${results.length} passed`);process.exitCode=results.includes('FAIL')?1:0;
})();
