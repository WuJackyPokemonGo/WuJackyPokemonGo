// Shop and checkout pages when Supabase cannot answer (402 quota, 15 s timeout, 500, network failure):
// the shop falls back to data/catalog-snapshot.json, says so with the backup's date and sends buyers to LINE (banner + LINE link);
// the checkout page says it could not load. Neither page may say the owner paused ordering (72c6a3e8, 41954139). Every Supabase request is failed locally; nothing
// reaches any Supabase project. Usage: node scripts/catalog-fallback-check.cjs [screenshotDir]; ROOT=<checkout dir> checks another version.
const http=require('http'),fs=require('fs'),path=require('path');const {chromium,devices}=require('playwright');const assert=require('assert/strict');
const root=path.resolve(process.env.ROOT||path.resolve(__dirname,'..')),shots=process.argv[2]||null;
const types={'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.webp':'image/webp','.jpg':'image/jpeg'};
const BACKUP=/目前無法取得最新商品資料，暫時顯示備份內容（\d{1,2}\/\d{1,2} \d{2}:\d{2}）。如需購買，請透過 LINE 聯絡。/;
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
 await Promise.all([['402','402 額度被擋',20000],['timeout','逾時（15 秒無回應）',40000],['500','伺服器錯誤 500',20000],['network','斷線',20000]].map(async([mode,label,wait])=>{
  await step(`商店頁 ${label}：改讀備份並寫明備份時間、請客人用 LINE 購買、不能自助下單、不說「暫停」`,async()=>{
   const p=await page(mode);await p.goto(origin+'/shop.html?lang=zh');
   await p.waitForFunction(()=>/暫時顯示備份內容/.test(document.getElementById('loadStatus')?.textContent||''),null,{timeout:wait});
   await p.evaluate(()=>window.scrollTo(0,0));
   const banner=await p.evaluate(()=>{const b=document.getElementById('backupBanner'),r=b.getBoundingClientRect(),l=b.querySelector('a');return {text:b.innerText,visible:!b.hidden&&r.height>0,bottom:r.bottom,line:l&&l.getAttribute('href')}});
   assert.equal(banner.visible,true,'banner visible');assert.ok(banner.bottom<=844,'banner on the first screen, bottom '+banner.bottom);
   assert.match(banner.text,BACKUP);assert.match(banner.line||'',/^https:\/\/(lin\.ee|line\.me)\//,'LINE button links to LINE: '+banner.line);
   const status=await p.innerText('#loadStatus');assert.match(status,BACKUP);assert.doesNotMatch(await p.innerText('body'),/暫停(自助)?下單/,'a load failure is not an owner pause');
   assert.equal(await p.$$eval('button, a',a=>a.filter(b=>b.offsetParent&&/立即購買/.test(b.textContent)).length),0,'no direct ordering from backup data');assert.equal(await p.isVisible('#loadStatus'),true);
   const cards=await p.$$eval('.product-card, [data-product-id], article',a=>a.length);assert.ok(cards>=20,'products shown: '+cards);
   assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,'no horizontal scroll');
   const line=await p.$$eval('a[href*="line.me"], a[href*="lin.ee"]',a=>a.length);assert.ok(line>=1,'LINE link present');
   if(mode==='402'||mode==='timeout'){await p.evaluate(()=>window.scrollTo(0,0));if(shots)await p.screenshot({path:path.join(shots,`F-shop-${mode}-390.png`)})}
   await p.context().close();
  });
 }));
 await step('英文：a backup copy is shown … To buy, please contact us on LINE.（橫幅與清單上方都有）',async()=>{const p=await page('402');await p.goto(origin+'/shop.html?lang=en');await p.waitForFunction(()=>/We can't load the latest product data right now, so a backup copy is shown \(.+\)\. To buy, please contact us on LINE\./.test(document.getElementById('loadStatus')?.textContent||'')&&/We can't load the latest product data right now, so a backup copy is shown \(.+\)\. To buy, please contact us on LINE\./.test(document.getElementById('backupBannerText')?.textContent||''),null,{timeout:20000});if(shots)await p.screenshot({path:path.join(shots,'F-shop-402-en-390.png')});await p.context().close()});
 await step('自助下單頁讀不到 Supabase：說載入失敗並導向 LINE、不說「暫停」，不能下單',async()=>{
  const p=await page('402');await p.evaluate(()=>{});await p.goto(origin+'/checkout.html?lang=zh');
  await p.waitForFunction(()=>/結帳資料暫時載入失敗/.test(document.getElementById('signInText')?.textContent||''),null,{timeout:20000});
  assert.match(await p.innerText('#signInNotice'),/官方 LINE/);assert.doesNotMatch(await p.innerText('main'),/暫停自助下單/,'a load failure is not an owner pause');
  assert.equal(await p.isVisible('#orderForm'),false,'order form hidden');assert.equal(await p.evaluate(()=>document.getElementById('submit').disabled),true,'cannot order');
  if(shots)await p.screenshot({path:path.join(shots,'F-checkout-402-390.png')});await p.context().close();
 });
 console.log('snapshot products:',snapshot.products.length,'generated_at',snapshot.generated_at,'checked_at',snapshot.checked_at);
 await browser.close();server.close();console.log(`\n${results.filter(r=>r==='PASS').length}/${results.length} passed`);process.exitCode=results.includes('FAIL')?1:0;
})();
