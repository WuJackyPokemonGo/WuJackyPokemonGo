// 商品目錄的 schema.org 標示（JSON-LD），部署打包時和「上架中商品清單」從同一份快照產生，不手動維護。
// 用 OfferCatalog（ItemList 的子類型）列出 Offer，不標成 Product：Google 的商品標示只支援專門介紹單一商品的頁面，
// 不支援商品清單頁；清單輪播也不含商品。所以這份標示是給搜尋引擎和 AI 讀懂內容，不會換到 Google 的商品版位。
// https://developers.google.com/search/docs/appearance/structured-data/product-snippet
// https://developers.google.com/search/docs/appearance/structured-data/carousel
// https://schema.org/OfferCatalog
// 庫存沒有即時查證，所以不寫 availability；沒有價格的不寫 price。
import {listedProducts,priceText,productHref} from '../all-products.mjs';
import {imageURL,listedPrice} from '../storefront-service.mjs';
export const SITE='https://wujacky.com/';
const OPEN='<script type="application/ld+json" id="catalogData">',CLOSE='</script>';
const offer=p=>{const path=p.images?.[0]?.path,image=path?imageURL(path):'';
 return {'@type':'Offer',name:p.name,...(p.name_en&&p.name_en!==p.name?{alternateName:p.name_en}:{}),url:new URL(productHref(p),SITE).href,
  ...(image?{image:new URL(image,SITE).href}:{}),...(listedPrice(p.price)?{price:p.price,priceCurrency:'TWD'}:{})}};
export function catalogData(snapshot){
 const rows=listedProducts(snapshot.products);
 return {'@context':'https://schema.org','@type':'OfferCatalog','@id':SITE+'shop.html#catalog',name:'Wu Jacky Pokémon GO 上架中商品清單',url:SITE+'shop.html',numberOfItems:rows.length,itemListElement:rows.map(offer)};
}
// 放在頁面最後，不擋畫面；「<」改寫成 \u003c，商品名稱不會提早結束 script。
export function injectCatalogData(html,snapshot){
 const at=html.lastIndexOf('</body>');if(at<0)throw Error('shop.html has no </body>');
 return html.slice(0,at)+OPEN+JSON.stringify(catalogData(snapshot)).replace(/</g,'\\u003c')+CLOSE+html.slice(at);
}
const unesc=v=>v.replace(/&(amp|lt|gt|quot|#39);/g,(_,k)=>({amp:'&',lt:'<',gt:'>',quot:'"','#39':"'"})[k]);
// 從成品頁面讀回標示，逐件和頁面上看得到的清單比對名稱、連結、價格。回傳問題清單，空陣列＝一致。
export function checkCatalogData(html){
 const parts=html.split(OPEN);if(parts.length!==2)return ['shop.html 應該剛好有一份商品標示'];
 let data;try{data=JSON.parse(parts[1].slice(0,parts[1].indexOf(CLOSE)))}catch{return ['商品標示不是有效的 JSON']}
 const problems=[],offers=data.itemListElement??[];
 const rows=[...html.matchAll(/<li(?: data-ask)?(?: data-pending)?><a href="(shop\.html\?product=[^"]+)" tabindex="-1">([^<]*)<\/a>[\s\S]*?<b>([^<]*)<\/b>/g)];
 if(data.numberOfItems!==rows.length||offers.length!==rows.length)problems.push(`標示 ${offers.length} 件，頁面清單 ${rows.length} 件`);
 const byUrl=new Map(offers.map(o=>[o.url,o]));
 for(const [,href,name,price] of rows){const o=byUrl.get(new URL(unesc(href),SITE).href);
  if(!o)problems.push(`標示缺少 ${unesc(name)}`);
  else if(o.name!==unesc(name)||priceText({price:o.price})!==price||('price' in o)!==(o.priceCurrency==='TWD'))problems.push(`${unesc(name)} 的名稱或價格與頁面清單不同`)}
 return problems;
}
