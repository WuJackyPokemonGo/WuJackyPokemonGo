import {productShareIds} from './product-share-ids.mjs';
import {supportedLocales} from './storefront-locale.mjs';

// Share only the product identity and selected language, never unrelated URL parameters.
export function productLink(currentURL,id,locale='zh'){
 const url=new URL(currentURL);
 url.search='';url.hash='';
 url.searchParams.set('product',id);
 url.searchParams.set('lang',supportedLocales.includes(locale)?locale:'zh');
 return url.href;
}

// Short share link: /p/<first 8 of the ID>, no language, so the recipient's phone language decides.
export function productShareLink(currentURL,id,locale='zh'){
 if(!productShareIds.has(id))return productLink(currentURL,id,locale);
 return new URL('p/'+id.slice(0,8),currentURL).href;
}
