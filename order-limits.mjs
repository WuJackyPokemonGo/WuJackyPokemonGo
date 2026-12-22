// 第十階段 P0-3：一筆訂單的件數上限。
// 真正的上限是資料庫自助結帳設定 max_units（預設 20，後台「每單最多件數」可改 1–99）。
// 算法：這筆訂單所有商品的「數量加總」（同一商品 3 件＋另一商品 2 件＝5 件）；不是單一商品數量、不是幾種商品、
// 也不是組合包裡的寶可夢隻數或交付帳號數。下單時資料庫用同一規則拒絕（self-checkout.sql：units>max_units）。
// 前台讀同一個設定；讀不到或格式不對才用 20，讓前台不會比資料庫寬鬆太多。
export const DEFAULT_MAX_UNITS=20;
export function maxUnitsFrom(config){const v=Number(config?.max_units);return Number.isInteger(v)&&v>=1&&v<=99?v:DEFAULT_MAX_UNITS}
export const orderUnits=items=>(items??[]).reduce((n,i)=>n+(Number.isInteger(i?.qty)&&i.qty>0?i.qty:0),0);
export const overUnitLimit=(items,max)=>orderUnits(items)>max;
