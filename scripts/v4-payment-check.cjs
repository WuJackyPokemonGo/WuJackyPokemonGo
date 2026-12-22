/* Run from repo root with Playwright. All traffic is intercepted, including third parties. */
const {chromium}=require('playwright'),fs=require('node:fs'),assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox']});
 try{
 for(const lang of ['zh','en'])for(const method of ['bank','linepay']){
 const page=await browser.newPage({viewport:{width:390,height:844},serviceWorkers:'block'});
 page.setDefaultTimeout(3000);
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 const id='11111111-1111-4111-8111-111111111111';
 let reported=false,fail=false,count=0;
 await page.route('**/*',async route=>{
  const u=new URL(route.request().url()),path=u.pathname.slice(1);
  if(u.host==='local.test'&&['checkout.html','checkout.css','assets/checkout.bundle.js'].includes(path))return route.fulfill({path});
  if(route.request().method()!=='POST')return route.fulfill({json:[]});
  const {action}=route.request().postDataJSON();
  if(action==='config')return route.fulfill({json:{data:{enabled:true,allow_guest_checkout:true,payment_methods:['bank','linepay'],terms_en:'Test',terms_zh:'測試'}}});
  if(action!=='lookup')return route.fulfill({json:[]});
  count++;
  const now=Date.now(),data={id,code:'TEST',payment_method:method,payment_reported:reported,received:0,total:100,status:'pending_review',payment:{bank_account:'000000',bank_name:'Demo',linepay_id:'demo'},hold_until:new Date(now+3000000),report_until:new Date(now+6600000),items:[]};
  await new Promise(r=>setTimeout(r,120));
  if(fail)return route.abort();
  return route.fulfill({json:{data}});
 });
 await page.goto('https://local.test/checkout.html?lang='+lang);
 await page.selectOption('#language',lang);
 await page.fill('#lookupCode',id+'.'+'a'.repeat(64));await page.click('#lookup');
 await page.waitForSelector('#holdTimer');
 const resume=()=>page.evaluate(()=>{document.dispatchEvent(new Event('visibilitychange'));window.dispatchEvent(new Event('focus'));return document.querySelector('#result').hidden});
 fail=true;assert(await resume());await page.waitForSelector('#orderCheck button');assert.equal(count,2);
 assert.equal(await page.isVisible('#paymentForm'),false);
 fail=false;await page.click('#orderCheck button');await page.waitForSelector('#holdTimer');
 reported=true;assert(await resume());await page.waitForSelector('#payInfo .pay-reported');
 assert.equal(count,4);
 for(const s of ['#paymentForm','#holdTimer','#payInfo button','#orderCheck'])assert.equal(await page.isVisible(s),false,s);
 assert.deepEqual(errors,[]);console.log('PASS',lang,method);await page.close()
 }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
