// 窄欄商品名溢出：兩種量法都要是 0。
// (a) 名稱元素 scrollWidth - clientWidth；若是 inline，改量父層。
// (b) Range.getClientRects() 每一行的 right，減去父層 content box 的 right。
// 用法：node scripts/measure-name-overflow.mjs
// 自己在 127.0.0.1 起預覽，不改 hosts，也不把 wujacky.com 指到本機。
import {spawn} from 'node:child_process';
import {createServer} from 'node:http';
import {readFileSync, existsSync, statSync} from 'node:fs';
import {extname, join, normalize} from 'node:path';
import {fileURLToPath} from 'node:url';
import {setTimeout as sleep} from 'node:timers/promises';

const root=fileURLToPath(new URL('..', import.meta.url));
const snapshot=JSON.parse(readFileSync(join(root,'data/catalog-snapshot.json'),'utf8'));
const overrides=JSON.parse(readFileSync(join(root,'data/background-overrides-snapshot.json'),'utf8'));
const products=snapshot.products;
const LIMIT=0.5;
const types={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.webp':'image/webp','.jpg':'image/jpeg','.ico':'image/x-icon','.woff2':'font/woff2'};

function startServer(){
  const server=createServer((req,res)=>{
    const url=new URL(req.url,'http://127.0.0.1');
    let file=normalize(join(root, decodeURIComponent(url.pathname)));
    if(!file.startsWith(root)){res.writeHead(403); res.end(); return;}
    if(existsSync(file)&&statSync(file).isDirectory()) file=join(file,'index.html');
    if(!existsSync(file)){res.writeHead(404); res.end('missing'); return;}
    res.writeHead(200,{'content-type':types[extname(file)]||'application/octet-stream','cache-control':'no-store'});
    res.end(readFileSync(file));
  });
  return new Promise(resolve=>server.listen(0,'127.0.0.1',()=>resolve(server)));
}

const measureExpr = `(sel)=>{
  const rows=[...document.querySelectorAll(sel)].filter(el=>el.getClientRects().length && el.textContent.trim());
  const measured=rows.map(el=>{
    const inline=getComputedStyle(el).display==='inline';
    const box=inline?el.parentElement:el;
    const a=+(box.scrollWidth-box.clientWidth).toFixed(2);
    const parent=el.parentElement;
    const cs=getComputedStyle(parent);
    const contentRight=parent.getBoundingClientRect().right-parseFloat(cs.paddingRight||'0')-parseFloat(cs.borderRightWidth||'0');
    const range=document.createRange();
    range.selectNodeContents(el);
    let b=0;
    for(const rect of range.getClientRects()) b=Math.max(b, rect.right-contentRight);
    b=+b.toFixed(2);
    return {text:el.textContent.trim(), a, b, over:Math.max(a,b)};
  });
  const bad=measured.filter(row=>row.a>${LIMIT} || row.b>${LIMIT}).sort((x,y)=>y.over-x.over);
  return {count:measured.length, maxA:measured.reduce((n,row)=>Math.max(n,row.a),0), maxB:measured.reduce((n,row)=>Math.max(n,row.b),0), overflow:bad.length, bad:bad.slice(0,8)};
}`;

const lineExpr = `(el)=>{
  const lines=[]; let current=''; let lastTop=null;
  const walker=document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  const nodes=[]; while(walker.nextNode()) nodes.push(walker.currentNode);
  for(const node of nodes){
    for(let i=0;i<node.nodeValue.length;i++){
      const range=document.createRange(); range.setStart(node,i); range.setEnd(node,i+1);
      const rect=range.getBoundingClientRect();
      if(!rect.width && !rect.height) continue;
      if(lastTop===null || Math.abs(rect.top-lastTop)>2){ if(current) lines.push(current); current=node.nodeValue[i]; lastTop=rect.top; }
      else current+=node.nodeValue[i];
    }
  }
  if(current) lines.push(current);
  return lines;
}`;

const server=await startServer();
const base='http://127.0.0.1:'+server.address().port;
const port=9400+Math.floor(Math.random()*200);
const chrome=spawn('google-chrome',['--headless=new','--disable-gpu','--no-sandbox',`--remote-debugging-port=${port}`,'--user-data-dir=/tmp/wj-name-overflow-'+process.pid,'about:blank'],{stdio:'ignore'});

async function waitChrome(){
  for(let i=0;i<50;i++){ try{ const r=await fetch(`http://127.0.0.1:${port}/json/version`); if(r.ok) return; }catch{} await sleep(100); }
  throw new Error('Chrome 沒有啟動');
}
class CDP{
  constructor(ws){
    this.ws=ws; this.id=0; this.pending=new Map();
    this.ws.onmessage=e=>{
      const m=JSON.parse(e.data);
      if(m.method==='Fetch.requestPaused') this.onPaused?.(m.params);
      if(m.id&&this.pending.has(m.id)){ const {res,rej}=this.pending.get(m.id); this.pending.delete(m.id); m.error?rej(m.error):res(m.result); }
    };
  }
  send(method, params={}){ const id=++this.id; this.ws.send(JSON.stringify({id,method,params})); return new Promise((res,rej)=>this.pending.set(id,{res,rej})); }
}

await waitChrome();
const pages=await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
const page=pages.find(p=>p.type==='page')||pages[0];
const ws=new WebSocket(page.webSocketDebuggerUrl);
await new Promise((res,rej)=>{ ws.onopen=res; ws.onerror=rej; });
const cdp=new CDP(ws);
const versionBody=Buffer.from(JSON.stringify({catalog:snapshot.source_version, overrides:overrides.source_version})).toString('base64');
const configBody=Buffer.from(JSON.stringify({data:{enabled:true, allow_guest_checkout:false, allow_buyer_cancel_unpaid:false, terms_version:'measure', terms_zh:'1. 量測用條款。', terms_en:'1. Measurement terms.', payment_methods:['bank','cardless','cardless2','p8591','linepay'], max_units:20, max_unpaid_per_buyer:1, hold_minutes:60, report_grace_minutes:60}})).toString('base64');
cdp.onPaused=async params=>{
  const url=params.request.url||'';
  try{
    if(params.request.method==='OPTIONS' && /supabase\.co/.test(url)){
      await cdp.send('Fetch.fulfillRequest',{requestId:params.requestId, responseCode:204, responseHeaders:[
        {name:'Access-Control-Allow-Origin', value:'*'},
        {name:'Access-Control-Allow-Headers', value:'*'},
        {name:'Access-Control-Allow-Methods', value:'GET,POST,OPTIONS'}
      ]});
      return;
    }
    if(params.request.method==='OPTIONS'){
      await cdp.send('Fetch.continueRequest',{requestId:params.requestId});
      return;
    }
    if(url.includes('storefront_snapshot_version')){
      await cdp.send('Fetch.fulfillRequest',{requestId:params.requestId, responseCode:200, responseHeaders:[
        {name:'Content-Type', value:'application/json'},
        {name:'Access-Control-Allow-Origin', value:'*'}
      ], body:versionBody});
      return;
    }
    if(url.includes('/functions/v1/self-checkout')){
      let action='';
      try{ action=JSON.parse(params.request.postData||'{}').action||''; }catch{}
      if(action==='config'){
        await cdp.send('Fetch.fulfillRequest',{requestId:params.requestId, responseCode:200, responseHeaders:[
          {name:'Content-Type', value:'application/json'},
          {name:'Access-Control-Allow-Origin', value:'*'}
        ], body:configBody});
        return;
      }
    }
    await cdp.send('Fetch.continueRequest',{requestId:params.requestId});
  }catch{}
};
await cdp.send('Page.enable'); await cdp.send('Runtime.enable');
await cdp.send('Fetch.enable',{patterns:[{urlPattern:'*supabase.co*', requestStage:'Request'}]});
const evalv=async expression=>{
  const {result, exceptionDetails}=await cdp.send('Runtime.evaluate',{expression, returnByValue:true, awaitPromise:true});
  if(exceptionDetails) throw new Error(exceptionDetails.exception?.description||exceptionDetails.text);
  return result.value;
};
async function viewport(width,height){ await cdp.send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:width<800}); }
async function goto(url){ await cdp.send('Page.navigate',{url}); for(let i=0;i<80;i++){ if(await evalv('document.readyState')==='complete') break; await sleep(100);} }
async function wait(expression, tries=100){ for(let i=0;i<tries;i++){ if(await evalv(expression)) return true; await sleep(200);} return false; }

const cart=products.map(p=>({id:p.id,qty:1}));
const report={base, views:{}};
let failed=false;
const fail=message=>{ failed=true; console.error(message); };

function summarize(rows){
  const bad=rows.filter(r=>r.a>LIMIT||r.b>LIMIT);
  return {count:rows.length, maxA:rows.reduce((n,r)=>Math.max(n,r.a),0), maxB:rows.reduce((n,r)=>Math.max(n,r.b),0), overflow:bad.length, bad:bad.slice(0,8)};
}

try{
  for(const [label,width,height] of [['390',390,844],['1366',1366,900]]){
    await viewport(width,height);
    await goto(base+'/shop.html?lang=zh');
    if(!await wait('document.querySelector("#headerCart") && !document.querySelector("#headerCart").disabled')) throw new Error(label+' 商品目錄沒有載入：'+await evalv('document.querySelector("#loadStatus")?.textContent||""'));
    await evalv(`localStorage.setItem('wj_live_inquiry_cart_v1', ${JSON.stringify(JSON.stringify(cart))})`);
    await goto(base+'/shop.html?lang=zh');
    if(!await wait('document.querySelector("#headerCart") && !document.querySelector("#headerCart").disabled')) throw new Error(label+' 重新載入後商品目錄沒有載入');
    await sleep(300);
    await evalv('document.querySelector("#headerCart").click()');
    if(!await wait('document.querySelectorAll("#cartDialog .cartitem-info strong").length===356')) throw new Error(label+' 購物車沒有 356 件，目前 '+await evalv('document.querySelectorAll("#cartDialog .cartitem-info strong").length')+'，狀態 '+await evalv('document.querySelector("#loadStatus")?.textContent||""'));
    await sleep(200);
    const cartResult=await evalv(`(${measureExpr})('#cartDialog .cartitem-info strong')`);
    const orphans=await evalv(`(()=>{
      const skus=${JSON.stringify(['WJ-0083','WJ-0249','WJ-0014'])};
      const names=${JSON.stringify(Object.fromEntries(products.map(p=>[p.sku,p.name])))};
      return skus.map(sku=>{
        const el=[...document.querySelectorAll('#cartDialog .cartitem-info strong')].find(n=>n.textContent.trim()===names[sku]);
        const lines=el?(${lineExpr})(el):[];
        return {sku, last:lines.at(-1)||'', lines, orphan:lines.at(-1)==='景', splitSanFrancisco:lines.some((line,i)=>line.endsWith('舊') && (lines[i+1]||'').startsWith('金')) || lines.some(line=>line.includes('舊金') && !line.includes('舊金山'))};
      });
    })()`);
    await evalv('document.querySelector("#cartDialog")?.close()');

    await goto(base+'/checkout.html?lang=zh');
    if(!await wait('document.querySelectorAll("#items .item strong").length===356', 100)) throw new Error(label+' 結帳頁沒有 356 件：'+(await evalv('document.querySelector("#items")?.innerText?.slice(0,160)||""')));
    await sleep(200);
    const checkoutResult=await evalv(`(${measureExpr})('#items .item strong')`);

    await evalv(`(()=>{
      const host=document.querySelector('#items');
      const box=document.createElement('details'); box.className='ordered-items'; box.open=true;
      const names=${JSON.stringify(products.map(p=>p.name))};
      for(const name of names){ const row=document.createElement('div'); row.className='item'; const strong=document.createElement('strong'); strong.textContent=name; row.append(strong); box.append(row); }
      host.replaceChildren(box);
    })()`);
    await sleep(100);
    const lookupResult=await evalv(`(${measureExpr})('.ordered-items .item strong')`);

    await goto(base+'/checkout-review.html?lang=zh');
    if(!await wait('document.querySelector("#orderForm") && document.querySelectorAll("#items .item").length>0', 80)) throw new Error(label+' 結帳預覽沒有載入');
    await evalv(`(()=>{
      const f=document.querySelector('#orderForm');
      f.line_name.value='預覽'; f.email.value='preview@example.com'; f.accepted_terms.checked=true;
      f.accepted_terms.dispatchEvent(new Event('change',{bubbles:true}));
      const bank=document.querySelector('input[name=payment_method][value=bank]'); if(bank){ bank.checked=true; bank.dispatchEvent(new Event('change',{bubbles:true})); }
    })()`);
    await sleep(200);
    await evalv('document.querySelector("#orderForm").requestSubmit()');
    if(!await wait('document.querySelector("#emailConfirm")?.open && document.querySelector("#emailConfirm .confirm-line > span")')) throw new Error(label+' 請確認訂單沒有打開：'+(await evalv('document.querySelector("#message")?.textContent||""')));

    await evalv(`(()=>{
      const ul=document.querySelector('#emailConfirm .confirm-items ul');
      const names=${JSON.stringify(products.map(p=>p.name))};
      ul.replaceChildren();
      for(const name of names){
        const li=document.createElement('li');
        const info=document.createElement('span'); info.className='confirm-line';
        const span=document.createElement('span'); span.textContent=name;
        info.append(span);
        const price=document.createElement('span'); price.className='confirm-price'; price.textContent='NT$100';
        li.append(info, price); ul.append(li);
      }
      const det=document.querySelector('#emailConfirm .confirm-items'); if(det) det.open=true;
    })()`);
    await sleep(150);
    const confirmAll=await evalv(`(${measureExpr})('#emailConfirm .confirm-line > span:first-child')`);

    await evalv(`(()=>{
      const span=document.querySelector('#emailConfirm .confirm-line > span:first-child');
      const names=${JSON.stringify(products.map(p=>p.name))};
      window.__confirmRows=[];
      for(const name of names){
        span.textContent=name;
        const one=(${measureExpr})('#emailConfirm .confirm-line > span:first-child');
        window.__confirmRows.push({name, a:one.maxA, b:one.maxB});
      }
    })()`);
    const confirmEach=summarize(await evalv('window.__confirmRows||[]'));

    const toast=await measureToast(label, width, height);
    report.views[label]={cart:cartResult, checkout:checkoutResult, lookup:lookupResult, confirmAll, confirmEach, orphans, toast};
    for(const key of ['cart','checkout','lookup','confirmAll','confirmEach']) if(report.views[label][key].overflow) fail(label+' '+key+' 名稱溢出');
    if(orphans.some(row=>row.orphan)) fail(label+' 「景」字孤行');
    if(toast.overlapPositions) fail(label+' 加入購物車提示蓋住可點元素');
    if(toast.missing) fail(label+' 加入購物車提示沒有出現');
  }
  console.log(JSON.stringify(report,null,2));
  if(failed){ console.error('名稱溢出、提示重疊或「景」字孤行未通過'); process.exitCode=1; }
  else console.log('名稱溢出與提示重疊量測通過');
} catch(error){
  console.error(error);
  process.exitCode=1;
} finally {
  chrome.kill('SIGKILL');
  server.close();
}

async function measureToast(label, width, height){
  await viewport(width,height);
  await goto(base+'/shop.html?lang=zh');
  if(!await wait('document.querySelector("#headerCart") && !document.querySelector("#headerCart").disabled && document.querySelector("#products .card-add")')) throw new Error(label+' 提示檢查時商品目錄沒有載入');
  await evalv(`localStorage.removeItem('wj_live_inquiry_cart_v1')`);
  await goto(base+'/shop.html?lang=zh');
  if(!await wait('document.querySelector("#products .card-add:not(:disabled)")')) throw new Error(label+' 沒有可加入的商品');
  await sleep(300);
  const positions=[];
  let overlapPositions=0, missing=0;
  for(let i=0;i<16;i++){
    const max=await evalv(`(()=>{const main=document.querySelector('body.shop-page > main'); if(main && getComputedStyle(main).overflowY==='auto') return Math.max(0, main.scrollHeight-main.clientHeight); return Math.max(0, document.documentElement.scrollHeight-innerHeight);})()`);
    const y=Math.round(max*i/15);
    await evalv(`(()=>{const main=document.querySelector('body.shop-page > main'); if(main && getComputedStyle(main).overflowY==='auto') main.scrollTo(0, ${y}); else scrollTo(0, ${y});})()`);
    await sleep(40);
    const shown=await evalv(`(()=>{
      const buttons=[...document.querySelectorAll('#products button.card-add:not(:disabled)')].filter(b=>/^加入購物車/.test(b.textContent.trim()));
      const btn=buttons.find(b=>{const r=b.getBoundingClientRect(); return r.top>70 && r.bottom<innerHeight-8 && r.width>0;}) || buttons.find(b=>b.getBoundingClientRect().width>0);
      if(!btn) return {ok:false, reason:'no-button'};
      btn.click();
      const bar=document.querySelector('#cartbar');
      const count=document.querySelector('#cartCount');
      const box=document.querySelector('#catalogMessage');
      const notice=bar && !bar.hidden ? count : box;
      if(!notice || (notice===box && box.hidden) || (notice===count && !/^已加入：/.test(count.textContent))) return {ok:false, reason:'notice', text:count?.textContent||'', hidden:box?.hidden};
      const clipRect=(el)=>{
        const r=el.getBoundingClientRect();
        let left=r.left, top=r.top, right=r.right, bottom=r.bottom;
        for(let n=el.parentElement; n; n=n.parentElement){
          const cs=getComputedStyle(n);
          if(!/(auto|scroll|hidden|clip)/.test(cs.overflowX+' '+cs.overflowY+' '+cs.overflow)) continue;
          const b=n.getBoundingClientRect();
          left=Math.max(left,b.left); top=Math.max(top,b.top); right=Math.min(right,b.right); bottom=Math.min(bottom,b.bottom);
        }
        return {left, top, right, bottom, width:Math.max(0,right-left), height:Math.max(0,bottom-top)};
      };
      const nr=clipRect(notice);
      const hits=[];
      for(const el of document.querySelectorAll('button, a')){
        if(notice.contains(el)) continue;
        const r=clipRect(el);
        if(r.width<=0||r.height<=0) continue;
        const w=Math.max(0, Math.min(nr.right,r.right)-Math.max(nr.left,r.left));
        const h=Math.max(0, Math.min(nr.bottom,r.bottom)-Math.max(nr.top,r.top));
        const area=+(w*h).toFixed(2);
        if(area>0) hits.push({text:(el.innerText||el.getAttribute('aria-label')||'').replace(/\\s+/g,' ').slice(0,24), area});
      }
      return {ok:true, text:notice.textContent, area:hits.reduce((n,h)=>n+h.area,0), hits:hits.slice(0,6), floating:notice===box};
    })()`);
    if(!shown.ok) missing++;
    if(shown.area>0) overlapPositions++;
    positions.push({i, y, ...shown});
    await evalv(`(()=>{const box=document.querySelector('#catalogMessage'); if(box) box.hidden=true;})()`);
  }
  return {overlapPositions, missing, positions};
}
