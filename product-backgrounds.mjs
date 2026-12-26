import {PRODUCT_BACKGROUNDS_URL} from './background-data.mjs';
import {mergeBackgroundOverrides,loadPublicBackgroundOverrides} from './backgrounds-admin-service.mjs';
// Reverse lookup: which visible atlas backgrounds link to a product.
export function backgroundsForProduct(records,productId){
 if(!Array.isArray(records)||!productId)return [];
 return records.filter(r=>r&&r.is_visible!==false&&(r.related_product_ids??[]).includes(productId)).map(r=>({id:r.background_id,name_zh:r.name_zh||r.name_en||r.background_id,name_en:r.name_en||r.name_zh||r.background_id,image:safeImage(r.image_source)})).sort((a,b)=>a.id.localeCompare(b.id));
}
let pending=null;
// 商品頁只需要「哪個背景配哪些商品」，讀小對照檔（每個背景都在，後台之後才連的商品也對得到）。
export function loadBackgroundRecords(fetcher=fetch){
 if(!pending)pending=(async()=>{const r=await fetcher(PRODUCT_BACKGROUNDS_URL,{signal:AbortSignal.timeout(15000)});if(!r.ok)throw Error('catalog unavailable');const data=await r.json();if(!Array.isArray(data.records))throw Error('invalid catalog');let overrides={};try{overrides=await loadPublicBackgroundOverrides(fetcher)}catch{}return mergeBackgroundOverrides(data.records,overrides,{redirects:data.redirects||{}})})().catch(e=>{pending=null;throw e});
 return pending;
}
function safeImage(u){try{const x=new URL(u);return x.protocol==='https:'&&!x.username&&!x.password&&/\.(jpe?g|png|webp)$/i.test(x.pathname)?x.href:''}catch{return ''}}
