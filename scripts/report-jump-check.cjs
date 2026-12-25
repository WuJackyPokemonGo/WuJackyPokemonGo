// 「前往回報付款」實際操作檢查：手機首屏看得到、按了真的捲到付款回報表單。所有連線都在本機回應，沒有真實訂單。
// Usage: node scripts/report-jump-check.cjs [截圖目錄]；ROOT=<目錄> 可驗其他版本（舊版會列出 FAIL）。
// 入口：placed＝剛下單、code＝查詢碼、member＝我的訂單（?order=）；-reload＝捲開後重新整理（查詢碼不會保存，重新輸入一次）。
const http=require('http'),fs=require('fs'),path=require('path');const {chromium}=require('playwright');
const root=path.resolve(process.env.ROOT||path.resolve(__dirname,'..')),shots=process.argv[2];if(shots)fs.mkdirSync(shots,{recursive:true});
const types={'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.json':'application/json'};
const id='11111111-1111-4111-8111-111111111111',code=id+'.'+'a'.repeat(64);
(async()=>{
 const web=http.createServer((q,r)=>{const f=path.join(root,decodeURIComponent(q.url.split('?')[0]));if(!f.startsWith(root)||!fs.existsSync(f)||fs.statSync(f).isDirectory()){r.writeHead(404);return r.end()}r.writeHead(200,{'content-type':types[path.extname(f)]||'application/octet-stream'});fs.createReadStream(f).pipe(r)});
 await new Promise(r=>web.listen(0,'127.0.0.1',r));const origin=`http://127.0.0.1:${web.address().port}`,b=await chromium.launch();
 const item=JSON.parse(fs.readFileSync(path.join(root,'data/catalog-snapshot.json'),'utf8')).products.find(p=>p.price>0&&p.status==='available');const row={...item,stock_quantity:9};
 let failed=0,total=0;
 const run=async({height,lang,entry,state})=>{
  const ctx=await b.newContext({viewport:{width:390,height},hasTouch:true,isMobile:true});ctx.setDefaultTimeout(8000);const t0=Date.now(),late=state==='report_only';
  const other={p8591:{payment_method:'p8591',p8591:{},payment:null,hold_until:null,report_until:null},overseas:{payment_method:'wise',overseas:{},payment:null,hold_until:null,report_until:null}}[state];
  const order=()=>({id,code:'TEST',payment_method:'bank',payment_reported:state==='reported',received:0,total:item.price,status:state==='cancelled'?'cancelled':'pending_review',created_at:new Date(t0-(late?42e5:6e5)).toISOString(),payment:{bank_name:'測試',bank_account:'000000'},hold_until:new Date(t0+(late?-6e5:3e6)).toISOString(),report_until:new Date(t0+(late?3e6:66e5)).toISOString(),pay_closed:late,items:[],...other});
  await ctx.route(u=>!u.href.startsWith(origin),async r=>{const q=r.request(),u=q.url();
   if(u.startsWith('https://challenges.cloudflare.com/'))return r.fulfill({contentType:'text/javascript',body:"window.turnstile={render:(el,o)=>{setTimeout(()=>o.callback('t'),30);return 'w'},reset:()=>{},remove:()=>{}};"});
   if(!u.includes('supabase.co'))return r.abort();
   if(u.includes('/rpc/storefront_catalog'))return r.fulfill({json:(q.postDataJSON()?.p_offset||0)?[]:[row]});
   if(u.includes('/functions/v1/self-checkout')){const a=q.postDataJSON()?.action;if(a==='config')return r.fulfill({json:{data:{enabled:true,allow_guest_checkout:true,max_units:20,payment_methods:['bank'],terms_version:'t',turnstile_site_key:'k',terms_zh:'測試',terms_en:'Test'}}});return r.fulfill({json:{data:a==='create'?{...order(),id:q.postDataJSON().payload.request_id}:order()}})}
   if(u.includes('/customer_accounts'))return r.fulfill({json:[{user_id:id,line_id:'x',line_name:'測試',email:'buyer@example.test',fb_name:'',must_change_password:false}]});
   if(u.includes('/rest/v1/'))return r.fulfill({json:[]});
   return r.fulfill({status:404,json:{}})});
  await ctx.addInitScript(([cart,member])=>{localStorage.setItem('wj_live_inquiry_cart_v1',JSON.stringify(cart));if(member)localStorage.setItem('wj_member_session_v1',JSON.stringify(member))},[[{id:item.id,qty:1}],entry.startsWith('member')?{access_token:'a',refresh_token:'r',expires_at:t0+36e5,user:{id,email:'buyer@example.test'}}:null]);
  const page=await ctx.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(`${origin}/checkout.html?lang=${lang}${entry.startsWith('member')?'&order='+id:''}`);
  if(entry==='placed'){await page.waitForFunction(()=>!document.getElementById('contactCard').classList.contains('booting'));await page.fill('input[name=line_name]','測試');await page.fill('input[name=email]','buyer@example.test');await page.check('input[name=payment_method][value=bank]');await page.check('input[name=accepted_terms]');await page.waitForFunction(()=>!document.getElementById('submit').disabled);await page.click('#submit');await page.click('#emailOk')}
  const open=async()=>{if(entry.startsWith('code')){await page.fill('#lookupCode',code);await page.click('#lookup')}await page.waitForSelector('#result',{state:'visible'});await page.waitForTimeout(900)};
  await open();
  if(entry.endsWith('reload')){await page.evaluate(()=>scrollTo(0,document.body.scrollHeight));await page.waitForTimeout(200);await page.reload();await open()}
  const view=s=>page.evaluate(s=>{const e=document.querySelector(s);if(!e||!e.getClientRects().length)return null;const r=e.getBoundingClientRect();return {top:Math.round(r.top),bottom:Math.round(r.bottom),y:Math.round(scrollY)}},s);
  const name=`${entry}-${state}-${height}-${lang}`,shot=n=>shots&&page.screenshot({path:path.join(shots,`${name}-${n}.png`)});
  const why=[],want=['pay','report_only'].includes(state),inside=r=>!!r&&r.top>=0&&r.bottom<=height;let at=await view('#reportJump');await shot('首屏');
  const box=await view('#result');if(entry==='placed'){if(!inside(await view('#orderDone')))why.push('剛下單的完成卡不在首屏')}else if(!(box.top>=-1&&box.top<height/2))why.push('訂單資訊不在畫面上方 '+JSON.stringify(box));
  if(state==='pay'){const t=await view('#holdTimer');if(!inside(t)||!/NT\$ [\d,]+｜/.test(await page.innerText('#holdTimer')))why.push('第一眼看不到金額和期限 '+JSON.stringify(t))}
  if(!want){if(at)why.push('不該出現按鈕');if(await page.locator('.step-jump').count())why.push('不該出現步驟捷徑')}
  else{if(!inside(at))why.push('按鈕不在首屏');
   for(const target of ['#reportJump','.step-jump']){if(!await page.locator(target).count()){why.push('沒有 '+target);continue}
    const y=await page.evaluate(()=>scrollY),before=await view('#paymentForm');await page.locator(target).tap();await page.waitForTimeout(1200);
    const form=await view('#paymentForm'),amount=await view('#paymentForm [name=amount]');if(!(form.y>y&&form.top>=0&&form.top<height/3&&inside(amount)))why.push(target+' 沒有捲到表單 '+JSON.stringify({before,form,amount}));if(target==='#reportJump')await shot('按下後');
    if(await page.evaluate(()=>document.activeElement?.name)!=='amount')why.push(target+' 沒有停在付款金額');
    await page.evaluate(y=>{document.activeElement?.blur();scrollTo(0,y)},y);await page.waitForTimeout(700)}}
  if(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth))why.push('橫向溢出');if(errors.length)why.push(errors[0]);
  total++;if(why.length)failed++;console.log(why.length?'FAIL':'PASS',name,JSON.stringify({button:at?.top??null,order:box.top}),why.join('；'));await ctx.close()};
 try{for(const height of [844,700])for(const lang of ['zh','en']){for(const entry of ['placed','code','code-reload','member','member-reload'])await run({height,lang,entry,state:'pay'});for(const state of ['report_only','reported','cancelled','p8591','overseas'])for(const entry of ['member','code'])await run({height,lang,entry,state})}}finally{await b.close();web.close()}
 console.log(`${total-failed}/${total} passed`);process.exitCode=failed?1:0;
})().catch(e=>{console.error(e);process.exitCode=1});
