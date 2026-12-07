// Set only from a contact URL explicitly confirmed by the owner.
export const LINE_CONTACT_URL='https://lin.ee/ZN3AanG';
export function validLineURL(value){try{const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password&&['lin.ee','line.me'].includes(u.hostname)&&u.pathname!=='/'?u.href:null}catch{return null}}
export function applyContactLink(link,label=link.dataset.contactLabel,destination=LINE_CONTACT_URL){const url=validLineURL(destination);link.dataset.contactLine='';if(label)link.dataset.contactLabel=label;if(url){link.href=url;link.target='_blank';link.rel='noopener noreferrer';link.removeAttribute('aria-disabled');link.removeAttribute('tabindex');link.textContent=label||'聯絡 Wu Jacky'}else{link.removeAttribute('href');link.removeAttribute('target');link.removeAttribute('rel');link.setAttribute('aria-disabled','true');link.setAttribute('tabindex','-1');link.textContent='LINE 聯絡資訊更新中'}return link}
export function initContactLinks(){document.querySelectorAll('[data-contact-line]').forEach(link=>applyContactLink(link))}
// 手機頁首：右上「會員登入」跟下面的「官方 LINE」同寬（兩者字數隨語言變，取較寬的那個）。
export function syncMemberWidth(doc=globalThis.document){const m=doc?.querySelector('.toprow>.header-member'),l=doc?.querySelector('.header-actions .line-link');if(!m||!l||typeof ResizeObserver==='undefined')return;
 const mq=globalThis.matchMedia?.('(max-width:600px)');let busy=false;
 const sync=()=>{if(busy)return;busy=true;m.style.minWidth=l.style.minWidth='';if(mq?.matches){const w=Math.ceil(Math.max(m.getBoundingClientRect().width,l.getBoundingClientRect().width));m.style.minWidth=l.style.minWidth=w+'px';const br=doc.querySelector('.toprow .brand');if(br)br.style.paddingRight=(w+10)+'px'}requestAnimationFrame(()=>{busy=false})};
 const ro=new ResizeObserver(sync);ro.observe(l);mq?.addEventListener?.('change',sync);new MutationObserver(sync).observe(m,{subtree:true,characterData:true,childList:true});sync()}
