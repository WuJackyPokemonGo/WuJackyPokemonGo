import {say} from './showcase-text.mjs';
import {isBundle,bundleCount} from './bundle-info.mjs';
// 首頁和商品目錄共用的畫面效果：手機選單、頁首排列、商品圖標示。只處理畫面，不碰商品、購物車和結帳。
export {initMenu} from './header-menu.mjs';

// 桌機頁首排成一列；較長的語言或瀏覽器放大後放不下時，導覽改到第二列，文字不互相蓋住。
export function initHeaderFit(query,doc=document,win=window){
 const wide=win.matchMedia?.(query),header=doc.querySelector('.header'),nav=header?.querySelector('.site-nav');if(!nav)return;
 let queued=false;
 const fit=()=>{queued=false;doc.documentElement?.classList.remove('header-two');header.classList.remove('header-wrap');if(wide?.matches&&nav.scrollWidth>nav.clientWidth+1)header.classList.add('header-wrap')};
 const queue=()=>{if(queued)return;queued=true;win.requestAnimationFrame(fit)};
 fit();win.addEventListener('resize',queue);win.addEventListener('wj-language-change',queue);doc.fonts?.ready?.then(queue);
}

// ---------- 圖片上的標示：大師球版、套組隻數。都看商品資料，裁切後才不會和一般版看起來一樣 ----------
const CROWN='<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path fill="currentColor" d="M3 7l5 4 4-7 4 7 5-4-2 12H5z"/></svg>';
export const isMaster=p=>(p.tags??[]).includes('大師球');
export function cardMarks(p,doc=document){
 const box=doc.createElement('span'),add=(cls,text,icon='')=>{const m=doc.createElement('span');m.className=cls;m.innerHTML=icon;m.append(text,' ');box.append(m)};box.className='card-marks';
 if(isMaster(p))add('mark-master',say('master'),CROWN);
 if(isBundle(p)){const n=bundleCount(p);add('mark-set',Number.isSafeInteger(n)?say('setOf').replace('{n}',n):say('set'))}
 return box.childNodes.length?box:null;
}
// 首頁的商品圖離畫面 400px 內才下載，沒捲到就不佔流量。
export function whenNear(target,run){
 if(typeof IntersectionObserver==='undefined'){run();return}
 const io=new IntersectionObserver(list=>{if(list.some(e=>e.isIntersecting)){io.disconnect();run()}},{rootMargin:'400px 0px'});io.observe(target);
}
