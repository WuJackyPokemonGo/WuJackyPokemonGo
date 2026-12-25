export const PAGE_SIZE=24;
export const inStock=p=>['available','low_stock'].includes(p.status)&&Number.isInteger(p.stock_quantity)&&p.stock_quantity>0;
export function matchesOffer(p,{onlyStock,min,max}){
 if(onlyStock&&!inStock(p))return false;
 if(min===''&&max==='')return true;
 return Number.isFinite(p.price)&&(min===''||p.price>=Number(min))&&(max===''||p.price<=Number(max));
}
export function contactAction(p){
 if(p.status==='coming_soon')return null;
 if(p.status==='sold_out'||p.stock_quantity===0)return 'LINE 詢問補貨';
 if(p.status==='inquiry_only'||p.price==null||!Number.isInteger(p.stock_quantity))return 'LINE 詢問';
 return null;
}
// 最低價填得比最高價高：不會有任何商品符合，直接說明是價格填反。
export function pricesReversed({min='',max=''}={}){return String(min).trim()!==''&&String(max).trim()!==''&&Number(min)>Number(max)}
