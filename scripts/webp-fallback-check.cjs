// Admin upload in a real browser that cannot encode WebP from a canvas (Safari behaviour, simulated in
// Chromium): the image must still be stored as a light WebP via the vendored WebAssembly encoder
// (assets/vendor/webp). Uses a generated test photo; nothing reaches Supabase. Usage: node scripts/webp-fallback-check.cjs
const http=require('http'),fs=require('fs'),path=require('path'),os=require('os');const {chromium}=require('playwright');const esbuild=require('esbuild');const assert=require('assert/strict');
const root=path.resolve(__dirname,'..');const results=[];const step=async(n,f)=>{try{await f();results.push(1);console.log('PASS',n)}catch(e){results.push(0);console.log('FAIL',n,'-',e.message.split('\n')[0])}};
(async()=>{
 const out=fs.mkdtempSync(path.join(os.tmpdir(),'webp-check-'));const entry=path.join(root,'.webp-check-entry.mjs');
 fs.writeFileSync(entry,"import {prepareImage} from './image-upload.mjs';window.prepareImage=prepareImage;");
 try{await esbuild.build({entryPoints:[entry],bundle:true,format:'esm',outfile:path.join(out,'h.js'),logLevel:'silent'})}finally{fs.rmSync(entry)}
 const types={'.js':'text/javascript','.wasm':'application/wasm','.html':'text/html'};
 const server=http.createServer((q,r)=>{const u=q.url.split('?')[0];const f=u.startsWith('/assets/vendor/')?path.join(root,u):path.join(out,u==='/'?'index.html':u);
  if(!fs.existsSync(f)){r.writeHead(404);return r.end()}r.writeHead(200,{'content-type':types[path.extname(f)]||'application/octet-stream'});fs.createReadStream(f).pipe(r)});
 fs.writeFileSync(path.join(out,'index.html'),'<!doctype html><script type=module src="h.js"></script>');
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin=`http://127.0.0.1:${server.address().port}/`;
 const b=await chromium.launch();
 for(const safari of [true,false]){const p=await b.newPage();const wasm=[];p.on('request',q=>{if(q.url().endsWith('.wasm'))wasm.push(q.url())});
  if(safari)await p.addInitScript(()=>{const orig=HTMLCanvasElement.prototype.toBlob;HTMLCanvasElement.prototype.toBlob=function(cb,type,q){return orig.call(this,cb,type==='image/webp'?'image/png':type,q)}});
  await p.goto(origin);await p.waitForFunction(()=>window.prepareImage);
  const r=await p.evaluate(async()=>{const c=document.createElement('canvas');c.width=1600;c.height=1200;const x=c.getContext('2d');
   for(let i=0;i<400;i++){x.fillStyle=`hsl(${i*7%360},70%,${30+i%40}%)`;x.beginPath();x.arc((i*97)%1600,(i*53)%1200,20+i%60,0,7);x.fill()}
   const file=await new Promise(res=>c.toBlob(b=>res(new File([b],'photo.png',{type:'image/png'})),'image/png'));
   const t0=performance.now();const {thumbnail,original}=await window.prepareImage(file);const ms=performance.now()-t0;
   const head=[...new Uint8Array(await thumbnail.slice(0,12).arrayBuffer())];const bmp=await createImageBitmap(thumbnail);
   return {type:thumbnail.type,size:thumbnail.size,w:bmp.width,h:bmp.height,riff:String.fromCharCode(...head.slice(0,4))+String.fromCharCode(...head.slice(8,12)),original,input:file.size,ms:Math.round(ms)}});
  const label=safari?'Safari 模擬（canvas 不能存 WebP）':'一般 Chromium（canvas 可存 WebP）';
  await step(`${label}：存成 WebP、長邊 ≤800px、≤100 KB、不另存原圖`,async()=>{assert.equal(r.type,'image/webp');assert.equal(r.riff,'RIFFWEBP');assert.ok(Math.max(r.w,r.h)<=800,`${r.w}x${r.h}`);assert.ok(r.size<=100*1024,`${r.size} bytes`);assert.equal(r.original,null)});
  await step(`${label}：WebAssembly 編碼器${safari?'有':'沒有'}載入`,async()=>{assert.equal(wasm.length>0,safari,JSON.stringify(wasm))});
  console.log(`   ${label}：原圖 ${Math.round(r.input/1024)} KB → ${Math.round(r.size/1024)} KB，${r.w}×${r.h}，${r.ms} ms`);await p.close()}
 await b.close();server.close();const ok=results.filter(Boolean).length;console.log(`\n${ok}/${results.length} passed`);process.exit(ok===results.length?0:1)})();
