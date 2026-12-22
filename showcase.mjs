// 首頁和商品目錄共用的畫面效果：手機選單、開場略過。只處理畫面，不碰商品、購物車和結帳。
export function initMenu(doc=document){
 const button=doc.getElementById('menuToggle'),header=button?.closest('.header');if(!button)return;
 const set=open=>{header.classList.toggle('menu-open',open);button.setAttribute('aria-expanded',String(open))};
 button.addEventListener('click',()=>set(button.getAttribute('aria-expanded')!=='true'));
 doc.addEventListener('keydown',e=>{if(e.key==='Escape'&&button.getAttribute('aria-expanded')==='true'){set(false);button.focus()}});
 set(false);
}
