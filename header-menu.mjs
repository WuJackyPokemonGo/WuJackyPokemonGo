// 手機頁首的選單按鈕：首頁、商品目錄、背景圖鑑、世界地圖共用。
import {getLocale} from './storefront-locale.mjs';
export const MENU_TEXT=['選單','Menu','メニュー','메뉴','Menu','เมนู','Menu','Menú','Menu']; // 順序：zh en ja ko vi th id es pt
export function labelMenu(doc=document){doc.getElementById('menuToggle')?.setAttribute('aria-label',MENU_TEXT[Math.max(0,['zh','en','ja','ko','vi','th','id','es','pt'].indexOf(getLocale()))])}
export function initMenu(doc=document){
 const button=doc.getElementById('menuToggle'),header=button?.closest('header');if(!button||button.dataset?.ready)return;// 頁面內的小段程式已接手（主程式載入失敗時選單也能用）
 const set=open=>{header.classList.toggle('menu-open',open);button.setAttribute('aria-expanded',String(open))};
 button.addEventListener('click',()=>set(button.getAttribute('aria-expanded')!=='true'));
 doc.addEventListener('keydown',e=>{if(e.key==='Escape'&&button.getAttribute('aria-expanded')==='true'){set(false);button.focus()}});
 set(false);
}
