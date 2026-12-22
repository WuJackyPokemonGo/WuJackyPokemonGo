import {cardFrame,cropFor} from './card-crops.mjs';
import {say} from './showcase-text.mjs';
import {isBundle,bundleCount} from './bundle-info.mjs';
// 首頁和商品目錄共用的畫面效果：手機選單、閃卡反光、主打輪播。只處理畫面，不碰商品、購物車和結帳。
export function initMenu(doc=document){
 const button=doc.getElementById('menuToggle'),header=button?.closest('.header');if(!button)return;
 const set=open=>{header.classList.toggle('menu-open',open);button.setAttribute('aria-expanded',String(open))};
 button.addEventListener('click',()=>set(button.getAttribute('aria-expanded')!=='true'));
 doc.addEventListener('keydown',e=>{if(e.key==='Escape'&&button.getAttribute('aria-expanded')==='true'){set(false);button.focus()}});
 set(false);
}

// ---------- 閃卡反光：只看商品資料的分類，不從圖片或名稱猜 ----------
// 桌機頁首排成一列；較長的語言或瀏覽器放大後放不下時，導覽改到第二列，文字不互相蓋住。
export function initHeaderFit(query,doc=document,win=window){
 const wide=win.matchMedia?.(query),header=doc.querySelector('.header'),nav=header?.querySelector('.site-nav');if(!nav)return;
 let queued=false;
 const fit=()=>{queued=false;doc.documentElement?.classList.remove('header-two');header.classList.remove('header-wrap');if(wide?.matches&&nav.scrollWidth>nav.clientWidth+1)header.classList.add('header-wrap')};
 const queue=()=>{if(queued)return;queued=true;win.requestAnimationFrame(fit)};
 fit();win.addEventListener('resize',queue);win.addEventListener('wj-language-change',queue);doc.fonts?.ready?.then(queue);
}
export function foilTone(tags=[]){return tags.includes('色違')?'rainbow':tags.some(t=>t.includes('背景')||t.includes('色背'))?'gold':'soft'}
const finePointer=()=>globalThis.matchMedia?.('(hover:hover) and (pointer:fine)').matches;
const calm=()=>!!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
let watcher=null;
// 電腦：滑過時由 CSS 播放。手機：每張卡片第一次捲到畫面中間時播一次。
export function addFoil(frame,p,doc=document){
 const foil=doc.createElement('i');foil.className='foil foil-'+foilTone(p.tags);foil.setAttribute('aria-hidden','true');frame.append(foil);
 if(calm()||finePointer()||typeof IntersectionObserver==='undefined')return foil;
 watcher??=new IntersectionObserver(list=>{for(const e of list)if(e.isIntersecting){watcher.unobserve(e.target);e.target.classList.add('foil-play')}},{rootMargin:'-20% 0px -20% 0px'});
 watcher.observe(frame);return foil;
}

// ---------- 圖片上的標示：大師球版、套組隻數。都看商品資料，裁切後才不會和一般版看起來一樣 ----------
const CROWN='<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path fill="currentColor" d="M3 7l5 4 4-7 4 7 5-4-2 12H5z"/></svg>';
export const isMaster=p=>(p.tags??[]).includes('大師球');
export function cardMarks(p,doc=document){
 const box=doc.createElement('span'),add=(cls,text,icon='')=>{const m=doc.createElement('span');m.className=cls;m.innerHTML=icon;m.append(text);box.append(m)};box.className='card-marks';
 if(isMaster(p))add('mark-master',say('master'),CROWN);
 if(isBundle(p)){const n=bundleCount(p);add('mark-set',Number.isSafeInteger(n)?say('setOf').replace('{n}',n):say('set'))}
 return box.childNodes.length?box:null;
}
// 首頁的商品圖離畫面 400px 內才下載，沒捲到就不佔流量。
export function whenNear(target,run){
 if(typeof IntersectionObserver==='undefined'){run();return}
 const io=new IntersectionObserver(list=>{if(list.some(e=>e.isIntersecting)){io.disconnect();run()}},{rootMargin:'400px 0px'});io.observe(target);
}

// ---------- 主打輪播 ----------
export const SPOTLIGHT_COUNT=5;
// 沿用「最新上架」已排好、已排除下架和售完的清單，只挑有放大圖的單品。
export const spotlightPicks=(newest,limit=SPOTLIGHT_COUNT)=>newest.filter(p=>cropFor(p.images?.[0]?.path)&&!isBundle(p)).slice(0,limit);
export function createSpotlight(host,{url,fallback=()=>'',noImage,name,price,href,buyLabel,tags}){
 const doc=host.ownerDocument,track=host.querySelector('.spot-track'),dots=host.querySelector('.spot-dots'),toggle=host.querySelector('.spot-toggle');
 const reduce=calm();let items=[],current=0,near=false,paused=reduce,resting=false,timer=null;
 const el=(tag,cls,text)=>{const n=doc.createElement(tag);if(cls)n.className=cls;if(text!=null)n.textContent=text;return n};
 const slides=()=>[...track.children];
 const load=i=>{if(!near)return;const img=slides()[i]?.querySelector('img[data-src]');if(img){img.src=img.dataset.src;img.removeAttribute('data-src')}};
 const mark=i=>{current=i;load(i);load((i+1)%items.length);[...dots.children].forEach((d,n)=>d.setAttribute('aria-current',String(n===i)));slides().forEach((s,n)=>{s.classList.toggle('is-current',n===i);s.inert=n!==i})};
 const go=(i,smooth=true)=>{const n=(i+items.length)%items.length;mark(n);track.scrollTo({left:slides()[n].offsetLeft-track.offsetLeft,behavior:smooth&&!reduce?'smooth':'instant'})};
 const stop=()=>{clearTimeout(timer);timer=null};
 const plan=()=>{stop();if(!paused&&!resting&&!doc.hidden&&items.length>1)timer=setTimeout(()=>{go(current+1);plan()},6000)};
 const paint=()=>{toggle.textContent=paused?'▶':'Ⅱ';toggle.setAttribute('aria-label',say(paused?'play':'pause'));track.setAttribute('aria-live',paused?'polite':'off')};
 host.querySelector('.spot-prev').onclick=()=>{go(current-1);plan()};
 host.querySelector('.spot-next').onclick=()=>{go(current+1);plan()};
 toggle.onclick=()=>{paused=!paused;paint();plan()};
 for(const [on,off] of [['mouseenter','mouseleave'],['focusin','focusout'],['touchstart','touchend'],['touchstart','touchcancel']]){host.addEventListener(on,()=>{resting=true;stop()},{passive:true});host.addEventListener(off,()=>{resting=false;plan()},{passive:true})}
 doc.addEventListener('visibilitychange',plan);
 // 手指滑動後，以停下來的那張為準
 let settle=null;track.addEventListener('scroll',()=>{clearTimeout(settle);settle=setTimeout(()=>{const i=Math.round(track.scrollLeft/Math.max(1,track.clientWidth));if(i!==current&&items[i])mark(i)},120)},{passive:true});
 return function render(list){
  items=list;host.hidden=items.length<2;if(host.hidden){stop();return}
  current=Math.min(current,items.length-1);
  track.replaceChildren(...items.map((p,i)=>{
   const slide=el('article','spot-slide'),pic=el('a','spot-pic'),img=el('img'),body=el('div','spot-body'),title=el('h3','spot-name',name(p)),buy=el('a','spot-buy',buyLabel(p));
   slide.setAttribute('aria-roledescription','slide');slide.setAttribute('aria-label',`${i+1} / ${items.length}`);
   pic.href=buy.href=href(p);pic.tabIndex=-1;pic.setAttribute('aria-hidden','true');buy.setAttribute('aria-label',buyLabel(p)+' · '+name(p));
   img.alt='';img.decoding='async';img.dataset.src=url(p);img.onerror=()=>{const next=fallback(p);if(next&&!img.dataset.fallback){img.dataset.fallback='1';img.src=next;return}img.onerror=null;if(noImage)img.replaceWith(noImage())};const frame=cardFrame(img,p.images[0].path,doc);addFoil(frame,p,doc);pic.append(frame);const marks=cardMarks(p,doc);if(marks)pic.append(marks);if(isMaster(p))pic.classList.add('is-master');
   const chips=el('p','spot-tags');for(const t of tags(p))chips.append(el('span','',t));
   body.append(chips,title,el('p','spot-price',price(p)),buy);slide.append(pic,body);return slide}));
  dots.replaceChildren(...items.map((p,i)=>{const d=el('button','spot-dot');d.type='button';d.setAttribute('aria-label',`${i+1} / ${items.length} · ${name(p)}`);d.onclick=()=>{go(i);plan()};return d}));
  paint();mark(current);if(!near)whenNear(host,()=>{near=true;if(items.length)mark(current)});requestAnimationFrame(()=>go(current,false));plan();
 };
}
