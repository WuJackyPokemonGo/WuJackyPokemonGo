// Groups products of the same series so the storefront lists them together (Jacky, 2026-12-04).
// One rule set is shared by the admin sort tool and the one-off production reorder script.
// A keyword found in the Chinese name names the series; otherwise the Pokémon name (before "-", "（" or "*") does.
export const SERIES_KEYWORDS=[
 ['紫黑','紫黑極巨化'],
 ['曠野地帶2026全球','曠野地帶2026全球'],
 ['曠野週2026','曠野週2026'],
 ['2026曠野色背','2026曠野色背'],
 ['遠古復甦','遠古復甦'],
 ['寶可夢之夜倫敦','寶可夢之夜倫敦'],
 ['寶可夢之夜洛杉磯','寶可夢之夜洛杉磯'],
 ['亡靈節','墨西哥亡靈節'],
 ['萬聖節','萬聖節'],
 ['女巫帽','萬聖節'],
 ['十週年紀念全球調查','超夢十週年全球調查'],
 ['地平線','地平線'],
 ['Mega背景','Mega背景'],
 ['ESA世界太空週','ESA世界太空週'],
 ['維羅博士助手','維羅博士助手'],
 ['公路之旅','公路之旅'],
 ['印度光之祭典','印度'],
 ['印度色彩節','印度'],
 ['世界錦標賽舊金山','世界錦標賽舊金山'],
 ['水墨背景','烈空坐水墨'],
 ['平昌冬季慶典','平昌冬季慶典'],
 ['汝矣島櫻花節','汝矣島櫻花節'],
 ['台北花伴野餐','台北花伴野餐'],
 ['時裝週','時裝週'],
 ['ANA飛機色背','ANA飛機色背'],
 ['PokéXciting','PokéXciting'],
 ['組合包','組合包'],
 ['集章','集章'],
 ['月光','皮皮月光']
];
// 2026-12-31 改用官方名稱的背景：排序時一律換回舊名再比，商品改名前後的順序完全相同。
const sortName=name=>String(name??'').replace(/Champions\s*聯名色背/g,'冠軍色背').replace(/昔日殘影/g,'遠古復甦');
const SET_WORDS=/套組|一套|組合|\d+款/;
export function seriesKey(name){
 const text=sortName(name).trim();
 for(const [word,key] of SERIES_KEYWORDS)if(text.includes(word))return key;
 const head=text.split(/[-－（(*＊]/)[0].trim();
 return head||text||'其他';
}
const time=value=>{const t=Date.parse(value??'');return Number.isFinite(t)?t:0};
const rankOf=value=>Number.isInteger(value)&&value>0?value:Number.MAX_SAFE_INTEGER;
// Within a series: sets first, then Pokédex number, then name, then SKU.
export function compareInSeries(a,b){
 const setA=SET_WORDS.test(a.name_zh??'')?0:1,setB=SET_WORDS.test(b.name_zh??'')?0:1;
 return setA-setB||(a.pokedex_number??99999)-(b.pokedex_number??99999)||sortName(a.name_zh).localeCompare(sortName(b.name_zh),'zh-Hant')||String(a.sku??'').localeCompare(String(b.sku??''));
}
// Automatic order: series with a featured (hot_rank) product first, by their best rank;
// then the remaining series, newest first (latest first publication in the series).
export function groupProducts(products){
 const groups=new Map();
 for(const product of products){const key=seriesKey(product.name_zh);if(!groups.has(key))groups.set(key,{key,items:[]});groups.get(key).items.push(product)}
 const list=[...groups.values()];
 for(const group of list){
  group.items.sort(compareInSeries);
  group.rank=Math.min(...group.items.map(p=>rankOf(p.hot_rank)));
  group.newest=Math.max(...group.items.map(p=>time(p.first_published_at)||time(p.created_at)));
 }
 return list.sort((a,b)=>a.rank-b.rank||b.newest-a.newest||a.key.localeCompare(b.key,'zh-Hant'));
}
export function autoOrder(products){return groupProducts(products).flatMap(group=>group.items)}
export const SORT_STEP=10;
export function sortPayload(products){
 const ids=products.map(p=>p.id);if(new Set(ids).size!==ids.length)throw Error('排序清單有重複商品，請重新載入。');
 return ids;
}
// Champion Background products keep their place after selling out (Jacky, 2026-12-08); Batik Shirt Pikachu too (Jacky, 2026-12-10); others drop to the end.
export const KEEP_PLACE_WHEN_SOLD_OUT=/冠軍色背|野外紋樣襯衫/;
export const keepsPlaceWhenSoldOut=p=>KEEP_PLACE_WHEN_SOLD_OUT.test(sortName(p?.name_zh??p?.name));
export const movesToEndWhenSoldOut=p=>p?.status==='sold_out'&&!keepsPlaceWhenSoldOut(p);
// Storefront "推薦排序" (Jacky, 2026-12-04): exactly the admin order (manual_sort_order), sold-out products last
// (except those that keep their place, see above).
export function sortStorefrontManual(list){
 const out=[...list.filter(p=>!movesToEndWhenSoldOut(p)),...list.filter(movesToEndWhenSoldOut)];
 list.splice(0,list.length,...out);return list;
}
// New products need no order number (Jacky, 2026-12-04): they start just above the current first product
// (the sort tool saves in steps of 10, so about nine new products fit before ties), then get moved in 商品排序.
export function newProductSortOrder(products){
 const values=(products??[]).map(p=>p.manual_sort_order).filter(Number.isInteger);
 return values.length?Math.max(0,Math.min(...values)-1):0;
}
