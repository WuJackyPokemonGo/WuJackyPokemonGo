import {mkdirSync,readFileSync,readdirSync,rmSync,writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {canonicalSku,PRODUCT_SKU} from '../product-share-path.mjs';

const SITE='https://wujacky.com/';
const outDir=new URL('../p/',import.meta.url);
const manifest=new URL('../data/product-shares.json',import.meta.url);
const snapshot=new URL('../data/catalog-snapshot.json',import.meta.url);
// 分享預覽專用橫式圖（scripts/build-og-images.py 產生）；沒有時退回商品原圖
const ogImages=(()=>{try{return JSON.parse(readFileSync(new URL('../data/og-images.json',import.meta.url),'utf8'))}catch{return {}}})();
const productId=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const escapeHtml=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const skuFile=/^wj-\d{4,15}$/i;

// 短碼＝商品 ID 前 8 碼；分享網址 wujacky.com/p/xxxxxxxx（GitHub Pages 會自動對到 .html）。
// 分享預覽是建置時產生的靜態檔，不會跟著庫存即時更新，所以不寫有貨／售罄／詢價等狀態，也不寫舊的「LINE 確認供貨」流程（12/14 第三輪）。
// 狀態由點進去的商品頁（shop.html?product=）即時顯示：有貨可加入購物車、未標價顯示私訊詢價、售罄顯示 LINE 詢問補貨。
export const SHARE_TAGLINE='Wu Jacky Pokémon GO｜查看商品詳情與購買方式';
export const shortCode=id=>id.slice(0,8);
export function productSharePage(row,sharePath=shortCode(row.id)){
 if(!productId.test(row.id))throw Error('Invalid product share ID');
 // 預覽標題用中文名稱（台灣客人為主），英文名稱放在說明行
 const title=escapeHtml(row.name||row.name_en),description=escapeHtml([row.name_en&&row.name_en!==row.name?row.name_en:'',SHARE_TAGLINE].filter(Boolean).join('・'));
 const defaultImage=new URL('assets/og/store.jpg?v=2026122702',SITE);
 const og=ogImages['p/'+row.id]?.source===row.image?ogImages['p/'+row.id]:null;
 const url=new URL(og?og.file+'?v='+og.sig:(row.image||defaultImage),SITE);
 const image=url.protocol==='https:'&&!url.username&&!url.password?url:defaultImage;
 const detail=new URL('shop.html',SITE);detail.searchParams.set('product',row.id);
 const share=new URL('p/'+sharePath,SITE);
 // GitHub Pages has no CSP. A blocking inline script in <head> redirects before <body>
 // paints, so phones never flash the unstyled fallback link. visitSource is inlined
 // to match analytics.mjs without the analytics.mjs → locale/config module waterfall.
 const redirect=`(function(){function visitSource(href,referrer){try{var raw=new URL(href).searchParams.get('src');if(raw!==null){var v=raw.trim().toLowerCase().slice(0,30),n={ig:'instagram',fb:'facebook',twitter:'x',yt:'youtube'}[v]||v;return ['threads','reddit','discord','facebook','instagram','line','x','youtube','share'].indexOf(n)>=0?n:v?'other':null}}catch(e){}try{if(!referrer)return null;var host=new URL(referrer).hostname.toLowerCase();if(host.endsWith('github.io')||['wujackypokemongo.github.io','wujacky.com','www.wujacky.com'].indexOf(host)>=0)return null;var m=[[/(^|\\.)threads\\.(net|com)$/,'threads'],[/(^|\\.)reddit\\.com$|^redd\\.it$/,'reddit'],[/(^|\\.)discord(app)?\\.com$/,'discord'],[/(^|\\.)facebook\\.com$|^fb\\.me$|^l\\.facebook\\.com$/,'facebook'],[/(^|\\.)instagram\\.com$/,'instagram'],[/(^|\\.)line\\.me$|^lin\\.ee$/,'line'],[/(^|\\.)(x|twitter)\\.com$|^t\\.co$/,'x'],[/(^|\\.)youtube\\.com$|^youtu\\.be$/,'youtube']];for(var i=0;i<m.length;i++)if(m[i][0].test(host))return m[i][1]}catch(e){}return null}try{var target=new URL('../shop.html?product=${row.id}',location.href),request=new URL(location.href),language=request.searchParams.get('lang');if(/^(en|ja|ko|vi|th|id|es|pt)$/.test(language))target.searchParams.set('lang',language);target.searchParams.set('src',visitSource(request.href,document.referrer)||'share');location.replace(target.href)}catch(e){}})();`;
 return `<!doctype html><html lang="zh-Hant"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title><meta name="robots" content="noindex,follow"><link rel="canonical" href="${escapeHtml(detail.href)}"><meta name="description" content="${description}"><meta property="og:type" content="website"><meta property="og:site_name" content="Wu Jacky Pokémon GO"><meta property="og:locale" content="zh_TW"><meta property="og:title" content="${title}"><meta property="og:description" content="${description}"><meta property="og:url" content="${share.href}"><meta property="og:image" content="${escapeHtml(image.href)}">${og?'<meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">':''}<meta property="og:image:alt" content="${title}"><meta name="twitter:card" content="summary_large_image"><style>html,body{margin:0;background:#fbf8f1;color:#24382d}#product{color:#24382d}</style><script>${redirect}</script></head><body><a id="product" href="../shop.html?product=${row.id}">${title}</a></body></html>\n`;
}

function skuById(){
 try{
  const products=JSON.parse(readFileSync(snapshot,'utf8')).products??[];
  return new Map(products.filter(p=>canonicalSku(p.sku)).map(p=>[p.id,canonicalSku(p.sku)]));
 }catch{return new Map()}
}

export function shareSku(row,skus=skuById()){
 return canonicalSku(row.sku)||skus.get(row.id)||'';
}

export function buildProductShares(){
 const rows=JSON.parse(readFileSync(manifest,'utf8'));
 const pages=new Map(rows.map(row=>[row.id,productSharePage(row)]));
 if(pages.size!==rows.length)throw Error('Duplicate product share ID');
 const codes=new Set(rows.map(row=>shortCode(row.id)));
 if(codes.size!==rows.length)throw Error('Short product codes collide; lengthen shortCode before publishing');
 return pages;
}

export function buildProductSkuShares(){
 const rows=JSON.parse(readFileSync(manifest,'utf8'));
 const skus=skuById();
 const skuPages=new Map();
 for(const row of rows){
  const sku=shareSku(row,skus);
  if(!sku)continue;
  if(skuPages.has(sku)||skuPages.has(sku.toLowerCase()))throw Error('Duplicate product SKU share page: '+sku);
  skuPages.set(sku,productSharePage(row,sku));
 }
 return skuPages;
}

if(fileURLToPath(import.meta.url)===process.argv[1]){
 const pages=buildProductShares(),skuPages=buildProductSkuShares(),rows=JSON.parse(readFileSync(manifest,'utf8'));mkdirSync(outDir,{recursive:true});
 // 長網址（舊連結）與短網址同一份內容，兩個都保留，已分享出去的舊連結不會壞。
 // SKU 短網址另寫一份，LINE 自動回覆可改傳 /p/WJ-0005；大小寫各一份，避免 GitHub Pages 大小寫敏感造成預覽 404。
 const shorts=new Set([...pages.keys()].map(shortCode));
 const skuNames=new Set([...skuPages.keys()].flatMap(sku=>[sku,sku.toLowerCase()]));
 for(const file of readdirSync(outDir)){
  const name=file.slice(0,-5);
  if(!file.endsWith('.html'))continue;
  const staleUuid=productId.test(name)&&!pages.has(name);
  const staleShort=/^[0-9a-f]{8}$/.test(name)&&!shorts.has(name);
  const staleSku=skuFile.test(name)&&!skuNames.has(name);
  if(staleUuid||staleShort||staleSku)rmSync(new URL(file,outDir));
 }
 for(const [id,html] of pages){writeFileSync(new URL(id+'.html',outDir),html);writeFileSync(new URL(shortCode(id)+'.html',outDir),html)}
 for(const [sku,html] of skuPages){writeFileSync(new URL(sku+'.html',outDir),html);writeFileSync(new URL(sku.toLowerCase()+'.html',outDir),html)}
 writeFileSync(new URL('../product-share-ids.mjs',import.meta.url),'// Generated by scripts/build-product-shares.mjs.\nexport const productShareIds=new Set('+JSON.stringify([...pages.keys()])+');\n');
 const skuEntries=rows.map(row=>[row.id,shareSku(row)]).filter(([,sku])=>sku);
 writeFileSync(new URL('../product-share-skus.mjs',import.meta.url),'// Generated by scripts/build-product-shares.mjs.\nexport const productShareSkus=new Map('+JSON.stringify(skuEntries)+');\n');
 console.log('product share pages:',pages.size,'sku pages:',skuPages.size);
}

export {PRODUCT_SKU};
