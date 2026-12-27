import {itemState} from './checkout-service.mjs';
import {DEFAULT_MAX_UNITS} from './order-limits.mjs';
// 立即購買（B-CART，Jacky 12/17 定案）：只結這次選的商品和數量，原購物車完全不動。
// 選的資料放在這個分頁的 sessionStorage，結帳頁看到 ?buy=now 才讀；購物車（localStorage）不寫入、不合併。
export const BUY_NOW_KEY='wj_buy_now_v1';
export const BUY_NOW_URL='checkout.html?buy=now';
export const BUY_NOW_MAX_AGE=2*60*60*1000;
// 能不能立即購買：結帳要開放，而且「這個數量」都有庫存；庫存不夠就停下來，不改成其他數量或其他商品。
// 數量超過一筆訂單上限（max_units，見 order-limits.mjs）也停下來，不自動改數量。
// limitKnown=false：上限還沒從設定讀到，照樣停下來，但訊息不寫數字。
export function buyNowCheck(p,qty,checkoutOpen,maxUnits=DEFAULT_MAX_UNITS,limitKnown=true){
 if(!checkoutOpen)return {ok:false,reason:'closed'};
 if(!Number.isInteger(qty)||qty<1)return {ok:false,reason:'qty'};
 if(qty>maxUnits)return {ok:false,reason:'limit',max:limitKnown?maxUnits:null};
 const state=itemState(p,qty);
 return state==='ok'?{ok:true}:{ok:false,reason:state,stock:Number.isInteger(p?.stock_quantity)?p.stock_quantity:0};
}
// 回傳 [中文, 英文, 變數]，用 trf 套 {n}，其他 7 種語言在 storefront-translations.mjs。
export const BUY_NOW_STOP={
 short:['庫存只剩 {n} 件，已停止結帳。請把數量調到 {n} 件以內再按立即購買。','Only {n} left, so checkout was stopped. Lower the quantity to {n} or fewer and try again.'],
 none:['這件商品目前沒有庫存，已停止結帳。','This item is out of stock, so checkout was stopped.'],
 limit:['一筆訂單最多 {n} 件，已停止結帳。請把數量調到 {n} 件以內再按立即購買。','One order can have at most {n} items, so checkout was stopped. Lower the quantity to {n} or fewer and try again.'],
 limitUnknown:['數量超過單筆訂單上限，已停止結帳。請減少數量再按立即購買。','That is over the limit for one order, so checkout was stopped. Lower the quantity and try again.'],
 other:['這件商品目前無法直接結帳，請改用 LINE 詢問。','This item cannot be checked out right now; please ask us on LINE.']};
export function buyNowStopText(check){
 if(check?.reason==='limit')return check.max===null?[...BUY_NOW_STOP.limitUnknown,{}]:[...BUY_NOW_STOP.limit,{n:check.max}];
 if(check?.reason==='short')return check.stock>0?[...BUY_NOW_STOP.short,{n:check.stock}]:[...BUY_NOW_STOP.none,{}];
 return [...BUY_NOW_STOP.other,{}];
}
export function saveBuyNow(store,p,qty,now=Date.now()){
 try{store.setItem(BUY_NOW_KEY,JSON.stringify({id:p.id,qty,at:now}));return true}catch{return false}
}
export function readBuyNow(store,now=Date.now()){
 try{const v=JSON.parse(store?.getItem(BUY_NOW_KEY)||'null');
  if(!v||typeof v.id!=='string'||!Number.isInteger(v.qty)||v.qty<1||!Number.isFinite(v.at)||now-v.at<0||now-v.at>BUY_NOW_MAX_AGE)return null;
  return {id:v.id,qty:v.qty}}catch{return null}
}
// 這次立即購買是什麼時候選的：複製出來的分頁會是同一個時間，用來認出是同一次購買。
export function buyNowStamp(store){try{const v=JSON.parse(store.getItem(BUY_NOW_KEY)||'null');return Number.isFinite(v?.at)?v.at:null}catch{return null}}
export function updateBuyNow(store,item,now=Date.now()){try{if(item)store.setItem(BUY_NOW_KEY,JSON.stringify({id:item.id,qty:item.qty,at:now}));else store.removeItem(BUY_NOW_KEY)}catch{}}
export function clearBuyNow(store){try{store.removeItem(BUY_NOW_KEY)}catch{}}
export const isBuyNowURL=search=>new URLSearchParams(search).get('buy')==='now';
