// 購物車與追蹤清單的共用存取：同一個瀏覽器可能同時開好幾個分頁，以 localStorage 為準。
// 每次改動都先重讀再寫回，畫面重畫只讀不寫，分頁之間才不會用舊內容互相蓋掉。
// 儲存空間被擋或寫不進去時，改用這個分頁記憶中的內容，照樣可以操作。
export function createStoredList({storage,key,parse}){
 let memory=[],memoryOnly=false;
 const read=()=>{
  if(memoryOnly)return memory;
  try{return memory=parse(storage().getItem(key))}catch{return memory}
 };
 // change 收到最新內容，回傳新的清單；不要修改傳入的清單。
 const update=change=>{
  memory=change(read());
  try{storage().setItem(key,JSON.stringify(memory));memoryOnly=false}catch{memoryOnly=true}
  return memory;
 };
 return {read,update};
}
// 壞掉的內容當成空的；數量不對的項目不要；同一件商品只留一列。
export function parseCart(raw){
 let saved;try{saved=JSON.parse(raw||'[]')}catch{return []}
 if(!Array.isArray(saved))return [];
 const seen=new Set();
 return saved.filter(i=>i&&typeof i.id==='string'&&Number.isInteger(i.qty)&&i.qty>0&&i.qty<=99&&!seen.has(i.id)&&seen.add(i.id)).map(({id,qty})=>({id,qty}));
}
export const addToCart=(list,id,amount=1)=>list.some(i=>i.id===id)?setCartQty(list,id,q=>q+amount):[...list,{id,qty:Math.min(99,amount)}];
// 只改還在購物車裡的商品：別的分頁已經移除的，不會因為這裡按加減又跑回來。
export const setCartQty=(list,id,next)=>list.map(i=>i.id===id?{id,qty:Math.min(99,Math.max(1,next(i.qty)))}:i);
export const removeFromCart=(list,id)=>list.filter(i=>i.id!==id);
// 下單成功後只扣掉這張訂單送出的品項和數量；送單期間別的分頁加的商品或數量留著。
export const removeOrdered=(list,items)=>list.flatMap(i=>{const sent=items.find(x=>x.id===i.id)?.qty??0;return i.qty>sent?[{id:i.id,qty:i.qty-sent}]:[]});
// 同一張訂單只從購物車扣一次：複製的分頁重試時會拿到同一張訂單，那時購物車裡可能是後來新加的商品。
// 只記短代碼，不放訂單編號；讀寫不了就照舊扣除。回傳 true 代表這張還沒扣過。
export const CLEARED_KEY='wj_checkout_cleared_v1';
export function firstClear(storage,tag){
 try{const old=JSON.parse(storage().getItem(CLEARED_KEY)||'[]'),list=Array.isArray(old)?old:[];if(list.includes(tag))return false;storage().setItem(CLEARED_KEY,JSON.stringify([...list,tag].slice(-20)))}catch{}
 return true;
}
// 兩份清單的商品和數量是否相同（不看順序）。
export const sameItems=(a,b)=>a.length===b.length&&a.every(i=>b.some(x=>x.id===i.id&&x.qty===i.qty));
// 其他分頁改了內容（storage），或這一頁從背景、上一頁快取回來時，重新讀一次。
export function watchStorage(keys,sync,{win=window,doc=document}={}){
 win.addEventListener('storage',e=>{if(e.key===null||keys.includes(e.key))sync()});
 win.addEventListener('pageshow',e=>{if(e.persisted)sync()});
 doc.addEventListener('visibilitychange',()=>{if(doc.visibilityState==='visible')sync()});
}
