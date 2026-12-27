// 商品目錄頁尾「上架中商品清單」：部署打包（scripts/all-products-list.mjs）和瀏覽器共用同一套規則。
// 瀏覽器這邊：依目前語言顯示分類和「請洽詢」；讀到即時目錄或備份後更新名稱、價格和售完狀態（和商品詳情同一份），都讀不到就維持頁面裡的清單和時間。
import {displayStatus,listedPrice} from './storefront-service.mjs';
import {listSeparator} from './storefront-locale.mjs';
const LISTED=new Set(['available','low_stock','inquiry_only']);
// 上架可買與詢價的商品；售完、即將推出不放。
export const listedProducts=products=>products.filter(p=>LISTED.has(displayStatus(p)));
// 和商品詳情頁同一個規則：有價格就顯示價格（包含供貨待確認），沒有才請洽詢。
export const priceText=p=>listedPrice(p.price)?'NT$'+p.price.toLocaleString('en-US'):'請洽詢 / Ask';
export const productHref=p=>'shop.html?product='+encodeURIComponent(p.id);
export const taipeiTime=iso=>new Date(Date.parse(iso)+8*3600*1000).toISOString().slice(0,16).replace('T',' ');
export const PENDING='供貨待確認';
// open(id,連結)：在原頁開商品詳情，開得了回傳 true；開不了就照一般連結走。
export function initAllProducts(host,{t,now=()=>new Date(),open=()=>false}={}){
 if(!host)return {render(){},update(){}};
 const doc=host.ownerDocument,list=host.querySelector('ul'),el=(tag,text)=>{const e=doc.createElement(tag);e.textContent=text;return e};
 // 一開始的內容就是頁面裡的快照清單
 let rows=[...list.children].map(li=>({href:li.querySelector('a').getAttribute('href'),name:li.querySelector('a').textContent,name_en:li.querySelector('span')?.textContent||'',price:li.querySelector('b').textContent,ask:li.hasAttribute('data-ask'),pending:li.hasAttribute('data-pending'),tags:(li.querySelector('i')?.textContent||'').split('、').filter(Boolean)}));
 const swap=(selector,pattern,value)=>{for(const s of host.querySelectorAll(selector))s.textContent=s.textContent.replace(pattern,value)};
 // 只接一般點擊；另開分頁、新視窗和爬蟲都還是用 href。
 list.addEventListener?.('click',e=>{const a=e.target.closest?.('a');if(!a||e.defaultPrevented||e.button||e.metaKey||e.ctrlKey||e.shiftKey||e.altKey)return;
  if(open(new URL(a.href).searchParams.get('product'),a))e.preventDefault()});
 function render(){list.replaceChildren(...rows.map(r=>{const li=doc.createElement('li'),a=el('a',r.name);a.setAttribute('href',r.href);li.append(a);
   if(r.name_en&&r.name_en!==r.name){const en=el('span',r.name_en);en.setAttribute('lang','en');li.append(en)}
   li.append(el('b',r.ask?t('請洽詢'):r.price));if(r.pending)li.append(el('em',t(PENDING)));if(r.tags.length)li.append(el('i',r.tags.map(x=>t(x)).join(listSeparator())));return li}));
  // 連結要由主程式開啟商品；主程式準備好之前不能點，避免重新載入後又回到頁首。
  host.classList.add('ready')}
 // checkedAt：備份的核對時間；即時目錄不傳，用現在。
 return {render,update(products,checkedAt=null){
  rows=listedProducts(products).map(p=>({href:productHref(p),name:p.name,name_en:p.name_en||'',price:priceText(p),ask:!listedPrice(p.price),pending:p.status==='inquiry_only',tags:p.tags??[]}));
  const at=checkedAt||now().toISOString();host.dataset.checked=at;swap('summary span',/\(\d+\)$/,`(${rows.length})`);swap('.all-products-time span',/\d{4}-\d\d-\d\d \d\d:\d\d/,taipeiTime(at));
  host.querySelector('.all-products-none').hidden=rows.length>0;render()}};
}
