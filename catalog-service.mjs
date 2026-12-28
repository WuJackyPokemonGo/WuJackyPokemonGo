import {tagsFor} from './storefront-service.mjs';
import {parsePokedexNumbers,storedPokedexNumbers} from './pokedex-numbers.mjs';
import {catalogAssetPath} from './catalog-assets.mjs';
import {productPayload} from './cloud-admin-service.mjs';
import {imageType} from './image-upload.mjs';
export const BUCKET='product-images';
const checked=({data,error})=>{if(error)throw error;return data};
export function catalogPayload(values){
 const base=productPayload(values),numbers=parsePokedexNumbers('pokedex_numbers' in values?values.pokedex_numbers:values.pokedex_number);
 const integer=(name,def,min=0)=>{const raw=String(values[name]??'').trim();if(raw==='')return def;if(!/^\d+$/.test(raw)||!Number.isSafeInteger(Number(raw))||Number(raw)<min||Number(raw)>2147483647)throw Error('圖鑑編號、排序與門檻請填有效整數。');return Number(raw)};
 const aliases=Array.isArray(values.aliases)?values.aliases:String(values.aliases??'').split(/[,，\n]/);
 const clean=[...new Set(aliases.map(x=>String(x).trim()).filter(Boolean))];if(clean.length>100||clean.some(x=>x.length>100))throw Error('搜尋別名最多 100 個，每個最多 100 字。');
 const first=String(values.first_stocked_at??'').trim();if(first&&!/^\d{4}-\d{2}-\d{2}$/.test(first))throw Error('請選擇有效的首次入庫日期。');
 if(first&&(!Number.isFinite(Date.parse(first))||new Date(first).toISOString().slice(0,10)!==first))throw Error('請選擇有效的首次入庫日期。');
 return {...base,is_live:values.is_live===true||values.is_live==='on',aliases:clean,pokedex_number:numbers[0]??null,pokedex_numbers:numbers,manual_sort_order:integer('manual_sort_order',0),low_stock_threshold:integer('low_stock_threshold',3),first_stocked_at:first?first+'T00:00:00+08:00':null};
}
export function createCatalogService(client){
 const media=()=>client.storage.from(BUCKET),attempts=new Map();
 async function publishThumbnail(image){
  if(image.public_path)return image.public_path;
  if(!image.thumbnail_path||!image.thumbnail_path.startsWith(image.product_id+'/')||!/^[0-9a-f-]{36}\/[0-9a-f-]{36}-thumb\.(webp|png)$/i.test(image.thumbnail_path))throw Error('這張圖片缺少可公開的縮圖，請重新上傳圖片。');
  const blob=checked(await media().download(image.thumbnail_path));
  const type=imageType(new Uint8Array(await blob.slice(0,12).arrayBuffer()));if(!['image/webp','image/png'].includes(type.mime)||!image.thumbnail_path.endsWith('-thumb.'+type.extension)||blob.size>2*1024*1024)throw Error('縮圖格式或大小不符，請重新上傳圖片。');
  const response=await client.storage.from('storefront-thumbnails').upload(image.thumbnail_path,blob,{contentType:type.mime,upsert:false});
  if(response.error&&!['409','Duplicate'].includes(String(response.error.statusCode??response.error.error)))throw response.error;
  checked(await client.from('product_images').update({public_path:image.thumbnail_path}).eq('id',image.id).select('id').single());
  return image.thumbnail_path;
 }
 async function publishImages(productId){
  const images=checked(await client.from('product_images').select('id,product_id,thumbnail_path,public_path').eq('product_id',productId).eq('is_approved',true));
  for(const image of images)await publishThumbnail(image);
 }

 async function pageAll(table,selection,order='id'){
  const rows=[];for(let offset=0;;offset+=200){const batch=checked(await client.from(table).select(selection).order(order).order('id').range(offset,offset+199));rows.push(...batch);if(batch.length<200)break;if(rows.length>=20000)throw Error('資料超過本次載入上限，請縮小範圍。')}return rows;
 }
 return {
  list:()=>pageAll('products','id,sku,name_zh,name_en,is_live,aliases,pokedex_number,pokedex_numbers,description_public,public_price_twd,price_is_inquiry,publication_status,supply_status,manual_sort_order,low_stock_threshold,first_stocked_at,created_at,updated_at,inventory_balances(quantity_on_hand),inventory_valuations(unit_cost_twd,updated_at),category_assignments(category_id),product_images(id,storage_path,thumbnail_path,public_path,alt_text,sort_order,is_approved)','manual_sort_order'),
  categories:()=>pageAll('product_categories','id,name,sort_order','sort_order'),
  async addCategory(name){name=name.trim();if(!name||name.length>60)throw Error('分類名稱請填 1～60 個字。');return checked(await client.from('product_categories').insert({name}).select('id,name,sort_order').single())},
  async save(values,existing,ids){const payload=catalogPayload(values);if(payload.is_live&&existing)await publishImages(existing.id);return checked(await client.rpc('admin_save_catalog_product',{p_id:existing?.id??null,p_expected_updated_at:existing?.updated_at??null,p_values:payload,p_category_ids:[...new Set(ids)]}))},
  async history(productId){return checked(await client.from('inventory_movements').select('id,quantity_delta,quantity_before,quantity_after,reason,created_at').eq('product_id',productId).order('created_at',{ascending:false}).limit(50))},
  async preview(){return pageAll('catalog_preview','*','manual_sort_order')},
  async signed(path){const asset=catalogAssetPath(path);if(asset)return asset;return checked(await media().createSignedUrl(path,300)).signedUrl},
  // key＝同一張圖片的識別（檔案內容）。沒收到回應時，同一個商品用同一個 key 再按一次，會沿用同一個圖片編號，不會多出一張。
  async addImage(productId,{original,thumbnail,extension,alt,key=null}){
   const thumbnailType=imageType(new Uint8Array(await thumbnail.slice(0,12).arrayBuffer()));if(!['image/webp','image/png'].includes(thumbnailType.mime)||thumbnail.size>2*1024*1024)throw Error('縮圖格式或大小不符，請重新上傳圖片。');
   const attemptKey=key===null?null:`${productId}/${key}`,earlier=attempts.get(attemptKey),attempt=earlier??{id:crypto.randomUUID(),original,thumbnail,extension,mime:thumbnailType.mime,type:thumbnailType.extension};
   if(attemptKey)attempts.set(attemptKey,attempt);
   const {id}=attempt,thumb=`${productId}/${id}-thumb.${attempt.type}`,path=attempt.original?`${productId}/${id}-original.${attempt.extension}`:thumb;
   const done=row=>{attempts.delete(attemptKey);return row},saved=async()=>checked(await client.from('product_images').select('id').eq('id',id).maybeSingle());
   if(earlier){const row=await saved();if(row)return done({...row,already:true})}
   // 重試時檔案可能上次就存好了：同一個路徑只會是同一次操作的檔案，直接沿用。
   const store=async(to,blob,type)=>{const {error}=await media().upload(to,blob,{contentType:type,upsert:false});if(error&&!(earlier&&[error.statusCode,error.error,error.code].some(c=>['409','Duplicate'].includes(String(c)))))throw error};
   // Without a separate original (the normal case now), the light copy is stored once and used as both.
   if(attempt.original)await store(path,attempt.original,attempt.original.type);
   await store(thumb,attempt.thumbnail,attempt.mime);
   // Retain uploaded objects if metadata write fails: recovery is safer than deleting an uncertain result.
   const {data,error}=await client.from('product_images').insert({id,product_id:productId,storage_path:path,thumbnail_path:thumb,alt_text:alt,sort_order:0,is_approved:false}).select('id').single();
   if(error){if(error.code==='23505'&&earlier){const row=await saved();if(row)return done({...row,already:true})}throw error}
   return done(data);
  },
  async updateImage(id,values){if(!Number.isInteger(values.sort_order)||values.sort_order<0||values.sort_order>2147483647||String(values.alt_text).length>200)throw Error('圖片順序或說明無效。');if(values.is_approved){const image=checked(await client.from('product_images').select('id,product_id,thumbnail_path,public_path,products(is_live)').eq('id',id).single());if(image.products?.is_live)await publishThumbnail(image)}if(!Number.isInteger(values.sort_order)||values.sort_order<0||values.sort_order>2147483647||String(values.alt_text).length>200)throw Error('圖片順序或說明無效。');return checked(await client.from('product_images').update({sort_order:values.sort_order,alt_text:values.alt_text,is_approved:Boolean(values.is_approved)}).eq('id',id).select('id').single())}
 };
}
export function publicProduct(row){
 return {id:row.id,sku:row.sku,name:row.name_zh,name_en:row.name_en,aliases:row.aliases??[],dex:row.pokedex_number,dex_numbers:storedPokedexNumbers(row),tags:tagsFor(row),description:row.description_public,price:row.price_is_inquiry?null:row.public_price_twd,status:row.supply_status,images:row.images??[]};
}

export function sortCatalogProducts(products, order='default') {
 const rows=[...products];
 const byName=(a,b)=>String(a.name_zh??'').localeCompare(String(b.name_zh??''),'zh-Hant')||String(a.id).localeCompare(String(b.id));
 if(order==='name')return rows.sort(byName);
 if(order==='newest'){
  const stocked=p=>Date.parse(p.first_stocked_at)||0;
  return rows.sort((a,b)=>stocked(b)-stocked(a)||(Date.parse(b.created_at)||0)-(Date.parse(a.created_at)||0)||byName(a,b));
 }
 if(order==='sku_asc'||order==='sku_desc'){
  // 只有 WJ-數字 算商品編號；沒有編號或其他格式一律排最後（升冪降冪都一樣），再依名稱
  const direction=order==='sku_asc'?1:-1;
  return rows.sort((a,b)=>{const x=skuNumber(a.sku),y=skuNumber(b.sku);if(x===null&&y===null)return byName(a,b);if(x===null)return 1;if(y===null)return -1;return direction*(x-y)||byName(a,b)});
 }
 return rows;
}
// 'WJ-0187' → 187；不是 WJ-數字 → null
export function skuNumber(sku){const m=/^WJ-(\d+)$/i.exec(String(sku??'').trim());return m?Number(m[1]):null}
// 後台商品搜尋。純數字或 WJ 開頭（187、wj187、WJ-187、wj 0187）視為編號搜尋：
//  - 「商品編號」組：WJ 數字完全相等（WJ-1870 不算 187）
//  - 「圖鑑號」組：只有純數字時才找，圖鑑號完全相等，已在商品編號組的不重複
//  名稱、別名裡含有該數字（例如 2187）不算。
// 其他文字：比對編號、中英文名稱、別名、圖鑑號；沒有編號的商品只在文字真的相符時出現。
// 回傳 {numeric, groups:[{key,label,rows}]}，每組各自依 order 排序。
export function searchCatalogProducts(products,termRaw='',{status='',order='default'}={}){
 const term=String(termRaw).trim().toLocaleLowerCase(),pool=products.filter(p=>!status||p.publication_status===status);
 const numeric=/^(wj[-\s]?)?(\d{1,6})$/i.exec(term);
 if(!term)return {numeric:false,groups:[{key:'all',label:'',rows:sortCatalogProducts(pool,order)}]};
 if(numeric){const n=Number(numeric[2]),sku=pool.filter(p=>skuNumber(p.sku)===n),seen=new Set(sku.map(p=>p.id));
  const dex=numeric[1]?[]:pool.filter(p=>!seen.has(p.id)&&storedPokedexNumbers(p).map(Number).includes(n));
  return {numeric:true,groups:[{key:'sku',label:'商品編號',rows:sortCatalogProducts(sku,order)},{key:'dex',label:'圖鑑號',rows:sortCatalogProducts(dex,order)}]}}
 const text=p=>[p.sku,p.name_zh,p.name_en,...storedPokedexNumbers(p),...(p.aliases??[])].filter(v=>v!==null&&v!==undefined&&v!=='').join(' ').toLocaleLowerCase();
 return {numeric:false,groups:[{key:'all',label:'',rows:sortCatalogProducts(pool.filter(p=>text(p).includes(term)),order)}]};
}
