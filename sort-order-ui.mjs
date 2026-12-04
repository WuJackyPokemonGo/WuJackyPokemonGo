// 後台「商品排序」：同系列排在一起，可整組上下移、組內上下移，按「儲存順序」寫回 manual_sort_order。
// 只排上架中的商品；前台「推薦排序」會照這個順序，並把整組售罄或沒圖的系列放後面（product-sort-groups.mjs）。
import {autoOrder,groupsInOrder,moveItem,flatten,sortPayload,storefrontTier} from './product-sort-groups.mjs';
const STATUS={sold_out:'售罄',inquiry_only:'詢問',coming_soon:'即將推出',low_stock:'偏低',available:''};
export function createSortService(client){
 const checked=({data,error})=>{if(error)throw error;return data};
 return {
  async load(){
   const rows=[];for(let offset=0;;offset+=500){const batch=checked(await client.from('products').select('id,sku,name_zh,pokedex_number,hot_rank,manual_sort_order,first_published_at,created_at,supply_status,is_live,publication_status,archived_at,product_images(id,is_approved,public_path)').order('manual_sort_order').order('id').range(offset,offset+499));rows.push(...batch);if(batch.length<500)break}
   return rows.filter(p=>p.is_live&&p.publication_status==='published'&&!p.archived_at).map(p=>({...p,name:p.name_zh,status:p.supply_status,images:(p.product_images??[]).filter(i=>i.is_approved&&i.public_path)}));
  },
  async save(products){return checked(await client.rpc('admin_set_product_sort_order',{p_ids:sortPayload(products)}))}
 };
}
export function initSortOrderUI({client,run,notify,document:doc=document}){
 const $=id=>doc.getElementById(id),service=createSortService(client);
 let groups=[],dirty=false;
 const el=(tag,text,cls)=>{const node=doc.createElement(tag);if(text!=null)node.textContent=text;if(cls)node.className=cls;return node};
 const small=(label,title,onclick,disabled)=>{const b=el('button',label,'alt sort-move');b.type='button';b.title=title;b.setAttribute('aria-label',title);b.disabled=disabled;b.onclick=onclick;return b};
 function changed(next){groups=next;dirty=true;render()}
 function render(){
  const box=$('sortList');box.replaceChildren();
  $('sortStatus').textContent=`${groups.length} 個系列・${flatten(groups).length} 件上架商品${dirty?'・尚未儲存':''}`;
  groups.forEach((group,gi)=>{
   const card=el('section',null,'sort-group'),head=el('div',null,'sort-group-head');
   head.append(small('▲',`「${group.key}」整組上移`,()=>changed(moveItem(groups,gi,-1)),gi===0),small('▼',`「${group.key}」整組下移`,()=>changed(moveItem(groups,gi,1)),gi===groups.length-1),el('strong',`${group.key}（${group.items.length}）`));
   const list=el('ol',null,'sort-items');
   group.items.forEach((p,pi)=>{
    const move=step=>changed(groups.map((g,i)=>i===gi?{...g,items:moveItem(g.items,pi,step)}:g));
    const row=el('li',null,'sort-item'+(storefrontTier(p)===2?' sold':''));
    const tags=[STATUS[p.status]??'',storefrontTier(p)===1?'無圖':''].filter(Boolean).join('・');
    row.append(small('▲','上移',()=>move(-1),pi===0),small('▼','下移',()=>move(1),pi===group.items.length-1),el('span',p.sku??'','muted'),el('span',p.name_zh),tags?el('span',tags,'muted'):'');
    list.append(row);
   });
   card.append(head,list);box.append(card);
  });
 }
 async function open(){groups=groupsInOrder(await service.load());dirty=false;render();$('sortDialog').showModal()}
 $('openSortOrder').onclick=()=>run(open);
 $('sortAuto').onclick=()=>{changed(groupsInOrder(autoOrder(flatten(groups))));notify('已依系列自動排列，確認後按「儲存順序」。')};
 $('sortSave').onclick=()=>run(async()=>{const result=await service.save(flatten(groups));dirty=false;render();notify(`排序已儲存（${result?.count??0} 件，變動 ${result?.updated??0} 件）。前台約 1 分鐘內更新。`)});
 $('sortClose').onclick=()=>{if(dirty&&!doc.defaultView.confirm('順序還沒儲存，確定關閉？'))return;$('sortDialog').close()};
 return {open,get groups(){return groups}};
}
