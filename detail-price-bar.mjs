// 商品詳情（手機）：上方價格離開畫面時，在底部購買列顯示價格。只切換 class，不改任何文字或購買流程。
// 沒有 IntersectionObserver 的瀏覽器維持原狀（價格只在上方）。
export function watchDetailPrice(dialog,price,{Observer=globalThis.IntersectionObserver}={}){
 if(!dialog||!price||typeof Observer!=='function')return null;
 const observer=new Observer(entries=>{for(const e of entries)dialog.classList.toggle('price-away',!e.isIntersecting&&dialog.open&&price.textContent.trim()!=='')},{root:dialog,threshold:0});
 observer.observe(price);return observer;
}
