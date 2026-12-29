// 瀏覽器封鎖網站資料時，光是讀 localStorage／sessionStorage 就會出錯，整頁程式會停住。
// 這裡改給一份只在這一頁有效的替代品，頁面照常運作，關掉就沒有。
export const storageBlocked=(name='localStorage')=>{try{globalThis[name].getItem('wj');return false}catch{return true}};
export function pageStorage(name){
 if(!storageBlocked(name))return globalThis[name];
 const kept=new Map();return {getItem:k=>kept.get(String(k))??null,setItem:(k,v)=>{kept.set(String(k),String(v))},removeItem:k=>{kept.delete(String(k))}};
}
