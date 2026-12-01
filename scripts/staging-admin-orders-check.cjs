// TEST PROJECT ONLY (wujacky-staging). Drives the real admin page (admin.html, served from 127.0.0.1 so
// site-config.mjs points it at the test project) through one self-checkout bank order: open the detail,
// awaiting payment, record the receipt, "ready", complete delivery. Needs a test admin account in
// admin_profiles and a fresh NT$120 bank order (fake product TEST-120) on the test project. The password comes from a local file
// (ADMIN=...) and is never printed.
// Usage: node scripts/staging-admin-orders-check.cjs <repo dir> <password file> <screenshot dir> <WJ code> <admin email>
// Real admin page against the TEST project (wujacky-staging). Served from 127.0.0.1, so site-config.mjs
// points it at the test project. Password is read from a local file and never printed.
const http=require('http'),fs=require('fs'),path=require('path');const {chromium,devices}=require('playwright');
const root=process.argv[2],pw=fs.readFileSync(process.argv[3],'utf8').trim().split('=')[1],shots=process.argv[4];
const types={'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.webp':'image/webp','.jpg':'image/jpeg'};
const results=[];const step=async(name,fn)=>{try{await fn();results.push(['PASS',name]);console.log('PASS',name)}catch(e){results.push(['FAIL',name]);console.log('FAIL',name,'-',e.message.split('\n').slice(0,3).join(' | '))}};
(async()=>{
 const server=http.createServer((req,res)=>{const f=path.join(root,decodeURIComponent(req.url.split('?')[0]));if(!f.startsWith(root)||!fs.existsSync(f)||fs.statSync(f).isDirectory()){res.writeHead(404);return res.end()}res.writeHead(200,{'content-type':types[path.extname(f)]||'application/octet-stream'});fs.createReadStream(f).pipe(res)});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin=`http://127.0.0.1:${server.address().port}`;
 const browser=await chromium.launch();const ctx=await browser.newContext({...devices['iPhone 13'],locale:'zh-TW',timezoneId:'Asia/Taipei'});
 const hosts=new Set();ctx.on('request',r=>{try{hosts.add(new URL(r.url()).host)}catch{}});
 const page=await ctx.newPage();page.on('dialog',d=>d.accept());const errors=[];page.on('pageerror',e=>errors.push(e.message));
 const waitFor=async(fn,arg,opts)=>{try{return await page.waitForFunction(fn,arg,opts)}catch(e){await dump(String(fn).slice(0,90));throw e}};
 const dump=async label=>console.log('  STUCK at',label,'| message:',await page.innerText('#message').catch(()=>''),'| dialogs open:',await page.evaluate(()=>[...document.querySelectorAll('dialog[open]')].map(d=>d.id||d.className).join(',')),'| actions:',(await page.$$eval('#orderDetailActions button',b=>b.map(x=>x.textContent))).join(','),'| status:',(await page.innerText('#orderDetailDialog').catch(()=>'')).match(/狀態：\S+/)?.[0]);
 const settle=async msg=>{await waitFor(m=>document.getElementById('message').textContent.includes(m),msg,{timeout:60000});await waitFor(()=>!!document.querySelector('#orderDetailDialog .checkout-detail'),null,{timeout:60000});await page.waitForTimeout(800)};
 const shot=n=>page.screenshot({path:path.join(shots,n+'.png')});
 const detail=()=>page.innerText('#orderDetailDialog');
 const openFromPanel=async code=>{
  if(await page.locator('#orderDetailDialog[open]').count())await page.click('#orderDetailDialog [data-close-dialog=orderDetailDialog]');
  await page.fill('.checkout-panel input[type=search]',code);await page.press('.checkout-panel input[type=search]','Enter');
  await waitFor(c=>[...document.querySelectorAll('.checkout-panel .checkout-row strong')].some(s=>s.textContent===c),code,{timeout:60000});
  await page.click('.checkout-panel .checkout-row button');await page.waitForSelector('#orderDetailDialog[open] .checkout-detail',{timeout:60000});
 };
 const operation=async(status,reason)=>{await page.click('#orderDetailActions button:has-text("變更處理狀態")');await page.waitForSelector('#operationDialog[open]');await page.selectOption('#nextOrderStatus',status);await page.fill('#operationForm [name=reason]',reason);await page.click('#confirmOperation');await waitFor(()=>!document.querySelector('#operationDialog').open,null,{timeout:60000});await settle('訂單處理狀態已記錄')};
 await page.goto(origin+'/admin.html');
 await step('Log in as the test admin on the real test project',async()=>{await page.fill('#email',process.argv[6]);await page.fill('#password',pw);await page.click('#loginForm button[type=submit], #loginButton');await page.waitForSelector('#workspace:not([hidden])',{timeout:60000})});
 
 await step('Fresh bank order ' + process.argv[5] + ': awaiting payment -> record NT$120 -> ready -> complete, in one go',async()=>{
  await page.click('#tabOrders');await page.click('text=讀取自助訂單');await page.click('.checkout-panel .actions button:has-text("全部自助訂單")');await page.waitForTimeout(1500);
  await openFromPanel(process.argv[5]);if(/狀態：待確認/.test(await detail()))await operation('awaiting_payment','核對截圖與入帳中');
  await waitFor(()=>[...document.querySelectorAll('#orderDetailActions button')].some(b=>b.textContent==='記錄一筆收款'),null,{timeout:60000});
  await page.click('#orderDetailActions button:has-text("記錄一筆收款")');await page.waitForSelector('#financeActionDialog[open]');
  const now=new Date(Date.now()+8*3600e3).toISOString().slice(0,16);
  await page.fill('#financeActionForm [name=amount_twd]','120');await page.fill('#financeActionForm [name=occurred_at]',now);await page.fill('#financeActionForm [name=reference_private]','假資料：帳號末五碼 67890');await page.fill('#financeActionForm [name=reason]','已核對截圖與入帳');await page.check('#financeActionForm [name=confirm_fact]');
  await page.click('#financeActionForm button[type=submit]');await waitFor(()=>!document.querySelector('#financeActionDialog').open,null,{timeout:60000});await settle('這一筆收款已記錄');
  await waitFor(()=>/累計實收 NT\$ 120/.test(document.querySelector('#orderDetailDialog').innerText),null,{timeout:60000});
  await shot('S2-bank-paid-390');
  await waitFor(()=>{const b=[...document.querySelectorAll('#orderDetailDialog button')].find(b=>/已核對收款與成本/.test(b.textContent));return b&&!b.disabled},null,{timeout:60000});
  await page.click('#orderDetailDialog button:has-text("已核對收款與成本，標記待人工交付")');await settle('已標記待人工交付');
  await waitFor(()=>/狀態：已到貨待驗/.test(document.querySelector('#orderDetailDialog').innerText)&&[...document.querySelectorAll('#orderDetailActions button')].some(b=>b.textContent==='完成交付並扣庫存'),null,{timeout:60000});
  await page.click('#orderDetailActions button:has-text("完成交付並扣庫存")');await page.waitForSelector('#operationDialog[open]');await page.click('#confirmOperation');await waitFor(()=>!document.querySelector('#operationDialog').open,null,{timeout:60000});await settle('訂單已完成');
  await waitFor(()=>/狀態：已完成/.test(document.querySelector('#orderDetailDialog').innerText),null,{timeout:60000});
  await shot('S3-bank-completed-390');
 });
 await step('No page has a horizontal scroll at 390 px',async()=>{if(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth))throw Error('horizontal scroll')});
 console.log('hosts contacted:',[...hosts].filter(h=>!h.startsWith('127.0.0.1')).join(', '));
 if(errors.length)console.log('page errors:',errors.slice(0,5).join(' | '));
 await browser.close();server.close();console.log(`\n${results.filter(r=>r[0]==='PASS').length}/${results.length} passed`);
})().catch(e=>{console.error(e);process.exit(1)});
