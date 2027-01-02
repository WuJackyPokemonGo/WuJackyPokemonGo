// 窄欄商品名溢出：兩種量法都要是 0。
// (a) 名稱元素 scrollWidth - clientWidth；若是 inline，改量父層。
// (b) Range.getClientRects() 每一行的 right，減去父層 content box 的 right。
// 用法：
//   node scripts/measure-name-overflow.mjs
//   BASE_URL=https://wujacky.com node scripts/measure-name-overflow.mjs
import {spawn} from 'node:child_process';
import {createServer} from 'node:http';
import {readFileSync, existsSync, statSync} from 'node:fs';
import {extname, join, normalize} from 'node:path';
import {fileURLToPath} from 'node:url';
import {setTimeout as sleep} from 'node:timers/promises';

const root=fileURLToPath(new URL('..', import.meta.url));
const products=JSON.parse(readFileSync(join(root,'data/catalog-snapshot.json'),'utf8')).products;
const LIMIT=0.5;
const types={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.webp':'image/webp','.jpg':'image/jpeg','.ico':'image/x-icon','.woff2':'font/woff2'};

function startServer(){
  const server=createServer((req,res)=>{
    const url=new URL(req.url,'http://127.0.0.1');
    let file=normalize(join(root, decodeURIComponent(url.pathname)));
    if(!file.startsWith(root)){res.writeHead(403); res.end(); return;}
    if(existsSync(file)&&statSync(file).isDirectory()) file=join(file,'index.html');
    if(!existsSync(file)){res.writeHead(404); res.end('missing'); return;}
    res.writeHead(200,{'content-type':types[extname(file)]||'application/octet-stream'});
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
  const bad=measured.filter(row=>row.a>0.5 || row.b>0.5).sort((x,y)=>y.over-x.over);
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

let server=null;
// localhost 會讀測試商品庫，只有 3 件假資料。預設改走 wujacky.com，並把這個網域指到本機 443。
const base=(process.env.BASE_URL||'').replace(/\/$/,'') || 'https://wujacky.com';
const port=9400+Math.floor(Math.random()*200);
const chromeArgs=['--headless=new','--disable-gpu','--no-sandbox','--ignore-certificate-errors',`--remote-debugging-port=${port}`,'--user-data-dir=/tmp/wj-name-overflow-'+process.pid];
if(!process.env.BASE_URL) chromeArgs.push('--host-resolver-rules=MAP wujacky.com 127.0.0.1, MAP www.wujacky.com 127.0.0.1');
chromeArgs.push('about:blank');
const chrome=spawn('google-chrome',chromeArgs,{stdio:'ignore'});

async function waitChrome(){
  for(let i=0;i<50;i++){ try{ const r=await fetch(`http://127.0.0.1:${port}/json/version`); if(r.ok) return; }catch{} await sleep(100); }
  throw new Error('Chrome 沒有啟動');
}
class CDP{
  constructor(ws){ this.ws=ws; this.id=0; this.pending=new Map(); this.ws.onmessage=e=>{ const m=JSON.parse(e.data); if(m.id&&this.pending.has(m.id)){ const {res,rej}=this.pending.get(m.id); this.pending.delete(m.id); m.error?rej(m.error):res(m.result);} }; }
  send(method, params={}){ const id=++this.id; this.ws.send(JSON.stringify({id,method,params})); return new Promise((res,rej)=>this.pending.set(id,{res,rej})); }
}

await waitChrome();
const pages=await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
const page=pages.find(p=>p.type==='page')||pages[0];
const ws=new WebSocket(page.webSocketDebuggerUrl);
await new Promise((res,rej)=>{ ws.onopen=res; ws.onerror=rej; });
const cdp=new CDP(ws);
await cdp.send('Page.enable'); await cdp.send('Runtime.enable');
const evalv=async expression=>{
  const {result, exceptionDetails}=await cdp.send('Runtime.evaluate',{expression, returnByValue:true, awaitPromise:true});
  if(exceptionDetails) throw new Error(exceptionDetails.exception?.description||exceptionDetails.text);
  return result.value;
};
async function viewport(width,height){ await cdp.send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:width<800}); }
async function goto(url){ await cdp.send('Page.navigate',{url}); for(let i=0;i<60;i++){ if(await evalv('document.readyState')==='complete') break; await sleep(100);} }
async function wait(expression, tries=80){ for(let i=0;i<tries;i++){ if(await evalv(expression)) return true; await sleep(200);} return false; }

const cart=products.map(p=>({id:p.id,qty:1}));
const report={base, views:{}};
let failed=false;
try{
  for(const [label,width,height] of [['390',390,844],['1366',1366,900]]){
    await viewport(width,height);
    await goto(base+'/shop.html?lang=zh');
    if(!await wait('document.querySelector("#headerCart") && !document.querySelector("#headerCart").disabled')) throw new Error(label+' 商品目錄沒有載入');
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
        return {sku, last:lines.at(-1)||'', orphan:lines.at(-1)==='景'};
      });
    })()`);
    await evalv('document.querySelector("#cartDialog")?.close()');

    await goto(base+'/checkout.html?lang=zh');
    if(!await wait('document.querySelectorAll("#items .item strong").length===356', 80)) throw new Error(label+' 結帳頁沒有 356 件：'+(await evalv('document.querySelector("#items")?.innerText?.slice(0,120)||""')));
    await sleep(200);
    const checkoutResult=await evalv(`(${measureExpr})('#items .item strong')`);

    // 訂單查詢品項：用結帳頁同一套 .ordered-items .item 結構，放入 356 個名稱。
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
    const confirmMock=await evalv(`(${measureExpr})('#emailConfirm .confirm-line > span:first-child')`);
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
    const confirmAll=await evalv(`(()=>{
      const rows=window.__confirmRows||[];
      const bad=rows.filter(r=>r.a>0.5||r.b>0.5);
      return {count:rows.length, maxA:rows.reduce((n,r)=>Math.max(n,r.a),0), maxB:rows.reduce((n,r)=>Math.max(n,r.b),0), overflow:bad.length, bad:bad.slice(0,8)};
    })()`);

    report.views[label]={cart:cartResult, checkout:checkoutResult, lookup:lookupResult, confirmMock, confirmAll, orphans};
    for(const key of ['cart','checkout','lookup','confirmAll']) if(report.views[label][key].overflow) failed=true;
    if(orphans.some(row=>row.orphan)) failed=true;
  }
  console.log(JSON.stringify(report,null,2));
  if(failed){ console.error('名稱溢出或「景」字孤行未通過'); process.exitCode=1; }
  else console.log('名稱溢出量測通過');
} finally {
  chrome.kill('SIGKILL');
  server?.close();
}
