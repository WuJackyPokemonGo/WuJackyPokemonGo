// Watchlist v1: products a visitor wants to keep an eye on. Stored only in this browser
// (key wj_watchlist_v1, id + time added); separate from the cart (wj_live_inquiry_cart_v1).
// Member sync is not built yet, so nothing here may suggest a cloud backup.
export const WATCHLIST_KEY='wj_watchlist_v1';
const MAX_ITEMS=200;
const validId=id=>typeof id==='string'&&id.length>0&&id.length<=100;
export function readWatchlist(storage){
 try{
  const raw=JSON.parse(storage?.getItem(WATCHLIST_KEY)||'[]');
  if(!Array.isArray(raw))return [];
  const seen=new Set(),out=[];
  for(const item of raw){
   if(!item||!validId(item.id)||seen.has(item.id))continue;
   seen.add(item.id);
   const at=typeof item.added_at==='string'&&!Number.isNaN(Date.parse(item.added_at))?item.added_at:new Date(0).toISOString();
   out.push({id:item.id,added_at:at});
   if(out.length>=MAX_ITEMS)break;
  }
  return out;
 }catch{return []}
}
export function writeWatchlist(storage,list){
 try{storage?.setItem(WATCHLIST_KEY,JSON.stringify(list.filter(i=>validId(i?.id)).slice(0,MAX_ITEMS).map(({id,added_at})=>({id,added_at}))))}catch{}
}
export const isWatched=(list,id)=>list.some(i=>i.id===id);
// Newest first; a second tap removes it.
export function toggleWatch(list,id,now=new Date()){
 if(!validId(id))return list;
 return isWatched(list,id)?list.filter(i=>i.id!==id):[{id,added_at:now.toISOString()},...list].slice(0,MAX_ITEMS);
}
export const removeWatch=(list,id)=>list.filter(i=>i.id!==id);
// What the watchlist row shows. A product that left the public catalog stays listed as "removed".
export function watchRow(item,products){
 const p=products.find(p=>p.id===item.id);
 if(!p)return {item,product:null,state:'removed',canAdd:false};
 const state=p.status==='sold_out'?'sold_out':p.status==='coming_soon'?'coming_soon':'available';
 return {item,product:p,state,canAdd:state!=='coming_soon'};
}
