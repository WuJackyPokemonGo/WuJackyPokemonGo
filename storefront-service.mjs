import {normalizeSearchText} from './search-text.mjs';
import {searchVariants} from './search-simplified.mjs';
import {REGION_NAMES} from './region-names.mjs';
import {catalogAssetPath} from './catalog-assets.mjs';
import {allLocalPokemonNames} from './pokemon-names.mjs';
import {localProductNames} from './product-local-names.mjs';
import {OPTIMIZED_THUMBNAILS} from './thumbnail-manifest.mjs';
import {tr,trCount,t,productName,supportedLocales} from './storefront-locale.mjs';
import {SUPABASE_URL,SUPABASE_PUBLISHABLE_KEY} from './site-config.mjs';
import {readSnapshot} from './snapshot-version.mjs';
import {matchesPreciseProductSearch} from './search-precision.mjs';
import {isBundle} from './bundle-info.mjs';
export const PUBLIC_STORAGE=SUPABASE_URL+'/storage/v1/object/public/storefront-thumbnails/';
export function publicStockFields(supply,quantity,threshold=3){
 const known=Number.isInteger(quantity)&&quantity>=0&&quantity<=2147483647;
 const stock_quantity=known&&['available','low_stock','sold_out'].includes(supply)?quantity:null;
 const is_low_stock=stock_quantity>0&&['available','low_stock'].includes(supply)&&(supply==='low_stock'||stock_quantity<=threshold);
 const status=stock_quantity===0&&['available','low_stock'].includes(supply)?'sold_out':is_low_stock?'low_stock':supply;
 return {status,stock_quantity,is_low_stock};
}
export function displayStatus(p){
 if(!['available','low_stock'].includes(p.status))return p.status;
 const tone=stockLabel(p).tone;
 return tone==='low'?'low_stock':tone==='sold'?'sold_out':p.status;
}
export function stockLabel(p,locale='zh'){
 if(p.status==='coming_soon')return {text:tr('即將推出','Coming soon',locale),tone:'pending'};
 if(p.status==='inquiry_only')return {text:tr('詢問供貨','Ask about availability',locale),tone:'pending'};
 if(p.status==='sold_out'||p.stock_quantity===0)return {text:tr('已售罄','Sold out',locale),tone:'sold'};
 const known=Number.isInteger(p.stock_quantity)&&p.stock_quantity>0&&p.stock_quantity<=2147483647;
 // Available items whose quantity is not public are in stock; only the count is withheld.
 if(!known)return {text:p.status==='low_stock'?tr('庫存偏低','Low stock',locale):tr('數量請洽詢','Ask for quantity',locale),tone:p.status==='low_stock'?'low':'normal'};
 const low=p.is_low_stock||p.status==='low_stock'||p.stock_quantity<=2; // 1–2 left shows orange (Jacky 12/08)
 const count=p.stock_quantity.toLocaleString(locale==='zh'?'zh-TW':locale);
 // 套組以「套」計（V3 P1-3）：WJ-0052 這類一套多帳號的商品不再顯示「剩 1 帳」。
 const set=isBundle(p);
 const template=low?(set?trCount('剩餘 {n} 套','{n} set(s) left',p.stock_quantity,locale):trCount('剩餘 {n} 帳','{n} left',p.stock_quantity,locale)):(set?tr('庫存：{n} 套','In stock: {n} set(s)',locale):tr('庫存：{n} 帳','In stock: {n} accounts',locale));
 return {text:template.replace('{n}',count),tone:low?'low':'normal'};
}
// Full photo for the detail view. Catalog files that have a light copy keep that copy for cards (imageURL) and the original here.
export function detailImageURL(path){const asset=catalogAssetPath(path);if(asset&&Object.hasOwn(OPTIMIZED_THUMBNAILS,asset))return asset;return imageURL(path)}
// Home strip: newest published products that are still in stock (quantity hidden counts as in stock).
export const NEWEST_HOME_COUNT=8;
export function newestInStock(products,limit=NEWEST_HOME_COUNT){
 const listed=(products??[]).filter(p=>['available','low_stock'].includes(p.status)&&(p.stock_quantity==null||p.stock_quantity>0));
 listed.sort((a,b)=>(Date.parse(b.first_published_at)||0)-(Date.parse(a.first_published_at)||0)||String(a.id).localeCompare(String(b.id)));
 return listed.slice(0,limit);
}
// Second choice when the light copy fails to load: the same image in Supabase's public thumbnails ('' when none).
export function imageFallbackURL(path){if(!/^[0-9a-f-]{36}\/[0-9a-f-]{36}-thumb\.(webp|png)$/i.test(String(path)))return '';const url=PUBLIC_STORAGE+String(path).split('/').map(encodeURIComponent).join('/');return url===imageURL(path)?'':url}
export function imageURL(path){const optimized=Object.hasOwn(OPTIMIZED_THUMBNAILS,String(path))?OPTIMIZED_THUMBNAILS[String(path)]:'';if(optimized)return optimized;const asset=catalogAssetPath(path);if(asset)return asset;if(!/^[0-9a-f-]{36}\/[0-9a-f-]{36}-thumb\.(webp|png)$/i.test(String(path)))return '';return PUBLIC_STORAGE+String(path).split('/').map(encodeURIComponent).join('/')}
export const RECENT_STOCK_TAG='最近新庫存';
const taipeiDate=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit'});
function taipeiDay(value){
 const date=new Date(value);
 return Number.isFinite(date.getTime())?Date.parse(taipeiDate.format(date)+'T00:00:00Z')/86400000:NaN;
}
export function tagsFor(p,now=new Date()){
 const tags=(p.tags??[]).filter(tag=>tag!=='本月新庫存'&&tag!==RECENT_STOCK_TAG);
 const age=p.first_stocked_at?taipeiDay(now)-taipeiDay(p.first_stocked_at):NaN;
 if(age>=0&&age<14)tags.push(RECENT_STOCK_TAG);
 return tags;
}
export function searchMatch(p,keyword){
 const term=normalizeSearchText(keyword),aliases=p.aliases??[];
 if(!term)return true;
 const tags=tagsFor(p).flatMap(tag=>supportedLocales.map(locale=>t(tag,locale)));
 const localNames=[...new Set([p.dex,...(p.dex_numbers??[])].filter(Boolean))].flatMap(allLocalPokemonNames);
 const names=[p.name,p.name_en,...aliases];
 const englishWords=normalizeSearchText(names.join(' ')).split(/[^a-z]+/u).join(' ');
 const regions=Object.entries(REGION_NAMES).flatMap(([region,labels])=>(' '+englishWords+' ').includes(' '+region.toLowerCase()+' ')?labels:[]);
 const indiaCostumes=names.some(name=>/\bsaree\b|\bkurta\b|紗麗|庫爾塔/i.test(name??''))?['サリー','クルタ','사리','쿠르타']:[];
 const colors=names.some(name=>/festival of colors|色彩節|灑紅節/i.test(name??''))?['ホーリー祭','色の祭典','홀리 축제']:[];
 const fields=[...names,p.sku,...tags,...localNames,...localProductNames(p),...regions,...indiaCostumes,...colors];
 return searchVariants(term).some(q=>matchesPreciseProductSearch(p,q,fields));
}
export function inquiryText(products,cart,note='',locale='zh'){
 const lines=[tr('Wu Jacky Pokémon GO 購物清單','Wu Jacky Pokémon GO — '+t('購物車',locale),locale),tr('（此購物清單不代表訂單成立）','(This cart list is not a confirmed order.)',locale),''];let total=0,unknown=false;
 for(const item of cart){const p=products.find(p=>p.id===item.id);if(!p)continue;lines.push(`${productName(p,locale)}${locale!=='zh'&&productName(p,locale)!==p.name?'（'+p.name+'）':''} × ${item.qty}｜${p.price==null?t('請洽詢',locale):'NT$ '+(p.price*item.qty).toLocaleString('zh-TW')}${p.status==='sold_out'?'｜'+t('已售罄，請確認能否補貨',locale):''}`);if(p.price==null)unknown=true;else total+=p.price*item.qty}
 lines.push(t('公開價格小計：',locale)+'NT$ '+total.toLocaleString('zh-TW')+(unknown?t('（不含詢價商品）',locale):''));if(note.trim())lines.push(tr('備註：','Notes: ',locale)+note.trim());lines.push(tr('請協助確認供貨、最終價格及交付方式。','Please confirm availability, final prices and delivery.',locale));return lines.join('\n');
}
// Public copy of the catalog published with the site each day. Used only when Supabase cannot answer
// (for example a quota restriction returning HTTP 402), so customers still see products and prices.
export const CATALOG_SNAPSHOT_URL='data/catalog-snapshot.json';
const validCatalogRows=rows=>Array.isArray(rows)&&rows.every(p=>p&&typeof p.id==='string'&&typeof p.name==='string'&&Array.isArray(p.aliases)&&Array.isArray(p.tags)&&Array.isArray(p.images));
// 未定價（Jacky 第九階段決策 6）：價格不是正整數（沒填、0、負數、小數）一律當「請洽詢」，不能直接結帳、不會被當成免費。
// 資料庫的 price_is_inquiry 已會給 null；這裡再擋一次，避免售價 0 被顯示成 NT$0 或加進結帳。
export const listedPrice=v=>Number.isSafeInteger(v)&&v>0?v:null;
export const withListedPrices=rows=>rows.map(p=>p&&typeof p==='object'&&p.price!==listedPrice(p.price)?{...p,price:listedPrice(p.price)}:p);
// 資料庫這麼久沒有任何回應，就先給備份（onBackup）；之後讀到最新資料照樣回傳。
export const BACKUP_WAIT_MS=3500;
const usableBackup=d=>!!d&&validCatalogRows(d.products)&&d.products.length>0&&typeof d.generated_at==='string';
const backupOf=d=>({products:withListedPrices(d.products),snapshotAt:typeof d.checked_at==='string'&&!Number.isNaN(Date.parse(d.checked_at))?d.checked_at:d.generated_at});
// onFirst(rows)：第一批最新商品先到，其餘還在讀。onBackup({products,snapshotAt})：先看備份，不能下單。兩個都不是最後結果。
export async function loadCatalogWithFallback(fetcher=fetch,{onFirst,onBackup,waitMs=BACKUP_WAIT_MS}={}){
 let file=null,quiet=false,ended=false,shown=false,timer=null;
 const offer=()=>{if(quiet&&!ended&&!shown&&onBackup&&usableBackup(file)){shown=true;onBackup(backupOf(file))}};
 const alive=()=>{clearTimeout(timer);quiet=false;if(!ended&&onBackup)timer=setTimeout(()=>{quiet=true;offer()},waitMs)};
 alive();
 try{const r=await loadCatalogWithFallbackRaw(fetcher,{onLive:alive,onFile:d=>{file=d;offer()},onFirst:rows=>{if(!shown)onFirst?.(withListedPrices(rows))}});return {...r,products:withListedPrices(r.products)}}
 finally{ended=true;clearTimeout(timer)}
}
async function loadCatalogWithFallbackRaw(fetcher,{onLive,onFile,onFirst}){
 // Snapshot first when it is provably current (same fingerprint as Supabase now): normal mode, no backup banner.
 const first=await readSnapshot(CATALOG_SNAPSHOT_URL,'catalog',fetcher,{onLive,onFile});
 const current=first.current&&first.data;
 if(current&&validCatalogRows(current.products)&&current.products.length)return {products:current.products,snapshotAt:null,source:'snapshot'};
 try{return {products:await loadPublicCatalog(fetcher,{expected:first.data?.products?.length,onFirst,onPage:onLive}),snapshotAt:null}}
 catch(error){
  // Reuse a readable backup. Retry transient failures once, respecting server limits.
  let data=first.data;
  if(!data){
   if(first.retryMs>3000)throw error;
   if(first.retryMs)await new Promise(resolve=>setTimeout(resolve,first.retryMs));
   try{const r=await fetcher(CATALOG_SNAPSHOT_URL,{cache:'no-cache',signal:AbortSignal.timeout(15000)});if(r.ok)data=await r.json()}catch{}
  }
  if(!usableBackup(data))throw error;
  return backupOf(data);
 }
}
// Checkout: the snapshot only when it is provably current (same fingerprint as Supabase now), otherwise live data.
// No out-of-date backup here — checkout shows stock and prices the buyer is about to pay for.
export async function loadCurrentCatalog(fetcher=fetch){return withListedPrices(await loadCurrentCatalogRaw(fetcher))}
async function loadCurrentCatalogRaw(fetcher=fetch){
 const {data,current:fresh}=await readSnapshot(CATALOG_SNAPSHOT_URL,'catalog',fetcher),current=fresh?data:null;
 if(current&&validCatalogRows(current.products)&&current.products.length)return current.products;
 return loadPublicCatalog(fetcher,{expected:data?.products?.length});
}
const CATALOG_PAGE=100;
async function catalogPage(fetcher,offset){const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),15000);try{const response=await fetcher(SUPABASE_URL+'/rest/v1/rpc/storefront_catalog',{method:'POST',headers:{apikey:SUPABASE_PUBLISHABLE_KEY,'Content-Type':'application/json'},body:JSON.stringify({p_offset:offset,p_limit:CATALOG_PAGE}),signal:controller.signal});if(!response.ok)throw Error('商品資料暫時無法讀取。');const batch=await response.json();if(!Array.isArray(batch)||batch.some(p=>!p||typeof p.id!=='string'||typeof p.name!=='string'||!Array.isArray(p.aliases)||!Array.isArray(p.tags)||!Array.isArray(p.images)))throw Error('商品資料格式無效。');return batch}finally{clearTimeout(timer)}}
// expected：備份裡有幾件，用來估還要讀幾批，第一批之後一起讀。估少了就接著讀，不滿一批就是最後一批。
export async function loadPublicCatalog(fetcher=fetch,{expected=0,onFirst,onPage}={}){
 const rows=await catalogPage(fetcher,0);onPage?.();if(rows.length<CATALOG_PAGE)return rows;onFirst?.([...rows]);
 for(let next=CATALOG_PAGE;next<=20000;){
  const count=Math.min(10,Math.max(1,Math.ceil((expected-next)/CATALOG_PAGE)||1));
  const batches=await Promise.all(Array.from({length:count},(_,i)=>catalogPage(fetcher,next+i*CATALOG_PAGE).then(b=>{onPage?.();return b})));
  for(const batch of batches){rows.push(...batch);if(batch.length<CATALOG_PAGE)return rows}
  if(rows.length>=20000)throw Error('商品資料超過可載入上限。');next+=count*CATALOG_PAGE}
 return rows}

// Newest first by first publication time; rows without one go last. Sorts in place.
export function sortByFirstPublication(products){
 const publishedAt=product=>Date.parse(product.first_published_at)||-Infinity;
 return products.sort((a,b)=>publishedAt(b)-publishedAt(a));
}
