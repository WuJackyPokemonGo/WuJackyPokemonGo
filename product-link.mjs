import {productShareIds} from './product-share-ids.mjs';
import {productShareSkus} from './product-share-skus.mjs';
import {supportedLocales} from './storefront-locale.mjs';
import {canonicalSku} from './product-share-path.mjs';

function localeOf(locale){return supportedLocales.includes(locale)?locale:'zh'}
function withShareLanguage(url,locale){
 const lang=localeOf(locale);
 if(lang==='zh')url.searchParams.delete('lang');
 else url.searchParams.set('lang',lang);
 return url;
}

// Share only the product identity and selected language, never unrelated URL parameters.
// Chinese is the site default, so ?lang=zh is omitted.
export function productLink(currentURL,id,locale='zh'){
 const url=new URL(currentURL);
 url.search='';url.hash='';
 url.searchParams.set('product',id);
 return withShareLanguage(url,locale).href;
}

// Short share link: SKU when the product has one (/p/WJ-0005), otherwise the
// existing 8-character ID. Chinese links omit ?lang=zh; other languages keep ?lang=.
export function productShareLink(currentURL,id,locale='zh'){
 const sku=canonicalSku(productShareSkus.get(id));
 if(sku)return withShareLanguage(new URL('p/'+sku,currentURL),locale).href;
 if(!productShareIds.has(id))return productLink(currentURL,id,locale);
 return withShareLanguage(new URL('p/'+id.slice(0,8),currentURL),locale).href;
}
