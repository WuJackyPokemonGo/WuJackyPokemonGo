// 真機驗收用的假訂單伺服器：測「切換分頁」和「上一頁返回（BFCache）」後，結帳頁會不會重新確認訂單。
// 用法：node scripts/manual-resume-check.mjs [連接埠，預設 8787]，再用電腦或同一個 Wi-Fi 的手機開啟畫面上的網址。
// 全部是假資料：Supabase 網址改指向本機，CSP 只准連本機，不會碰正式或測試專案。scripts/ 不會發布到網站。
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {networkInterfaces} from 'node:os';
import {extname,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {PROJECTS} from '../site-config.mjs';
import {publishedFiles} from './stage-pages.mjs';
const ROOT=resolve(fileURLToPath(new URL('..',import.meta.url)));
const TYPES={'.html':'text/html; charset=utf-8','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.webp':'image/webp','.jpg':'image/jpeg','.ico':'image/x-icon'};
const CSP="default-src 'self' data: blob: 'unsafe-inline'";
export const ORDER_ID='11111111-1111-4111-8111-111111111111',LOOKUP_CODE=ORDER_ID+'.'+'a'.repeat(64);
const STATES={unpaid:'未付款',reported:'已回報付款',fail:'連線失敗'};
function order(state,method,now=Date.now()){return {id:ORDER_ID,code:'TEST',payment_method:method,payment_reported:state==='reported',received:0,total:100,status:'pending_review',payment:{bank_account:'000000',bank_name:'測試銀行（假資料）',linepay_id:'demo'},hold_until:new Date(now+3000000),report_until:new Date(now+6600000),items:[]}}
const controlPage=()=>`<!doctype html><html lang="zh-Hant"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>假訂單控制台</title>
<style>body{font:17px/1.7 sans-serif;max-width:640px;margin:auto;padding:16px}button,a.b{display:block;width:100%;box-sizing:border-box;min-height:48px;margin:8px 0;font:inherit;border:1px solid #888;border-radius:8px;background:#fff;color:#111;text-align:center;line-height:48px;text-decoration:none}textarea{width:100%;box-sizing:border-box;font:14px monospace}b{font-size:20px}</style>
<h1>假訂單控制台</h1><p>目前假訂單狀態：<b id="s"></b><br>結帳頁已查詢次數：<b id="n"></b></p>
<p>查詢碼（貼到結帳頁的「查詢訂單」）：</p><textarea id="c" rows="3" readonly>${LOOKUP_CODE}</textarea><a class="b" href="/checkout.html?lang=zh" target="_blank" rel="noopener">在新分頁開結帳頁</a>
<button data-s="unpaid">改成：未付款</button><button data-s="reported">改成：已回報付款</button><button data-s="fail">改成：連線失敗</button><button data-s="reported" data-d="15">15 秒後改成：已回報付款</button><button data-m="bank">付款方式：銀行轉帳</button><button data-m="linepay">付款方式：LINE Pay</button>
<script>const show=async q=>{const r=await(await fetch('/__test/state'+(q||''),{method:q?'POST':'GET'})).json();s.textContent=r.label+'／'+r.method;n.textContent=r.lookups};document.querySelectorAll('button').forEach(b=>b.onclick=()=>show('?'+new URLSearchParams(b.dataset)));setInterval(show,1000);show()</script></html>`;
export function createManualServer(){
 const files=new Set(publishedFiles(ROOT));let state='unpaid',method='bank',lookups=0,timer=null;
 const json=(res,data,status=200)=>{res.writeHead(status,{'content-type':'application/json','cache-control':'no-store'});res.end(JSON.stringify(data))};
 const server=createServer(async(req,res)=>{try{
  const url=new URL(req.url,'http://local.test'),path=decodeURIComponent(url.pathname).slice(1);
  if(path==='')return res.writeHead(200,{'content-type':TYPES['.html'],'content-security-policy':CSP}).end(controlPage());
  if(path==='__test/state'){
   if(req.method==='POST'){const q=url.searchParams,s=q.get('s'),m=q.get('m');clearTimeout(timer);
    if(m==='bank'||m==='linepay')method=m;
    if(Object.hasOwn(STATES,s??'')){const delay=Number(q.get('d'))||0;if(delay)timer=setTimeout(()=>{state=s},Math.min(delay,60)*1000);else state=s}}
   return json(res,{state,label:STATES[state],method,lookups});
  }
  if(path.startsWith('__mock/')){
   let text='';for await(const chunk of req)text+=chunk;
   if(!path.endsWith('/self-checkout'))return json(res,[]);
   let action='';try{action=JSON.parse(text).action}catch{}
   if(action==='config')return json(res,{data:{enabled:true,allow_guest_checkout:true,payment_methods:['bank','linepay'],terms_zh:'測試條款',terms_en:'Test terms'}});
   if(action!=='lookup')return json(res,{error:'unknown'},400); // 不接受下單、回報、取消
   lookups++;if(state==='fail')return req.socket.destroy();
   return json(res,{data:order(state,method)});
  }
  if(!files.has(path))return res.writeHead(404).end();
  let body=await readFile(resolve(ROOT,path));const ext=extname(path);
  if(ext==='.js'||ext==='.mjs'){let js=body.toString('utf8');for(const p of Object.values(PROJECTS))js=js.replaceAll(p.url,`http://${req.headers.host}/__mock`);body=js}
  // 快取標頭和 GitHub Pages 一樣，不用 no-store，否則瀏覽器不會啟用 BFCache。
  res.writeHead(200,{'content-type':TYPES[ext]||'application/octet-stream','cache-control':'max-age=600',...(ext==='.html'?{'content-security-policy':CSP}:{})}).end(body);
 }catch{if(!res.headersSent)res.writeHead(500);res.end()}});
 server.on('close',()=>clearTimeout(timer));return server;
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const port=Number(process.argv[2])||8787;
 createManualServer().listen(port,()=>{console.log('假訂單伺服器已啟動（Ctrl＋C 結束）');console.log(`  這台電腦：http://localhost:${port}/`);
  for(const list of Object.values(networkInterfaces()))for(const a of list??[])if(a.family==='IPv4'&&!a.internal)console.log(`  同一個 Wi-Fi 的手機：http://${a.address}:${port}/`)});
}
