import {matchesSearchText,normalizeSearchText} from './search-text.mjs';
import {REGION_NAMES} from './region-names.mjs';
import {catalogAssetPath} from './catalog-assets.mjs';
import {allLocalPokemonNames} from './pokemon-names.mjs';
import {OPTIMIZED_THUMBNAILS} from './thumbnail-manifest.mjs';
import {tr,t,productName,supportedLocales} from './storefront-locale.mjs';
import {SUPABASE_URL,SUPABASE_PUBLISHABLE_KEY} from './site-config.mjs';
import {matchingSnapshot} from './snapshot-version.mjs';
export const PUBLIC_STORAGE=SUPABASE_URL+'/storage/v1/object/public/storefront-thumbnails/';
export function publicStockFields(supply,quantity,threshold=3){
 const known=Number.isInteger(quantity)&&quantity>=0&&quantity<=2147483647;
 const stock_quantity=known&&['available','low_stock','sold_out'].includes(supply)?quantity:null;
 const is_low_stock=stock_quantity>0&&['available','low_stock'].includes(supply)&&(supply==='low_stock'||stock_quantity<=threshold);
 const status=stock_quantity===0&&['available','low_stock'].includes(supply)?'sold_out':is_low_stock?'low_stock':supply;
 return {status,stock_quantity,is_low_stock};
}
export function stockLabel(p,locale='zh'){
 if(p.status==='coming_soon')return {text:tr('即將推出','Coming soon',locale),tone:'pending'};
 if(p.status==='inquiry_only')return {text:tr('詢問供貨','Ask about availability',locale),tone:'pending'};
 if(p.status==='sold_out'||p.stock_quantity===0)return {text:tr('已售罄','Sold out',locale),tone:'sold'};
 const known=Number.isInteger(p.stock_quantity)&&p.stock_quantity>0&&p.stock_quantity<=2147483647;
 // Available items whose quantity is not public are in stock; only the count is withheld.
 if(!known)return {text:p.status==='low_stock'?tr('庫存偏低','Low stock',locale):tr('數量請洽詢','Ask for quantity',locale),tone:p.status==='low_stock'?'low':'normal'};
 const low=p.is_low_stock||p.status==='low_stock'||p.stock_quantity<=2; // 1–2 left shows orange (Jacky 12/08)
 return {text:accountStockText(p.stock_quantity,low,locale),tone:low?'low':'normal'};
}
// 「庫存：8 個帳號」/ "In stock: 8 accounts". English, Spanish and Portuguese change for one account.
function accountStockText(n,low,locale){
 const count=n.toLocaleString(locale==='zh'?'zh-TW':locale);
 if(locale==='en')return low?(n===1?'1 account left':`${count} accounts left`):`In stock: ${count} ${n===1?'account':'accounts'}`;
 if(locale==='es')return low?(n===1?`Queda ${count} cuenta`:`Quedan ${count} cuentas`):`En stock: ${count} ${n===1?'cuenta':'cuentas'}`;
 if(locale==='pt')return low?(n===1?`Resta ${count} conta`:`Restam ${count} contas`):`Em estoque: ${count} ${n===1?'conta':'contas'}`;
 const zh=low?'剩餘 {n} 個帳號':'庫存：{n} 個帳號';
 const en=low?'{n} accounts left':'In stock: {n} accounts';
 return tr(zh,en,locale).replaceAll('{n}',count);
}
// Full photo for the detail view. Catalog files that have a light copy keep that copy for cards (imageURL) and the original here.
export function detailImageURL(path){const asset=catalogAssetPath(path);if(asset&&Object.hasOwn(OPTIMIZED_THUMBNAILS,asset))return asset;return imageURL(path)}
export const CATALOG_PAGE_SIZE=24;
export function catalogPage(list,shown=CATALOG_PAGE_SIZE){const n=Math.min(list.length,Math.max(0,shown|0));return {items:list.slice(0,n),hasMore:n<list.length}}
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
 if(/^#?\d+$/.test(term)){const number=Number(term.replace('#',''));return [p.dex,...(p.dex_numbers??[]),...aliases.filter(a=>/^#?\d+$/.test(String(a))).map(a=>String(a).replace('#',''))].some(n=>n!=null&&Number(n)===number)||normalizeSearchText(p.sku)===term}
 const tags=tagsFor(p).flatMap(tag=>supportedLocales.map(locale=>t(tag,locale)));
 const localNames=[...new Set([p.dex,...(p.dex_numbers??[])].filter(Boolean))].flatMap(allLocalPokemonNames);
 const names=[p.name,p.name_en,...aliases];
 const englishWords=normalizeSearchText(names.join(' ')).split(/[^a-z]+/u).join(' ');
 const regions=Object.entries(REGION_NAMES).flatMap(([region,labels])=>(' '+englishWords+' ').includes(' '+region.toLowerCase()+' ')?labels:[]);
 const indiaCostumes=names.some(name=>/\bsaree\b|\bkurta\b|紗麗|庫爾塔/i.test(name??''))?['サリー','クルタ','사리','쿠르타']:[];
 const colors=names.some(name=>/festival of colors|色彩節|灑紅節/i.test(name??''))?['ホーリー祭','色の祭典','홀리 축제']:[];
 return matchesSearchText([...names,p.sku,...tags,...localNames,...regions,...indiaCostumes,...colors],term);
}
export function inquiryText(products,cart,note='',locale='zh'){
 const lines=[tr('Wu Jacky Pokémon GO 購物清單','Wu Jacky Pokémon GO — '+t('購物車',locale),locale),tr('（此購物清單不代表訂單成立）','(This cart list is not a confirmed order.)',locale),''];let total=0,unknown=false;
 for(const item of cart){const p=products.find(p=>p.id===item.id);if(!p)continue;lines.push(`${productName(p,locale)}${locale!=='zh'&&productName(p,locale)!==p.name?'（'+p.name+'）':''} × ${item.qty}｜${p.price==null?t('私訊詢價',locale):'NT$ '+(p.price*item.qty).toLocaleString('zh-TW')}${p.status==='sold_out'?'｜'+t('已售罄，請確認能否補貨',locale):''}`);if(p.price==null)unknown=true;else total+=p.price*item.qty}
 lines.push(t('公開價格小計：',locale)+'NT$ '+total.toLocaleString('zh-TW')+(unknown?t('（不含詢價商品）',locale):''));if(note.trim())lines.push(tr('備註：','Notes: ',locale)+note.trim());lines.push(tr('請協助確認供貨、最終價格及交付方式。','Please confirm availability, final prices and delivery.',locale));return lines.join('\n');
}
// Public copy of the catalog published with the site each day. Used only when Supabase cannot answer
// (for example a quota restriction returning HTTP 402), so customers still see products and prices.
export const CATALOG_SNAPSHOT_URL='data/catalog-snapshot.json';
const validCatalogRows=rows=>Array.isArray(rows)&&rows.every(p=>p&&typeof p.id==='string'&&typeof p.name==='string'&&Array.isArray(p.aliases)&&Array.isArray(p.tags)&&Array.isArray(p.images));
export async function loadCatalogWithFallback(fetcher=fetch){
 // Snapshot first when it is provably current (same fingerprint as Supabase now): normal mode, no backup banner.
 const current=await matchingSnapshot(CATALOG_SNAPSHOT_URL,'catalog',fetcher);
 if(current&&validCatalogRows(current.products)&&current.products.length)return {products:current.products,snapshotAt:null,source:'snapshot'};
 try{return {products:await loadPublicCatalog(fetcher),snapshotAt:null}}
 catch(error){
  let data=null;try{const r=await fetcher(CATALOG_SNAPSHOT_URL,{cache:'no-cache',signal:AbortSignal.timeout(15000)});if(r.ok)data=await r.json()}catch{}
  if(!data||!validCatalogRows(data.products)||!data.products.length||typeof data.generated_at!=='string')throw error;
  return {products:data.products,snapshotAt:typeof data.checked_at==='string'&&!Number.isNaN(Date.parse(data.checked_at))?data.checked_at:data.generated_at};
 }
}
// Checkout: the snapshot only when it is provably current (same fingerprint as Supabase now), otherwise live data.
// No out-of-date backup here — checkout shows stock and prices the buyer is about to pay for.
export async function loadCurrentCatalog(fetcher=fetch){
 const current=await matchingSnapshot(CATALOG_SNAPSHOT_URL,'catalog',fetcher);
 if(current&&validCatalogRows(current.products)&&current.products.length)return current.products;
 return loadPublicCatalog(fetcher);
}
export async function loadPublicCatalog(fetcher=fetch){const rows=[];for(let offset=0;offset<=20000;offset+=100){const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),15000);try{const response=await fetcher(SUPABASE_URL+'/rest/v1/rpc/storefront_catalog',{method:'POST',headers:{apikey:SUPABASE_PUBLISHABLE_KEY,'Content-Type':'application/json'},body:JSON.stringify({p_offset:offset,p_limit:100}),signal:controller.signal});if(!response.ok)throw Error('商品資料暫時無法讀取。');const batch=await response.json();if(!Array.isArray(batch)||batch.some(p=>!p||typeof p.id!=='string'||typeof p.name!=='string'||!Array.isArray(p.aliases)||!Array.isArray(p.tags)||!Array.isArray(p.images)))throw Error('商品資料格式無效。');rows.push(...batch);if(batch.length<100)return rows;if(rows.length>=20000)throw Error('商品資料超過可載入上限。')}finally{clearTimeout(timer)}}return rows}

// Newest first by first publication time; rows without one go last. Sorts in place.
export function sortByFirstPublication(products){
 const publishedAt=product=>Date.parse(product.first_published_at)||-Infinity;
 return products.sort((a,b)=>publishedAt(b)-publishedAt(a));
}
