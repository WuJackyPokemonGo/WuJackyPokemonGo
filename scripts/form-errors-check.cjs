// 註冊、登入、下單表單的欄位錯誤提示，在手機寬度 320／360／390 實際檢查：紅字出現在欄位下方、框變紅、
// 捲到並聚焦第一個錯誤欄位、文字完整顯示（不被截斷、不出現橫向捲動）。不連 Supabase（全部擋掉），
// 下單頁用假資料預覽頁 checkout-review.html。Usage: node scripts/form-errors-check.cjs [screenshotDir]
// 要驗其他版本：ROOT=<目錄>。LINE ID 從 67d60d99 起選填、LINE 名稱必填且排在前面（00e45182），第一個要補的欄位是 LINE 名稱。
const http=require('http'),fs=require('fs'),path=require('path');const {chromium}=require('playwright');const assert=require('assert/strict');
const root=path.resolve(process.env.ROOT||path.resolve(__dirname,'..')),shots=process.argv[2]||null;const results=[];
const step=async(n,f)=>{try{await f();results.push(1);console.log('PASS',n)}catch(e){results.push(0);console.log('FAIL',n,'-',e.message.split('\n')[0])}};
const types={'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.webp':'image/webp'};
// 每個錯誤訊息：看得到、整段在畫面寬度內、沒有被截斷；頁面沒有橫向捲動
async function fullyShown(p){return p.evaluate(()=>{const W=document.documentElement.clientWidth;const bad=[];
 for(const m of document.querySelectorAll('.field-error-text')){const r=m.getBoundingClientRect();if(!m.offsetParent||r.left<0||r.right>W+0.5||m.scrollWidth>m.clientWidth+1)bad.push(m.textContent)}
 return {bad,scroll:document.documentElement.scrollWidth<=W+1,count:document.querySelectorAll('.field-error-text').length}})}
(async()=>{
 const server=http.createServer((q,r)=>{const f=path.join(root,decodeURIComponent(q.url.split('?')[0]));if(!f.startsWith(root)||!fs.existsSync(f)||fs.statSync(f).isDirectory()){r.writeHead(404);return r.end()}r.writeHead(200,{'content-type':types[path.extname(f)]||'application/octet-stream'});fs.createReadStream(f).pipe(r)});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin=`http://127.0.0.1:${server.address().port}`;
 const b=await chromium.launch();
 for(const width of [320,360,390]){const ctx=await b.newContext({viewport:{width,height:740},isMobile:true,hasTouch:true,locale:'zh-TW'});
  await ctx.addInitScript(()=>{try{localStorage.setItem('wj_store_locale','zh')}catch{}});
  await ctx.route('**/*',r=>r.request().url().startsWith(origin)?r.continue():r.abort());const p=await ctx.newPage();
  await step(`${width}px 註冊：Email、密碼太短、確認不符、必填沒填都在欄位下方紅字＋紅框，捲到並聚焦第一個`,async()=>{
   await p.goto(origin+'/account.html');await p.click('#tabSignUp');const f='#signUpForm';
   await p.fill(f+' [name=email]','not-an-email');await p.fill(f+' [name=password]','1234567');await p.fill(f+' [name=password_confirm]','different');
   await p.evaluate(()=>window.scrollTo(0,document.body.scrollHeight));await p.click('#signUpButton');await p.waitForTimeout(600);
   const text=await p.innerText(f);for(const m of ['Email 格式不正確','密碼至少 8 個字元','兩次輸入的密碼不一樣','這一欄必填'])assert.ok(text.includes(m),m);
   const red=await p.$$eval(f+' .field-invalid',x=>x.map(i=>i.name));assert.deepEqual(red,['email','password','password_confirm','line_name'],'必填欄位標紅，選填的 LINE ID、FB 名稱不標');
   assert.equal(await p.evaluate(()=>document.activeElement?.name),'email');
   assert.ok(await p.evaluate(()=>{const r=document.querySelector('#signUpForm [name=email]').getBoundingClientRect();return r.top>=0&&r.bottom<=innerHeight}),'first error on screen');
   const s=await fullyShown(p);assert.deepEqual(s.bad,[]);assert.ok(s.scroll,'no sideways scroll');
   if(shots)await p.screenshot({path:path.join(shots,`signup-${width}.png`)});
   await p.fill(f+' [name=password]','12345678');assert.equal(await p.$eval(f+' [name=password]',i=>i.classList.contains('field-invalid')),false,'fixing a field clears its error')});
  await step(`${width}px 登入：沒填 Email 和密碼，紅字顯示、聚焦 Email`,async()=>{
   await p.goto(origin+'/account.html');await p.click('#tabSignIn').catch(()=>{});await p.click('#signInButton');await p.waitForTimeout(400);
   const text=await p.innerText('#signInForm');assert.ok((text.match(/這一欄必填/g)||[]).length>=2);assert.equal(await p.evaluate(()=>document.activeElement?.name),'email');
   const s=await fullyShown(p);assert.deepEqual(s.bad,[]);assert.ok(s.scroll)});
  await step(`${width}px 下單：LINE 名稱沒填、Email 錯、條款沒勾，紅字＋紅框，捲到第一個並聚焦，不送出`,async()=>{
   await p.goto(origin+'/checkout-review.html');await p.waitForTimeout(1500);
   const f='#orderForm';await p.fill(f+' [name=line_id]','');await p.fill(f+' [name=line_name]','');await p.fill(f+' [name=email]','bad@');
   await p.check('input[name=payment_method][value=bank]');
   await p.evaluate(()=>window.scrollTo(0,document.body.scrollHeight));
   await p.waitForFunction(()=>!document.querySelector('#submit').disabled,null,{timeout:10000});await p.click('#submit');await p.waitForTimeout(600);
   const text=await p.innerText(f);for(const m of ['這一欄必填','Email 格式不正確','請先閱讀並勾選同意條款'])assert.ok(text.includes(m),m);
   assert.equal(await p.evaluate(()=>document.activeElement?.name),'line_name');
   assert.deepEqual(await p.$$eval(f+' .field-invalid',x=>x.map(i=>i.name)),['line_name','email','accepted_terms'],'只標有問題的欄位，選填的 LINE ID 不標');
   assert.ok(await p.evaluate(()=>{const r=document.querySelector('#orderForm [name=line_name]').getBoundingClientRect();return r.top>=0&&r.bottom<=innerHeight}),'first error on screen');
   assert.equal(await p.isVisible('#result'),false,'not sent');
   const s=await fullyShown(p);assert.deepEqual(s.bad,[]);assert.ok(s.scroll,'no sideways scroll');
   if(shots)await p.screenshot({path:path.join(shots,`order-${width}.png`)})});
  await ctx.close()}
 await b.close();server.close();const ok=results.filter(Boolean).length;console.log(`\n${ok}/${results.length} passed`);process.exit(ok===results.length?0:1)})();
