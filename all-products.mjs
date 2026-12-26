// 商品目錄頁尾「上架中商品清單」：部署打包（scripts/all-products-list.mjs）和瀏覽器共用同一套規則。
// 瀏覽器這邊：依目前語言顯示分類和「請洽詢」；讀到即時目錄後更新名稱、價格和售完狀態，讀不到就維持快照和它的時間。
import {displayStatus,listedPrice} from './storefront-service.mjs';
import {listSeparator} from './storefront-locale.mjs';
const LISTED=new Set(['available','low_stock','inquiry_only']);
// 上架可買與詢價的商品；售完、即將推出不放。
export const listedProducts=products=>products.filter(p=>LISTED.has(displayStatus(p)));
// 和商品詳情頁同一個規則：有價格就顯示價格（包含供貨待確認），沒有才請洽詢。
const idOf=href=>decodeURIComponent(href.split('product=')[1]??'');
export const priceText=p=>listedPrice(p.price)?'NT$'+p.price.toLocaleString('en-US'):'請洽詢 / Ask';
export const productHref=p=>'shop.html?product='+encodeURIComponent(p.id);
// 依分類收合：每件只放一組，依這個順序取第一個符合的分類。
export const GROUPS=['大師球','超極巨化/極巨化','神獸/傳說/究極異獸','皮卡丘','裝扮','背景','色違'];
export const groupOf=tags=>GROUPS.find(g=>(tags??[]).includes(g))??'其他商品';
export const inGroups=rows=>[...GROUPS,'其他商品'].map(key=>({key,rows:rows.filter(r=>groupOf(r.tags)===key)})).filter(g=>g.rows.length);
export const PENDING='供貨待確認';
export const taipeiTime=iso=>new Date(Date.parse(iso)+8*3600*1000).toISOString().slice(0,16).replace('T',' ');
export function initAllProducts(host,{t,now=()=>new Date(),open,dialog}={}){
 if(!host)return {render(){},update(){}};
 const doc=host.ownerDocument,list=host.querySelector('.all-products-groups'),el=(tag,text)=>{const e=doc.createElement(tag);e.textContent=text;return e};
 // 一開始的內容就是頁面裡的快照清單
 let rows=[...list.querySelectorAll('li')].map(li=>({href:li.querySelector('a').getAttribute('href'),name:li.querySelector('a').textContent,name_en:li.querySelector('span')?.textContent||'',price:li.querySelector('b').textContent,ask:li.hasAttribute('data-ask'),pending:li.hasAttribute('data-pending'),tags:(li.querySelector('i')?.textContent||'').split('、').filter(Boolean)}));
 const swap=(selector,pattern,value)=>{for(const s of host.querySelectorAll(selector))s.textContent=s.textContent.replace(pattern,value)};
 // 重畫時維持展開的分類
 function render(){const focused=host.contains(doc.activeElement)?doc.activeElement.getAttribute?.('href'):null;const opened=new Set([...list.children].filter(g=>g.open).map(g=>g.dataset.group));
  list.replaceChildren(...inGroups(rows).map(g=>{const box=el('details',''),ul=doc.createElement('ul');box.dataset.group=g.key;box.open=opened.has(g.key);box.append(el('summary',`${t(g.key)} (${g.rows.length})`),ul);ul.append(...g.rows.map(line));return box}));
  // 連結要由主程式開啟商品；主程式準備好之前不能點，避免重新載入後又回到頁首。重畫時鍵盤焦點留在同一件。
  if(focused)focus(focused);
  host.classList.add('ready')}
 const focus=href=>[...list.querySelectorAll('a')].find(a=>a.getAttribute('href')===href)?.focus({preventScroll:true});
 function line(r){const li=doc.createElement('li'),a=el('a',r.name);a.setAttribute('href',r.href);li.append(a);
   if(r.name_en&&r.name_en!==r.name){const en=el('span',r.name_en);en.setAttribute('lang','en');li.append(en)}
   li.append(el('b',r.ask?t('請洽詢'):r.price));if(r.pending)li.append(el('em',t(PENDING)));if(r.tags.length)li.append(el('i',r.tags.map(x=>t(x)).join(listSeparator())));return li}
 // 一般點擊直接在這一頁開商品；新分頁、複製連結維持一般連結。關閉後回到原位，焦點回到那一件。
 let back=null;
 host.addEventListener?.('click',e=>{const a=e.target.closest?.('li a');if(!a||!open||e.defaultPrevented||e.button||e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return;
  const href=a.getAttribute('href'),top=a.getBoundingClientRect().top;if(!open(idOf(href)))return;e.preventDefault();back={href,top}});
 dialog?.addEventListener('close',()=>{if(!back||dialog.open)return;const {href,top}=back;back=null;host.open=true;
  const a=[...list.querySelectorAll('a')].find(x=>x.getAttribute('href')===href);if(!a)return;const box=a.closest('details');if(box)box.open=true;
  a.focus({preventScroll:true});const view=doc.defaultView,moved=a.getBoundingClientRect().top-top;if(Math.abs(moved)>1)view.scrollBy({top:moved,behavior:'instant'})});
 return {render,update(products){
  rows=listedProducts(products).map(p=>({href:productHref(p),name:p.name,name_en:p.name_en||'',price:priceText(p),ask:!listedPrice(p.price),pending:p.status==='inquiry_only',tags:p.tags??[]}));
  const at=now().toISOString();host.dataset.checked=at;swap('summary span',/\(\d+\)$/,`(${rows.length})`);swap('.all-products-time span',/\d{4}-\d\d-\d\d \d\d:\d\d/,taipeiTime(at));
  host.querySelector('.all-products-none').hidden=rows.length>0;render()}};
}
