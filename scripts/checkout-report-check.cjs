/* 付款回報結果不明的重現與驗收。在 repo 根目錄執行：node scripts/checkout-report-check.cjs
   需要 Playwright。所有網路都攔截，訂單、帳號和回報都是假的。
   要驗舊版：ROOT=<舊版目錄> node scripts/checkout-report-check.cjs（舊版會列出 FAIL）。SHOTS=<目錄> 可存截圖。 */
const {chromium}=require('playwright'),path=require('node:path');
const ROOT=path.resolve(process.env.ROOT||'.'),SHOTS=process.env.SHOTS,id='11111111-1111-4111-8111-111111111111';
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==','base64');
// 每一種都先讓回應停住，確認「等待中」已收起付款資訊，再放行看最後結果。
// 假伺服器怎麼回應「付款回報」：ok＝成功；lost＝已存檔但回應遺失；dropped＝沒收到；refused＝明確拒絕
const CASES=[['ok','reported'],['lost','reported'],['dropped','form'],['refused','form'],['lost-offline','covered']];
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox']});let failed=0;
 try{for(const method of ['bank','linepay','cardless','cardless2'])for(const lang of ['zh','en'])for(const [mode,want] of CASES){
  const page=await browser.newPage({viewport:{width:390,height:844},serviceWorkers:'block'}),t0=Date.now();let reported=false,offline=false,lookups=-1,reports=0,go;const held=new Promise(r=>go=r);
  const view=async()=>({account:(await page.innerText('body')).includes('000000'),form:await page.isVisible('#paymentForm'),timer:await page.isVisible('#holdTimer')});
  await page.route('**/*',async route=>{
   const q=route.request(),u=new URL(q.url()),file=u.pathname.slice(1);
   if(u.host==='local.test'&&['checkout.html','checkout.css','assets/checkout.bundle.js'].includes(file))return route.fulfill({path:path.join(ROOT,file)});
   if(q.method()!=='POST')return route.fulfill({json:[]});
   const action=/multipart/.test(q.headers()['content-type']||'')?'report':q.postDataJSON()?.action;
   if(action==='config')return route.fulfill({json:{data:{enabled:true,allow_guest_checkout:true,payment_methods:['bank','linepay','cardless','cardless2'],terms_zh:'測試',terms_en:'Test'}}});
   const order=()=>({id,code:'DEMO',payment_method:method,payment_reported:reported,received:0,total:100,status:'pending_review',created_at:new Date(t0-6e5),payment:{bank_account:'000000',bank_name:'Demo',linepay_id:'000000'},hold_until:new Date(t0+3e6),report_until:new Date(t0+66e5),items:[]});
   if(action==='report'){reports++;if(!['dropped','refused'].includes(mode))reported=true;await held;if(mode==='refused')return route.fulfill({status:400,json:{error:'report_time_future'}});if(mode==='ok')return route.fulfill({json:{data:order()}});if(mode==='lost-offline')offline=true;return route.abort()}
   if(action!=='lookup')return route.fulfill({json:[]});
   lookups++;if(offline)return route.abort();
   return route.fulfill({json:{data:order()}});
  });
  await page.goto('https://local.test/checkout.html?lang='+lang);await page.selectOption('#language',lang);
  await page.fill('#lookupCode',id+'.'+'a'.repeat(64));await page.click('#lookup');await page.waitForSelector('#paymentForm');
  await page.fill('#paymentForm [name=amount]','100');if(method==='bank')await page.fill('#paymentForm [name=last_five]','12345');
  await page.setInputFiles('#proofInput',{name:'demo.png',mimeType:'image/png',buffer:png});await page.waitForSelector('#proofList img');
  await page.click('#report');await page.waitForTimeout(400);
  const w=await view(),notice=await page.locator('#orderCheck').innerText();if(SHOTS)await page.screenshot({path:path.join(SHOTS,`waiting-${mode}-${lang}-${method}.png`)});
  // 送出中離開再回來、網路恢復：付款資訊仍不可出現
  await page.evaluate(()=>{for(const v of ['hidden','visible']){Object.defineProperty(document,'visibilityState',{value:v,configurable:true});document.dispatchEvent(new Event('visibilitychange'))}window.dispatchEvent(new Event('focus'));window.dispatchEvent(new Event('online'))});await page.waitForTimeout(200);
  const back=await view(),waiting=![w,back].some(x=>x.account||x.form||x.timer)&&/請勿再次付款|do not pay again/.test(notice);
  go();await page.waitForTimeout(700);
  const account=(await page.innerText('body')).includes('000000'),form=await page.isVisible('#paymentForm'),kept=await page.inputValue('#paymentForm [name=amount]')==='100',done=await page.isVisible('#payInfo .pay-reported'),retry=await page.isVisible('#orderCheck button');
  const ok=want==='reported'?done&&!account&&!form:want==='form'?account&&form&&kept:!account&&!form&&retry;const pass=ok&&waiting&&reports===1;if(!pass)failed++;
  console.log(pass?'PASS':'FAIL',mode,lang,method,JSON.stringify({waiting,account,form,reported:done,retry,rechecks:lookups}));
  if(SHOTS)await page.screenshot({path:path.join(SHOTS,`${mode}-${lang}-${method}.png`),fullPage:true});
  await page.close();
 }}finally{await browser.close()}
 console.log(failed?`${failed} FAIL`:'all passed');process.exitCode=failed?1:0;
})().catch(e=>{console.error(e);process.exitCode=1});
