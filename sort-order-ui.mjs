// 後台「商品排序」：畫面跟正式站一樣是商品格子（正式站縮圖），按住卡片左上「≡」拖曳換位置；
// 上架中、售罄分兩區，售罄固定在下面。最後按「審核」列出位置變動，確認後才寫回 manual_sort_order。
// 前台「推薦排序」照這個順序，售罄排最後（product-sort-groups.mjs）。
import {autoOrder,sortPayload,movesToEndWhenSoldOut} from './product-sort-groups.mjs';
import {imageURL} from './storefront-service.mjs';
const STATUS={sold_out:'售罄',inquiry_only:'詢問',coming_soon:'即將推出',low_stock:'庫存偏低',available:''};
// 售罄區＝會排到最後的售罄商品；Champions 聯名色背（舊名冠軍色背）售罄後留在原位（上架中區）。
export const isSold=p=>movesToEndWhenSoldOut(p);
export function createSortService(client){
 const checked=({data,error})=>{if(error)throw error;return data};
 return {
  async load(){
   const rows=[];for(let offset=0;;offset+=500){const batch=checked(await client.from('products').select('id,sku,name_zh,pokedex_number,hot_rank,manual_sort_order,first_published_at,created_at,supply_status,is_live,publication_status,archived_at,product_images(public_path,is_approved,sort_order)').order('manual_sort_order').order('id').range(offset,offset+499));rows.push(...batch);if(batch.length<500)break}
   return rows.filter(p=>p.is_live&&p.publication_status==='published'&&!p.archived_at).map(p=>{const images=(p.product_images??[]).filter(i=>i.is_approved&&i.public_path).sort((a,b)=>(a.sort_order??0)-(b.sort_order??0));return {...p,name:p.name_zh,status:p.supply_status,image:images[0]?.public_path??''}});
  },
  async save(products){return checked(await client.rpc('admin_set_product_sort_order',{p_ids:sortPayload(products)}))}
 };
}
// Position changes between the loaded order and the edited one (1-based, across both sections).
export function reviewChanges(before,after){
 const was=new Map(before.map((p,i)=>[p.id,i+1]));
 return after.map((p,i)=>({product:p,from:was.get(p.id),to:i+1})).filter(c=>c.from!==c.to);
}
export function moveTo(list,from,to){if(from===to||from<0||to<0||from>=list.length||to>=list.length)return list;const copy=[...list];const [x]=copy.splice(from,1);copy.splice(to,0,x);return copy}
export function initSortOrderUI({client,run,notify,document:doc=document}){
 const $=id=>doc.getElementById(id),service=createSortService(client);
 let loaded=[],sections={active:[],sold:[]},dirty=false;
 const el=(tag,text,cls)=>{const node=doc.createElement(tag);if(text!=null)node.textContent=text;if(cls)node.className=cls;return node};
 const current=()=>[...sections.active,...sections.sold];
 function setDirty(){dirty=true;$('sortStatus').textContent=status()}
 const status=()=>`上架中 ${sections.active.length} 件・售罄 ${sections.sold.length} 件${dirty?'・尚未儲存':''}`;
 function card(p,key,index){
  const item=el('li',null,'sort-card'+(isSold(p)?' sold':''));item.dataset.id=p.id;
  const handle=el('button','≡','sort-handle');handle.type='button';handle.title='按住拖曳，或用方向鍵移動';handle.setAttribute('aria-label',`拖曳排序：${p.name_zh}，目前第 ${index+1} 個`);
  handle.addEventListener('pointerdown',event=>startDrag(event,item,key));
  handle.addEventListener('keydown',event=>{const step={ArrowUp:-1,ArrowLeft:-1,ArrowDown:1,ArrowRight:1}[event.key];if(!step)return;event.preventDefault();const list=sections[key],i=list.findIndex(x=>x.id===p.id);const next=moveTo(list,i,i+step);if(next===list)return;sections[key]=next;setDirty();render();$('sortGrid-'+key).querySelector(`[data-id="${p.id}"] .sort-handle`)?.focus()});
  const pic=el('div',null,'sort-pic');const url=p.image?imageURL(p.image):'';if(url){const img=el('img');img.src=url;img.alt='';img.loading='lazy';img.decoding='async';pic.append(img)}else pic.append(el('span','無圖','muted'));
  const tag=STATUS[p.status]??'',jumps=el('div',null,'sort-jumps'),last=sections[key].length-1;
  const jump=(label,title,to,disabled)=>{const b=el('button',label,'alt sort-jump');b.type='button';b.title=title;b.setAttribute('aria-label',`${p.name_zh}：${title}`);b.disabled=disabled;b.onclick=()=>{sections[key]=moveTo(sections[key],index,to);setDirty();render();$('sortGrid-'+key).querySelector(`[data-id="${p.id}"]`)?.scrollIntoView({block:'center'})};return b};
  jumps.append(jump('⤒ 最前','移到最前',0,index===0),jump('最後 ⤓','移到最後',last,index===last));
  item.append(handle,pic,el('span',`${index+1}・${p.sku??''}`,'sort-sku'),el('span',p.name_zh,'sort-name'),tag?el('span',tag,'sort-tag'):'',jumps);
  return item;
 }
 function render(){
  $('sortStatus').textContent=status();
  for(const key of ['active','sold']){const grid=$('sortGrid-'+key);grid.replaceChildren(...sections[key].map((p,i)=>card(p,key,i)));$('sortCount-'+key).textContent=String(sections[key].length)}
 }
 // Pointer drag (mouse and touch): the card follows the finger inside its own section; the dialog scrolls near its edges.
 function startDrag(event,item,key){
  if(event.button>0)return;event.preventDefault();const grid=$('sortGrid-'+key),dialog=$('sortDialog'),handle=event.currentTarget;
  try{handle.setPointerCapture(event.pointerId)}catch{}
  item.classList.add('dragging');let moved=false;
  const move=e=>{
   const box=dialog.getBoundingClientRect();if(e.clientY<box.top+70)dialog.scrollBy(0,-14);else if(e.clientY>box.bottom-70)dialog.scrollBy(0,14);
   const target=doc.elementFromPoint(e.clientX,e.clientY)?.closest('.sort-card');if(!target||target===item||target.parentElement!==grid)return;
   const r=target.getBoundingClientRect(),after=e.clientY>r.bottom-r.height/2||(e.clientY>r.top&&e.clientX>r.left+r.width/2);
   grid.insertBefore(item,after?target.nextSibling:target);moved=true;
  };
  const end=()=>{handle.removeEventListener('pointermove',move);handle.removeEventListener('pointerup',end);handle.removeEventListener('pointercancel',end);item.classList.remove('dragging');
   if(!moved)return;const byId=new Map(sections[key].map(p=>[p.id,p]));sections[key]=[...grid.children].map(n=>byId.get(n.dataset.id));setDirty();render()};
  handle.addEventListener('pointermove',move);handle.addEventListener('pointerup',end);handle.addEventListener('pointercancel',end);
 }
 function showReview(){
  const changes=reviewChanges(loaded,current()),box=$('sortReviewList');box.replaceChildren();
  $('sortReviewSummary').textContent=changes.length?`共 ${changes.length} 件位置有變動（上架中 ${sections.active.length}、售罄 ${sections.sold.length}，售罄固定在最下面）。`:'順序沒有變動。';
  for(const c of changes.slice(0,300)){const row=el('li');row.append(el('span',c.product.sku??'','muted'),el('span',' '+c.product.name_zh+' '),el('strong',`第 ${c.from} → 第 ${c.to}`));box.append(row)}
  $('sortConfirm').disabled=!changes.length;$('sortEditor').hidden=true;$('sortReview').hidden=false;$('sortDialog').scrollTo(0,0);
 }
 function backToEdit(){$('sortReview').hidden=true;$('sortEditor').hidden=false}
 async function open(){const rows=await service.load();loaded=[...rows.filter(p=>!isSold(p)),...rows.filter(isSold)];sections={active:rows.filter(p=>!isSold(p)),sold:rows.filter(isSold)};dirty=false;backToEdit();render();$('sortDialog').showModal()}
 $('openSortOrder').onclick=()=>run(open);
 $('sortAuto').onclick=()=>{sections={active:autoOrder(sections.active),sold:autoOrder(sections.sold)};setDirty();render();notify('已依系列自動排列，可再拖曳微調，最後按「審核」。')};
 $('sortReset').onclick=()=>{sections={active:loaded.filter(p=>!isSold(p)),sold:loaded.filter(isSold)};dirty=false;render()};
 $('sortOpenReview').onclick=showReview;
 $('sortBack').onclick=backToEdit;
 $('sortConfirm').onclick=()=>run(async()=>{const order=current();const result=await service.save(order);loaded=order;dirty=false;backToEdit();render();notify(`排序已儲存（${result?.count??0} 件，變動 ${result?.updated??0} 件）。前台約 1 分鐘內更新。`)});
 $('sortClose').onclick=()=>{if(dirty&&!doc.defaultView.confirm('順序還沒儲存，確定關閉？'))return;$('sortDialog').close()};
 return {open,get sections(){return sections}};
}
