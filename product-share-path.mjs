// Product share URL parsing and lookup. Used by short SKU links, 404 fallback and tests.
export const PRODUCT_SHARE_LOCALES=['zh','en','ja','ko','vi','th','id','es','pt'];
export const PRODUCT_SKU=/^WJ-\d{4,15}$/i;
export const PRODUCT_UUID=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
export const PRODUCT_SHORT_CODE=/^[0-9a-f]{8}$/i;

export function canonicalSku(sku){
 const value=String(sku??'').trim();
 return PRODUCT_SKU.test(value)?value.toUpperCase():'';
}

export function parseProductSharePath(pathname){
 let path=String(pathname??'');
 try{path=decodeURIComponent(path)}catch{}
 const match=/^\/p\/([^/]+?)(?:\.html)?\/?$/i.exec(path);
 if(!match)return null;
 const token=match[1].trim();
 if(!token||token==='.'||token==='..')return null;
 if(PRODUCT_SKU.test(token))return {kind:'sku',token,canonical:canonicalSku(token)};
 if(PRODUCT_UUID.test(token))return {kind:'uuid',token:token.toLowerCase(),canonical:token.toLowerCase()};
 if(PRODUCT_SHORT_CODE.test(token))return {kind:'short',token:token.toLowerCase(),canonical:token.toLowerCase()};
 return {kind:'unknown',token,canonical:token};
}

export function findProductByShareToken(products,token){
 const rows=Array.isArray(products)?products:[];
 const raw=String(token??'').trim();
 if(!raw)return null;
 const sku=canonicalSku(raw);
 if(sku)return rows.find(p=>canonicalSku(p?.sku)===sku)??null;
 const lower=raw.toLowerCase();
 if(PRODUCT_UUID.test(lower))return rows.find(p=>String(p?.id??'').toLowerCase()===lower)??null;
 if(PRODUCT_SHORT_CODE.test(lower)){
  const hits=rows.filter(p=>String(p?.id??'').toLowerCase().startsWith(lower));
  return hits.length===1?hits[0]:null;
 }
 return null;
}

export function shareLanguage(search){
 const lang=new URLSearchParams(search??'').get('lang');
 return PRODUCT_SHARE_LOCALES.includes(lang)?lang:null;
}

export function shopProductUrl(origin,productId,search=''){
 const url=new URL('/shop.html',origin);
 url.searchParams.set('product',productId);
 const lang=shareLanguage(search);
 if(lang&&lang!=='zh')url.searchParams.set('lang',lang);
 url.searchParams.set('src','share');
 return url;
}

export function canonicalSharePath(parsed,product){
 if(product?.sku&&canonicalSku(product.sku))return '/p/'+canonicalSku(product.sku);
 if(product?.id)return '/p/'+String(product.id).slice(0,8);
 if(parsed?.kind==='sku')return '/p/'+parsed.canonical;
 if(parsed?.kind==='uuid'||parsed?.kind==='short')return '/p/'+parsed.canonical;
 return null;
}

export function prettySharePath(pathname){
 return String(pathname??'').replace(/\/+$/,'').replace(/\.html$/i,'');
}

// Decide where a missing /p/* URL should go. `pageExists` is optional: when the
// canonical static page is already published, send the visitor there so LINE/OG
// keep the product preview; otherwise open the live shop product page.
export async function resolveMissingProductShare(href,products,{pageExists}={}){
 const url=new URL(href);
 const parsed=parseProductSharePath(url.pathname);
 if(!parsed||parsed.kind==='unknown')return null;
 const product=findProductByShareToken(products,parsed.token);
 if(!product)return {status:'missing',parsed};
 const canonical=canonicalSharePath(parsed,product);
 const current=prettySharePath(url.pathname);
 const search=url.search||'';
 const messyPath=current!==canonical||/\/$/.test(url.pathname)||/\.html$/i.test(url.pathname);
 if(canonical&&messyPath){
  if(!pageExists||await pageExists(canonical+'.html')||await pageExists(canonical)){
   return {status:'redirect',href:canonical+search,product,parsed};
  }
 }
 return {status:'redirect',href:shopProductUrl(url.origin,product.id,search).href,product,parsed};
}
