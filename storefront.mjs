import {readCatalogView,catalogViewUrl,detailViewUrl} from './catalog-view-url.mjs';
import {watchDetailPrice} from './detail-price-bar.mjs';
import {getSearchSuggestions,applySearchSuggestion} from './search-suggestions.mjs';
import {PAGE_SIZE,matchesOffer,contactAction,pricesReversed} from './catalog-browse.mjs';
import {initPhotoZoom} from './photo-zoom.mjs';
import {syncPageMeta} from './page-meta.mjs';
import {createCheckoutEntry} from './checkout-entry.mjs';
import {itemState,accountNote} from './checkout-service.mjs';
import {isBundle} from './bundle-info.mjs';
import {purchaseRows} from './purchase-info.mjs';
import {localizedDescription} from './description-en.mjs';
import {storageBlocked} from './page-storage.mjs';
import {buyNowCheck,buyNowStopText,saveBuyNow,BUY_NOW_URL} from './buy-now.mjs';
import {orderRules} from './order-rules.mjs';
import {foreignDeadline} from './checkout-deadline-text.mjs';
import {DEFAULT_MAX_UNITS,maxUnitsFrom,orderUnits} from './order-limits.mjs';
import {backgroundsForProduct,loadBackgroundRecords} from './product-backgrounds.mjs';
import {productShareLink} from './product-link.mjs';
import {setProductName} from './product-name-wrap.mjs';
import {siteDiscount,foldText} from './discounts.mjs';
import {taipeiShort} from './checkout-service.mjs';
import {tr,trNumber,trf,trCount,t,getLocale,localeTag,setLocale,productName,productDescription,bindStaticTranslations} from './storefront-locale.mjs';
import {displayName,nameNote,useLocalNames} from './product-display-name.mjs';
import {localProductName,localPokemonHint} from './product-local-names.mjs';
import {catalogOrderMode} from './catalog-order-mode.mjs';
import {createCatalogRetry,createBackoff,createReturnCheck} from './catalog-retry.mjs';
import {catalogBackupNotice,orderStateNotice,productCheckNotice} from './catalog-backup-notice.mjs';
import {applyContactLink,initContactLinks,syncMemberWidth} from './contact.mjs';
import {initAnalytics} from './analytics.mjs';
import {loadCatalogWithFallback,imageURL,detailImageURL,imageFallbackURL,tagsFor,RECENT_STOCK_TAG,searchMatch,inquiryText,displayStatus,stockLabel,sortByFirstPublication} from './storefront-service.mjs';
import {initHomeRefresh} from './home-refresh.mjs';
import './region-carousel.mjs';
import {sortStorefrontManual} from './product-sort-groups.mjs';
import {cardFrame} from './card-crops.mjs';
import {initMenu,initHeaderFit,cardMarks,isMaster} from './showcase.mjs';
import {applyShowcaseText} from './showcase-text.mjs';
import {WATCHLIST_KEY,readWatchlist,isWatched,toggleWatch,removeWatch,watchRow} from './watchlist.mjs';
import {createStoredList,parseCart,addToCart,setCartQty,removeFromCart,watchStorage} from './cart-store.mjs';
import {signInURL} from './signin-return.mjs';
const $=id=>document.getElementById(id),money=v=>v==null?t('請洽詢'):'NT$ '+v.toLocaleString('zh-TW');
const translatePage=bindStaticTranslations();
// 開著商品詳情時分頁標題用商品名，關閉就還原；說明和分享標題跟著語言換。
function syncTitle(){if(active&&$('detailDialog').open)document.title=displayName(active)+(getLocale()==='zh'?'｜':' | ')+'Wu Jacky Pokémon GO'}
function translateStatic(){translatePage();syncPageMeta('shop',getLocale());syncTitle()}
translateStatic();initContactLinks();syncMemberWidth();initMenu();initHeaderFit('(min-width:1200px)');applyShowcaseText();const track=initAnalytics();let searchTimer=null,lastSearch='',messageTimer=null;
const statusLabels={available:'可供貨',low_stock:'庫存偏低',sold_out:'已售罄',inquiry_only:'供貨待確認',coming_soon:'即將推出'};
let products=[],selected=new Set(),active=null,quantity=1,cart=[],watch=[];
function el(tag,text,cls){const n=document.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n}
useLocalNames(localProductName,localPokemonHint);
// 日文、韓文名稱下面用小字留英文原名；其他語言沒有這一行。
const englishLine=p=>{const [text,lang]=nameNote(p);if(!text)return [];const n=el('small',text,'name-original');n.lang=lang;return [n]};
function button(text,fn,cls='btn'){const b=el('button',text,cls);b.type='button';b.onclick=fn;return b}
const CART_KEY='wj_live_inquiry_cart_v1';
const cartStore=createStoredList({storage:()=>localStorage,key:CART_KEY,parse:parseCart});
const watchStore=createStoredList({storage:()=>localStorage,key:WATCHLIST_KEY,parse:raw=>readWatchlist({getItem:()=>raw})});
function changeCart(change){cartStore.update(change);renderCart()}
const previewCovers=new Map();
// The whole photo is a button: include its visible status and any replacement badge.
function labelMedia(media,p){
 const text=Array.from(media.children,n=>n.textContent).filter(Boolean).join(' ');
 media.setAttribute('aria-label',text+' · '+tr('查看商品：','View product: ')+displayName(p));
}
// 卡片圖片：放大或拼貼、反光、大師球和套組標示。
function dressCard(media,p){
 const photo=media.querySelector('img.cover');if(photo?.parentElement===media)cardFrame(photo,p.images[0].path);
 const marks=cardMarks(p);if(marks){media.append(' ',marks);labelMedia(media,p)}media.classList.toggle('is-master',isMaster(p));
}
function replaceCover(old,next,p){
 const media=old.closest('.product-media');
 old.replaceWith(next);
 if(media)labelMedia(media,p);
}
function cover(p,image=p.images[0],full=false){const url=image&&(full?detailImageURL(image.path):imageURL(image.path));if(!url){const preview=previewCovers.get(p.id);if(preview){const box=el('div',null,'cover bg-preview'),img=document.createElement('img');img.src=preview.image;img.alt=(getLocale()==='zh'?preview.name_zh:preview.name_en)+' '+t('背景示意圖');img.loading='lazy';img.onerror=()=>{previewCovers.delete(p.id);replaceCover(box,cover(p,null),p)};box.append(img,el('span',t('背景示意圖'),'preview-badge'));return box}const box=el('div',null,'cover noimage');box.append(el('span','◓'),el('small',t('商品圖片整理中')));return box}const img=document.createElement('img');img.src=url;img.alt=getLocale()!=='zh'?displayName(p):(image.alt||displayName(p));img.className='cover';img.loading='lazy';img.decoding='async';img.onerror=()=>{const next=full&&imageURL(image.path)!==url?imageURL(image.path):imageFallbackURL(image.path);if(next&&next!==img.src&&!img.dataset.fallback){img.dataset.fallback='1';img.src=next;return}replaceCover(img,cover({...p,images:[]},null),p)};return img}
function status(p){const state=displayStatus(p);return el('span',t(statusLabels[state]||'供貨待確認'),'status '+(state==='sold_out'?'sold':['inquiry_only','coming_soon','low_stock'].includes(state)?'inquiry':''))}
function stock(p){const label=stockLabel(p,getLocale());return el('span',label.text,'stock-badge stock-'+label.tone)}
function orderedFilterTags(){const counts=new Map();for(const p of products)for(const tag of new Set(tagsFor(p)))counts.set(tag,(counts.get(tag)??0)+1);const rest=[...counts.keys()].filter(t=>t!==RECENT_STOCK_TAG).sort((a,b)=>counts.get(b)-counts.get(a));return counts.get(RECENT_STOCK_TAG)?[RECENT_STOCK_TAG,...rest]:rest}
const offers=el('div',null,'offer-filters'),onlyStock=el('input'),floor=el('input'),ceiling=el('input');
const stockToggle=el('label'),stockCaption=el('span');
onlyStock.type='checkbox';
stockToggle.append(onlyStock,stockCaption);
let priceTyping=0;const applyPrices=()=>{if(!priceTyping)return;clearTimeout(priceTyping);priceTyping=0;renderProducts()};
for(const field of [floor,ceiling]){
 field.type='number';field.min='0';field.inputMode='numeric';
 // 數字還沒打完時不提示價格填反、也不清空商品：停 0.6 秒或離開欄位才套用。
 field.oninput=()=>{clearTimeout(priceTyping);priceTyping=setTimeout(applyPrices,600)};field.onchange=applyPrices;
}
onlyStock.onchange=()=>renderProducts();
offers.append(stockToggle,el('span','NT$'),floor,el('span','–'),ceiling);
$('filters').before(offers);
const view=readCatalogView(location.href);
onlyStock.checked=view.onlyStock;floor.value=view.min;ceiling.value=view.max;$('sort').value=view.sort;
selected=new Set(view.tags);
function replaceCatalogUrl(url){
 if(url.href!==location.href)try{history.replaceState(history.state,'',url)}catch{}
}
function resetOffers(){onlyStock.checked=false;floor.value=ceiling.value=''}
function offerValues(){return {onlyStock:onlyStock.checked,min:floor.value,max:ceiling.value}}
function translateOffers(){
 stockCaption.textContent=tr('只看有貨','In stock only');
 for(const [field,label] of [[floor,tr('最低價','Min')],[ceiling,tr('最高價','Max')]]){
  field.placeholder=label;field.setAttribute('aria-label',label+' (NT$)');
 }
}
// 備援資料時不能結帳：每張卡和詳情都改成 LINE 詢問，和上方橫幅說法一致。
const askAction=p=>contactAction(p)??(snapshotAt&&p.status!=='coming_soon'?'LINE 詢問':null);
function contactButton(p,cls){
 const label=t(askAction(p));
 const link=applyContactLink(el('a',null,cls),label);
 link.setAttribute('aria-label',label+' · '+displayName(p));
 return link;
}
function renderActiveFilters(){const box=$('activeFilters');box.replaceChildren();const term=$('search').value.trim();if(!term&&!selected.size&&!onlyStock.checked&&!floor.value&&!ceiling.value){box.hidden=true;return}box.append(el('span',tr('目前篩選：','Filters: '),'active-filters-label'));const chip=(label,remove)=>{const b=button(label+' ×',()=>{remove();renderFilters();renderProducts()},'active-filter');b.setAttribute('aria-label',tr('移除篩選：','Remove filter: ')+b.textContent);box.append(b)};if(onlyStock.checked)chip(stockCaption.textContent,()=>onlyStock.checked=false);
 if(floor.value)chip('≥ NT$ '+floor.value,()=>floor.value='');
 if(ceiling.value)chip('≤ NT$ '+ceiling.value,()=>ceiling.value='');
 if(term)chip('「'+term+'」',()=>{$('search').value=''});for(const tag of selected)chip(t(tag),()=>selected.delete(tag));box.append(button(tr('清除全部','Clear all'),()=>{$('search').value='';selected.clear();resetOffers();renderFilters();renderProducts()},'active-filter-clear'));box.hidden=false;box.classList.toggle('keyword-only',!!term&&!selected.size&&!onlyStock.checked&&!floor.value&&!ceiling.value)}
let moreFilters=false;
function renderFilters(){const box=$('filters');box.replaceChildren();box.append(button(t('全部'),()=>{selected.clear();resetOffers();renderFilters();renderProducts()},'chip'+(!selected.size?' active':'')));const compactFilters=matchMedia('(max-width:700px)').matches,allTags=orderedFilterTags(),COMMON=5;for(const tag of [...selected])if(!allTags.includes(tag))selected.delete(tag);box.classList.toggle('expanded',!compactFilters||moreFilters);const shown=compactFilters&&!moreFilters?allTags.filter((tag,i)=>i<COMMON||selected.has(tag)):allTags;for(const tag of shown){const b=button(t(tag),()=>{selected.has(tag)?selected.delete(tag):selected.add(tag);renderFilters();renderProducts()},'chip'+(selected.has(tag)?' active':''));b.setAttribute('aria-pressed',String(selected.has(tag)));box.append(b)}if(compactFilters&&allTags.length>COMMON){const hidden=allTags.length-shown.length;const more=button(moreFilters?t('收合分類'):t('更多分類')+(hidden?' +'+hidden:''),()=>{moreFilters=!moreFilters;renderFilters()},'chip chip-more');more.setAttribute('aria-expanded',String(moreFilters));box.append(more)}}
let cartCountNormal='';
let addedName='';
function paintCartCount(normal){if(normal!=null)cartCountNormal=normal;const el=$('cartCount');if(!el)return;if(addedName&&!$('cartbar').hidden){el.textContent=tr('已加入：','Added: ')+addedName;el.classList.add('cart-added')}else{el.textContent=cartCountNormal;el.classList.remove('cart-added')}}
function noticeHitsClickable(box){const a=box.getBoundingClientRect();if(a.width<=0||a.height<=0)return true;for(const el of document.querySelectorAll('button,a')){if(el===box||box.contains(el))continue;const b=el.getBoundingClientRect();if(b.width<=0||b.height<=0)continue;if(a.left<b.right&&a.right>b.left&&a.top<b.bottom&&a.bottom>b.top)return true}return false}
function announceAdded(p){clearTimeout(messageTimer);const box=$('catalogMessage');if($('cartbar')&&!$('cartbar').hidden){box.hidden=true;addedName=displayName(p);paintCartCount();messageTimer=setTimeout(()=>{addedName='';paintCartCount()},2500);return}addedName='';box.textContent=tr('已加入購物車：','Added to cart: ')+displayName(p);box.hidden=false;placeCatalogMessage();messageTimer=setTimeout(()=>{box.hidden=true},2500)}
function placeCatalogMessage(){const box=$('catalogMessage');if(!box||box.hidden)return;box.style.left='auto';box.style.right='12px';box.style.bottom='auto';box.style.transform='none';box.style.maxWidth='min(280px, calc(100vw - 24px))';const cart=$('headerCart')?.getBoundingClientRect();const header=document.querySelector('header')?.getBoundingClientRect();const spots=[];if(cart&&cart.bottom>0&&cart.top<innerHeight)spots.push(Math.round(cart.bottom+8));if(header&&header.bottom>0&&header.bottom<innerHeight-48)spots.push(Math.round(header.bottom+8));spots.push(12, Math.max(12, innerHeight-72));for(const top of spots){box.style.top=top+'px';if(!noticeHitsClickable(box))return}box.style.top='12px'}
$('catalogMessage')?.addEventListener('click',()=>{clearTimeout(messageTimer);$('catalogMessage').hidden=true});
function fromBackground(){try{return sessionStorage.getItem('wj_from_bg')==='1'}catch{return false}}
function addToInquiry(p,amount=1){if(!p||p.status==='coming_soon')return;track('cart_add',p.id);if(fromBackground())track('bg_cart_add',p.id);changeCart(list=>addToCart(list,p.id,amount));announceAdded(p)}
// Watchlist v1: local to this browser, never mixed with the cart.
const watchAria=(p,on)=>(on?t('從追蹤清單移除：'):t('加入追蹤清單：'))+displayName(p);
function paintHeart(b,p){const on=isWatched(watch,p.id);b.textContent=on?'♥':'♡';b.classList.toggle('on',on);b.setAttribute('aria-pressed',String(on));b.setAttribute('aria-label',watchAria(p,on))}
function paintDetailWatch(){const b=$('detailWatch');if(!b||!active)return;const on=isWatched(watch,active.id);b.textContent=on?t('♥ 已追蹤（再點一次取消）'):t('♡ 加入追蹤清單');b.setAttribute('aria-pressed',String(on));b.setAttribute('aria-label',b.textContent+' · '+displayName(active))}
function renderWatchBadge(){$('headerWatchCount').textContent=String(watch.length)}
function changeWatch(change){watchStore.update(change);paintWatch()}
function paintWatch(){watch=watchStore.read();renderWatchBadge();for(const b of document.querySelectorAll('[data-watch-id]')){const p=products.find(p=>p.id===b.dataset.watchId);if(p)paintHeart(b,p)}paintDetailWatch();if($('watchDialog').open)renderWatch()}
function toggleWatchFor(p){if(!p)return;const on=isWatched(watch,p.id);changeWatch(list=>isWatched(list,p.id)===on?toggleWatch(list,p.id):list)}
function renderWatch(){
 const box=$('watchItems');box.replaceChildren();
 if(!watch.length){box.append(el('p',t('追蹤清單目前是空的，點商品上的愛心就能加入。'),'muted'));return}
 const labels={available:'可供貨',sold_out:'已售罄',coming_soon:'即將推出'};
 for(const row of watch.map(i=>watchRow(i,products))){
  const item=el('div',null,'watchitem'),thumb=el('div',null,'watch-thumb'),info=el('div'),meta=el('div',null,'watch-meta'),actions=el('div',null,'watch-actions');
  if(row.product){const p=row.product;thumb.append(cover(p));info.append(setProductName(el('strong'),displayName(p)),...englishLine(p));meta.append(el('span',money(p.price),'muted'),el('span',t(labels[row.state]),'status'+(row.state==='sold_out'?' sold':row.state==='coming_soon'?' inquiry':'')));
   const add=button(t('加入購物車'),()=>addToInquiry(p),'btn');add.disabled=!row.canAdd;add.setAttribute('aria-label',t('加入購物車：')+displayName(p));actions.append(askAction(p)?contactButton(p,'btn'):add)}
  else{thumb.append(el('span','◓','muted'));info.append(el('strong',t('這項商品已下架')));meta.append(el('span',t('已下架'),'watch-removed'))}
  const remove=button(t('移除'),()=>changeWatch(list=>removeWatch(list,row.item.id)),'btn alt');remove.setAttribute('aria-label',row.product?t('移除')+' · '+displayName(row.product):t('移除')+' · '+t('這項商品已下架'));actions.append(remove);
  info.append(meta);item.append(thumb,info,actions);box.append(item);
 }
}
// 九大地區橫幅放在第一整列商品後面，第一列商品留在首屏（手機 Jacky V3 P1-1；桌機 2026-12-22 起相同）。
// 有搜尋字時收起橫幅，結果直接接在搜尋與篩選下面；清除搜尋就放回原位。
const shopRegions = $('shopRegions');
const productGrid = $('products');

function positionShopRegions() {
 const searching = !!$('search').value.trim();
 shopRegions.hidden = searching;
 document.body.classList.toggle('catalog-searching', searching);
 const leadingCards = productGrid.querySelectorAll(':scope > .card');
 // 欄數依目前寬度計算，不在列中間留空格。
 const cols = (getComputedStyle(productGrid).gridTemplateColumns || '').split(' ').filter(c => c && c !== 'none').length || 2;
 const anchor = leadingCards[Math.min(cols, leadingCards.length) - 1] ?? productGrid;
 if (anchor.nextElementSibling !== shopRegions) anchor.after(shopRegions);
}

// 只在欄數真的改變時重排，手機網址列伸縮（高度變化）不動。
let catalogWidth = innerWidth;
addEventListener('resize', () => { syncDetailBuyBar(); if (innerWidth === catalogWidth) return; catalogWidth = innerWidth; positionShopRegions(); });
positionShopRegions();

let pageLimit=PAGE_SIZE,lastQuery='',lastAddressView='';
const moreProducts=el('button','','btn alt more-products');
moreProducts.type='button';
productGrid.after(moreProducts);
moreProducts.hidden=true;
function appendSearchSuggestions(empty,offersNow,resultCount){
 const input=$('search');
 const candidates=products.filter(p=>matchesOffer(p,offersNow)&&[...selected].every(tag=>tagsFor(p).includes(tag)));
 const suggestions=getSearchSuggestions(input.value,{products:candidates,resultCount,locale:getLocale()});
 if(!suggestions.length)return;
 const wrapper=el('div',null,'search-suggestions');
 wrapper.append(el('p',tr('試試以下搜尋詞：','Try these searches:')));
 const buttons=el('div',null,'search-suggestion-buttons');
 for(const term of suggestions)buttons.append(button(term,()=>applySearchSuggestion(input,term),'chip'));
 wrapper.append(buttons);
 empty.append(wrapper);
}
// 0 件時提供「清除搜尋，查看全部商品」：沿用「清除」按鈕，一併清掉搜尋、分類與篩選（Dot 品管 12/15）。
function appendShowAll(empty){
 if(!products.length)return;
 const wrap=el('p',null,'empty-show-all');
 wrap.append(button(tr('清除搜尋，查看全部商品','Clear search and show all products'),()=>{$('reset').click();$('search').focus({preventScroll:true})},'btn alt'));
 empty.append(wrap);
}
function renderProducts(){
 translateOffers();
 const offersNow=offerValues();
 const view={...offersNow,sort:$('sort').value,tags:[...selected]};
 if(JSON.stringify(view)!==lastAddressView){
  lastAddressView=JSON.stringify(view);
  replaceCatalogUrl(catalogViewUrl(location.href,view));
 }
 const query=JSON.stringify([$('search').value,[...selected],$('sort').value,offersNow]);
 if(query!==lastQuery){lastQuery=query;pageLimit=PAGE_SIZE}
 moreProducts.hidden=true;moreProducts.onclick=null;
 renderActiveFilters();const list=products.filter(p=>matchesOffer(p,offersNow)&&searchMatch(p,$('search').value)&&[...selected].every(t=>tagsFor(p).includes(t)));
 const sort=$('sort').value;if(sort==='newest')sortByFirstPublication(list);if(sort==='manual')sortStorefrontManual(list);if(sort.startsWith('price'))list.sort((a,b)=>a.price==null?b.price==null?0:1:b.price==null?-1:sort==='price-low'?a.price-b.price:b.price-a.price);if(sort==='name')list.sort((a,b)=>displayName(a).localeCompare(displayName(b),localeTag()));
 const stillLoading=!catalogReady;$('count').textContent=stillLoading?'':trCount('{n} 件商品',list.length===1?'{n} product':'{n} products',list.length).replace('{n}',list.length);const box=$('products');box.replaceChildren();
 // 目錄還沒讀完：還不知道有沒有，不說 0 件。
 if(!list.length&&stillLoading){if(!catalogFailed)box.append(el('p',t('正在載入商品…'),'empty catalog-loading'));positionShopRegions();return}
 if(!list.length&&products.length&&pricesReversed(offersNow)){const empty=el('div',null,'empty price-reversed');empty.append(el('h2',tr('最低價比最高價還高，請把兩個價格對調。','The minimum price is higher than the maximum. Please swap the two prices.')),button(tr('對調價格','Swap prices'),()=>{[floor.value,ceiling.value]=[ceiling.value,floor.value];renderFilters();renderProducts();$('count').scrollIntoView({block:'nearest'})},'btn'));box.append(empty);positionShopRegions();return}
 if(!list.length){const empty=el('div',null,'empty');empty.append(el('h2',products.length?t('沒有符合的商品'):t('商品陸續整理中')),el('p',products.length?t('試試其他名稱或分類。'):t('新商品會陸續上架，歡迎稍後回來查看。')));if(products.length&&$('search').value.trim()&&!/\s/.test($('search').value.trim()))empty.append(el('p',t('也可以把關鍵字用空格分開搜尋，例如「櫻花 四季鹿」。'),'muted'));appendSearchSuggestions(empty,offersNow,list.length);appendShowAll(empty);const link=applyContactLink(el('a','','line-link'),t('透過官方 LINE 詢問'));empty.append(link);box.append(empty);positionShopRegions();return}
 const appendPage=start=>{
 for(const p of list.slice(start,pageLimit)){
  const card=el('article',null,'card'+(p.status==='sold_out'?' card-sold-out':'')),body=el('div',null,'cardbody'),media=button('',()=>openDetail(p),'product-media');media.append(cover(p),status(p));labelMedia(media,p);dressCard(media,p);if(start===0&&box.childElementCount<2){const photo=media.querySelector('img');if(photo){photo.loading='eager';photo.fetchPriority='high'}}
  const tags=el('div',null,'product-tags');for(const tag of tagsFor(p)){const tone=tag.includes('背景')?' tag-background':tag==='色違'?' tag-shiny':tag===RECENT_STOCK_TAG?' tag-new':tag.includes('LV.1')?' tag-level':'';tags.append(el('span',t(tag),'product-tag'+tone))}
  const purchase=el('div',null,'card-purchase'),price=el('div',null,'price');if(p.price!=null){price.append(el('small','NT$'),el('strong',p.price.toLocaleString('zh-TW')))}else{price.classList.add('price-inquiry');price.textContent=t('請洽詢')}
  purchase.append(price,stock(p));const actions=el('div',null,'card-actions'),detail=button(t('查看商品'),()=>openDetail(p),'btn alt');
  const label=p.status==='coming_soon'?t('即將推出'):p.status==='sold_out'?tr('詢問補貨','Restock inquiry'):t('加入購物車');const add=button(label,()=>addToInquiry(p),'btn card-add');add.disabled=p.status==='coming_soon';actions.classList.add('card-actions-duo');detail.className='card-detail-link';detail.textContent=t('查看商品詳情 ›');if(canBuyNow(p)){add.textContent=t('加入購物車');actions.append(buyNowButton(p),add,detail)}else actions.append(add,detail);
  // Apply only after the quick-buy layout has selected its final button captions.
  for(const action of [detail,add])action.setAttribute('aria-label',action.textContent+' · '+displayName(p));
  if(askAction(p))add.replaceWith(contactButton(p,'btn card-add'));
  const heading=el('h2',null,'name'),title=setProductName(button('',()=>openDetail(p),'product-title'),displayName(p));
  heading.append(title,...englishLine(p));
  body.append(tags,heading,purchase,actions);const heart=button('',()=>toggleWatchFor(p),'watch-toggle');heart.dataset.watchId=p.id;paintHeart(heart,p);card.append(media,heart,body);box.append(card);
 }
 moreProducts.hidden=pageLimit>=list.length;
 moreProducts.textContent=tr('載入更多商品','Load more products')+' ('+Math.min(pageLimit,list.length)+' / '+list.length+')';
 positionShopRegions();
 };
 moreProducts.onclick=()=>{
  const start=pageLimit;
  pageLimit+=PAGE_SIZE;
  appendPage(start);
  box.querySelectorAll(':scope > .card')[start]?.querySelector('.product-media')?.focus({preventScroll:true});
 };
 appendPage(0);
}
// 「立即購買」(Jacky 12/08, like eBay Buy It Now): only for items that can be self-checked out; tapping the picture still opens the product.
const canBuyNow=p=>checkoutOpen&&itemState(p,1)==='ok';
function buyNowButton(p){const b=button(t('立即購買'),()=>buyNow(p),'btn buy-now');b.setAttribute('aria-label',t('立即購買')+'：'+displayName(p));return b}
let cartReady=false;
// 立即購買（B-CART 12/17）：只結這次選的商品和數量，購物車保留不動；庫存不夠就停下來提示，不改用購物車裡的舊數量或其他商品。
function buyNow(p,amount=1){if(!canBuyNow(p))return openDetail(p);const check=buyNowCheck(p,amount,checkoutOpen,maxUnits,limitKnown);if(!check.ok)return showBuyNowStop(p,check);if(!storageBlocked('sessionStorage')&&saveBuyNow(sessionStorage,p,amount)){location.href=BUY_NOW_URL;return}addToInquiry(p,amount);if($('detailDialog').open)$('detailDialog').close();openInquiry()}
function buyNowStopBox(){let box=$('buyNowStop');if(!box){box=el('p',null,'self-order-notice buy-now-stop');box.id='buyNowStop';box.setAttribute('role','alert');box.hidden=true;$('detailDialog').querySelector('.actions').append(box)}return box}
function showBuyNowStop(p,check){if(!$('detailDialog').open)openDetail(p);const box=buyNowStopBox();box.textContent=trf(...buyNowStopText(check));box.hidden=false}
function hideBuyNowStop(){const box=$('buyNowStop');if(box){box.hidden=true;box.textContent=''}}
function preferTitleBreaks(root){if(!root)return;const walk=document.createTreeWalker(root,NodeFilter.SHOW_TEXT),nodes=[];while(walk.nextNode())nodes.push(walk.currentNode);for(const node of nodes){if(!/[）)]/.test(node.textContent))continue;const frag=document.createDocumentFragment();for(const part of node.textContent.split(/([）)])/)){if(!part)continue;frag.append(part);if(/^[）)]$/.test(part))frag.append(document.createElement('wbr'))}node.replaceWith(frag)}}
function syncDetailBuyBar(){const dialog=$('detailDialog');if(!dialog?.open)return;const bar=dialog.querySelector('.actions');if(bar)dialog.style.setProperty('--detail-buy-bar',`${Math.ceil(bar.getBoundingClientRect().height)}px`)}
function openDetail(p){track('product_view',p.id);active=p;quantity=1;$('quantity').textContent='1';hideBuyNowStop();renderDetail(p);const dialog=$('detailDialog');dialog.classList.remove('price-away');replaceCatalogUrl(detailViewUrl(location.href,p.id));if(!dialog.open)dialog.showModal();syncDetailBuyBar();syncTitle()}
// 從頁尾清單開的詳情多一筆返回紀錄（wjListDetail）：關閉時退回那一筆，不留多餘的紀錄；按瀏覽器返回則只關詳情。
$('detailDialog').addEventListener('close',()=>{if($('detailDialog').open)return;document.title='Wu Jacky Pokémon GO'+(getLocale()==='zh'?'｜':' | ')+t('商品目錄');if(history.state?.wjListDetail){history.back();return}replaceCatalogUrl(detailViewUrl(location.href,null))});
window.addEventListener('popstate',()=>{const id=new URL(location.href).searchParams.get('product'),p=id&&products.find(x=>x.id===id),dialog=$('detailDialog');if(p){if(!dialog.open||active!==p)openDetail(p)}else if(dialog.open)dialog.close()});
// 手機詳情：上方價格捲出畫面後，底部購買列才顯示價格（Dot P2，12/16）；價格還看得到時不重複顯示。沒有價格就不顯示。
watchDetailPrice($('detailDialog'),$('detailPrice'));
// 商品詳情固定一行交付說明（Jacky 12/14 定案）：所有商品一律 Mini PTC 交付；交換需求依交易條款第 15、16 條，不從商品說明判斷。
// 購買須知：公開頁 guide.html（12/14 第三階段），帶語言、跳到 Mini PTC 說明。
const guideHref=(hash='')=>'guide.html?lang='+getLocale()+hash;
// 詳情圖片可以點開放大；沒有照片（整理中、背景示意圖）就照原本顯示。
const photoZoom=initPhotoZoom();
const detailPhoto=()=>$('detailMedia').querySelector('img.cover');
function openDetailPhoto(){const shown=detailPhoto();if(shown)photoZoom.open({src:shown.currentSrc||shown.src,alt:shown.alt,closeLabel:t('關閉'),zoomLabel:tr('放大圖片','View larger')})}
$('detailMedia').addEventListener('click',openDetailPhoto);$('detailZoom')?.addEventListener('click',openDetailPhoto);
function paintDetailZoom(){const b=$('detailZoom');if(!b)return;b.hidden=!detailPhoto();b.setAttribute('aria-label',tr('放大圖片','View larger')+(active?' · '+displayName(active):''))}
// keep：同一件商品換上新資料時，留住客人正在看的那張圖、焦點和手動複製的連結。
let shownImage=null;
function renderDetail(p,keep=false){const at=document.activeElement,focusShot=keep?[...$('detailGallery').children].indexOf(at):-1,first=(keep&&shownImage&&p.images.find(i=>i.path===shownImage.path))||p.images[0];shownImage=first;if(!keep){$('productLinkFallback').hidden=true;$('productLinkStatus').textContent=''}setProductName($('detailName'),displayName(p));preferTitleBreaks($('detailName'));$('detailSku').textContent=nameNote(p)[0]||(getLocale()!=='zh'?p.name:(p.name_en||''));$('detailSku').hidden=!$('detailSku').textContent;$('detailMedia').replaceChildren(cover(p,first,true));paintDetailZoom();$('detailGallery').replaceChildren();for(const image of p.images){const b=button('',()=>{shownImage=image;$('detailMedia').replaceChildren(cover(p,image,true));paintDetailZoom()},'');const img=cover(p,image,false);b.append(img);b.setAttribute('aria-label',getLocale()!=='zh'?displayName(p):image.alt||t('查看另一張商品圖片'));$('detailGallery').append(b)}if(focusShot>=0)$('detailGallery').children[focusShot]?.focus({preventScroll:true});if(!p.images.length)$('detailGallery').append(el('p',tr('圖片僅供參考，以名稱及說明為準。','Images are for reference only; the item name and description prevail.'),'image-note'));$('detailStatus').replaceWith(Object.assign(status(p),{id:'detailStatus'}));$('detailPrice').textContent=money(p.price);$('detailBarPrice').textContent=money(p.price);$('detailStock').replaceWith(Object.assign(stock(p),{id:'detailStock'}));$('detailDeliveryText').textContent=t('📦 Mini PTC｜透過 LINE 交付｜');$('openBuyGuide').href=guideHref('#mini-ptc');$('detailTags').textContent=tagsFor(p).map(tag=>t(tag)).join(' ／ ');$('detailDescription').textContent=localizedDescription(p,getLocale());$('addCart').disabled=p.status==='coming_soon';$('addCart').textContent=p.status==='coming_soon'?t('即將推出'):p.status==='sold_out'?tr('詢問補貨','Restock inquiry'):t('加入購物車');const ask=askAction(p);
 const actions=$('addCart').closest('.actions');
 actions.querySelector('.detail-contact')?.remove();
 $('addCart').hidden=!!ask;
 actions.querySelector('.qty').hidden=!!ask;
 if(ask)actions.append(contactButton(p,'btn detail-contact'));
 renderDetailBackgrounds(p);paintDetailWatch();paintProductCheck();$('buyNow').hidden=!canBuyNow(p);paintDetailInfo();syncDetailBuyBar()}
// 「買了會收到什麼」：放在購買按鈕下方，不把價格和按鈕往下推。詳情一塊、購物車一塊，共用 purchase-info.mjs。
let checkoutConfig=null,discountTimer=null;
// 全館折扣說明：設定裡有進行中的全館折扣才出現，時間到就收起。店主寫的那句話只有中文，其他語言只顯示固定的翻譯。
function paintSiteDiscount(){clearTimeout(discountTimer);const site=siteDiscount(checkoutConfig?.discounts),vars=site&&{n:getLocale()==='zh'?foldText(site.percent).replace(' 折',''):site.percent,t:taipeiShort(site.ends_at)};let box=$('siteDiscount');
 if(!site){box?.remove();$('cartDiscount')?.remove();return}
 if(!box){box=el('p',null,'site-discount');box.id='siteDiscount';$('selfOrderNotice').before(box)}
 box.replaceChildren(...(getLocale()==='zh'&&site.text?[el('strong',site.text)]:[]),el('span',trf('全館 {n} 折，結帳時自動計算，到 {t}（台灣時間）。海外付款以報價為準。','{n}% off everything, applied at checkout. Ends {t} (Taiwan time). Overseas payments follow our quote.',vars)));
 let note=$('cartDiscount');if(!note){note=el('p',null,'cart-discount');note.id='cartDiscount';$('checkoutBox').prepend(note)}
 note.textContent=trf('結帳時自動套用全館 {n} 折','{n}% off is applied at checkout',vars);
 const left=Date.parse(site.ends_at)-Date.now();if(left<2147483647)discountTimer=setTimeout(paintSiteDiscount,left+1000)}
const signedIn=()=>{try{return !!localStorage.getItem('wj_member_session_v1')}catch{return false}};
// 結帳頁只有中文和英文：其他語言的客人按結帳前先知道。
const ENGLISH_CHECKOUT='結帳頁目前只有中文和英文，下一步會以英文顯示。',checkoutInEnglish=()=>!['zh','en'].includes(getLocale());
function paintPurchaseInfo(id,after,p,buyable){let box=$(id);if(!box){box=el('section',null,'purchase-info');box.id=id;box.setAttribute('aria-labelledby',id+'Title');(after.closest('.actions')??after).after(box)}
 const title=el('h3',tr('買了會收到什麼','What you will receive')),list=el('dl');title.id=id+'Title';
 for(const row of purchaseRows(p,{config:checkoutConfig,signedIn:signedIn(),buyable})){const text=el('dd');if(row.note)text.append(el('strong',trNumber(row.note)),' ');text.append(tr(...row.text));
  if(row.key==='account'){const a=el('a',tr('註冊／登入','Sign up / Sign in'));a.href='account.html';text.append(' ',a)}for(const l of row.links||[]){const a=el('a',tr(...l.text)+' ↗');a.href=guideHref(l.hash);text.append(' ',a)}list.append(el('dt',tr(...row.label)),text)}
 if(buyable&&checkoutInEnglish()&&id==='detailInfo')list.append(el('dt',tr('語言','Language')),el('dd',t(ENGLISH_CHECKOUT)+' '+foreignDeadline(checkoutConfig,getLocale())));
 const guide=el('a',tr('交貨時間請看購買須知 ↗','Delivery times: see Before you buy ↗'),'guide-link');guide.href=guideHref('#faq-delivery');box.replaceChildren(title,list,guide)}
function paintDetailInfo(){if(active)paintPurchaseInfo('detailInfo',$('buyNow'),active,canBuyNow(active))}
function renderDetailBackgrounds(p){const host=$('detailBackgrounds');host.replaceChildren();host.hidden=true;loadBackgroundRecords().then(records=>{if(active!==p)return;const list=backgroundsForProduct(records,p.id);host.replaceChildren();if(!list.length)return;host.append(el('p',tr('出現在這些背景','Featured backgrounds'),'muted'));for(const b of list){const a=el('a',(getLocale()==='zh'?b.name_zh:b.name_en)+'｜'+b.id,'detail-background-link');a.href='backgrounds.html?background='+encodeURIComponent(b.id)+'&lang='+getLocale();host.append(a)}host.hidden=false}).catch(()=>{})}
function invalidateCopy(){$('manualCopy').hidden=true;$('inquiryText').value='';$('copyStatus').textContent=''}
let checkoutOpen=false,checkoutEnabled=false,catalogReady=false,checkoutState='loading',entryBehind=false,maxUnits=DEFAULT_MAX_UNITS,limitKnown=false; // limitKnown：上限是不是真的從設定讀到，沒讀到就不顯示數字； maxUnits：一筆訂單件數上限，來自結帳設定 max_units（order-limits.mjs）
function syncOrderMode(){
 checkoutOpen=catalogOrderMode(checkoutEnabled,catalogReady,snapshotAt);
 $('selfOrderNotice').hidden=!checkoutOpen;
 $('backupBanner').hidden=!snapshotAt;
 paintOrderState();
 if(active)$('buyNow').hidden=!canBuyNow(active);
 paintDetailInfo();
 if(!checkoutOpen){
  cartReady=false;
  $('barCheckout').hidden=true;
  $('checkoutBox').hidden=true;
  $('checkoutLink').removeAttribute('href');
 }
}
// 店主暫停／結帳設定讀不到：只在即時商品資料正常時顯示；備份模式只顯示備份橫幅，避免兩種訊息並存。
// 原本就能買時，背景重讀設定不說話：和「支援 24 小時自助結帳」不衝突，商品也不會往下移。不能買時才說正在確認。
function paintOrderState(){const box=$('orderStateNotice');if(!box)return;const live=catalogReady&&snapshotAt===null,state=!live||checkoutOpen?'':!entryBehind?checkoutState:entryRetry.done()?'error':'checking',text=orderStateNotice(state);if(box.hidden===!text&&box.textContent===text)return;keepCardInView(()=>{box.textContent=text;box.hidden=!text})}
// Two-section cart (Jacky 12/08, like eBay): items that can be checked out are paid now; the rest wait in「需要先處理」and stay in the cart.
function needsMemberLogin(){return checkoutOpen&&!signedIn()&&checkoutConfig?.allow_guest_checkout!==true}
function checkoutHref(){return needsMemberLogin()?signInURL(location.search):'checkout.html'}
function checkoutLabel(){return needsMemberLogin()?t('登入後結帳 →'):t('前往結帳 →')}
function renderCheckoutBox(ok,blocked,units=0){const visible=checkoutOpen&&ok>0,over=visible&&units>maxUnits,show=visible&&!over,link=$('checkoutLink');cartReady=show;$('barCheckout').hidden=!show;$('checkoutBox').hidden=!visible;
 const label=checkoutLabel();link.textContent=label;$('barCheckout').textContent=label;
 if(show){link.setAttribute('href',checkoutHref());link.removeAttribute('aria-disabled');link.removeAttribute('tabindex')}else{link.removeAttribute('href');link.setAttribute('aria-disabled','true');link.setAttribute('tabindex','-1')}
 link.classList.toggle('disabled',!show);$('checkoutHint').textContent=over&&!limitKnown?t('商品件數超過單筆訂單上限，請先減少數量再結帳。'):over?trf('一筆訂單最多 {n} 件，可結帳的商品目前共 {m} 件，請先減少數量再結帳。','One order can have at most {n} items; {m} are ready now. Lower the quantity before checking out.',{n:maxUnits,m:units}):!show?'':blocked?trf('只結上面 {n} 件；「需要先處理」的商品會留在購物車。','Checks out the {n} item(s) above; items that need attention stay in your cart.',{n:ok}):t(signedIn()||checkoutConfig?.allow_guest_checkout===true?'付款方式在下一步選擇。':'結帳前需先登入會員。');
 if(show&&checkoutInEnglish())$('checkoutHint').append(el('span',' '+t(ENGLISH_CHECKOUT)+' '+foreignDeadline(checkoutConfig,getLocale()),'checkout-lang'));
 if(show)paintPurchaseInfo('cartInfo',$('checkoutHint'),null,true);if($('cartInfo'))$('cartInfo').hidden=!show;
 const lineMode=!checkoutOpen||(!ok&&cart.length>0);if(lineMode!==lastLineMode){if(lineMode||!lineBusy())$('lineBox').open=lineMode;lastLineMode=lineMode}}
// 客人正在寫備註或手動複製：不自動收起來。
let copyHeld=false;
const lineBusy=()=>copyHeld||$('lineBox').contains(document.activeElement)||!!$('orderNote').value.trim();
// 資料更新造成的重畫：手動複製的文字用新資料重算，不清空，焦點留在原處。
function refreshCart(){const at=document.activeElement,inLine=$('lineBox').contains(at),said=$('copyStatus').textContent;copyHeld=!$('manualCopy').hidden;try{renderCart();if(!copyHeld||!cart.length)return;$('inquiryText').value=inquiryText(products,cart,$('orderNote').value,getLocale());$('manualCopy').hidden=false;$('copyStatus').textContent=said;if(at===$('inquiryText'))selectText();else if(inLine)at.focus({preventScroll:true})}finally{copyHeld=false}}
let lastLineMode=null; // only auto-open/close when the situation changes, so a box the buyer opened stays open while they edit quantities
function cartFix(p,item,state){const box=el('div',null,'cart-fix'),line=()=>{const a=applyContactLink(el('a','','btn alt cart-fix-line'),p.status==='sold_out'||state==='unavailable'?t('LINE 詢問補貨'):t('LINE 詢問'));return a};
 if(state==='short'&&p.stock_quantity>0){box.append(el('p',isBundle(p)?trf('🟠 庫存只剩 {n} 套，你選了 {m}','🟠 Only {n} set(s) left; you chose {m}',{n:p.stock_quantity,m:item.qty}):trf('🟠 庫存只剩 {n} 帳，你選了 {m}','🟠 Only {n} left; you chose {m}',{n:p.stock_quantity,m:item.qty}),'cart-reason cart-reason-short'),button(trf('改成 {n}','Change to {n}',{n:p.stock_quantity}),()=>changeCart(list=>setCartQty(list,item.id,()=>p.stock_quantity)),'btn cart-fix-btn'))}
 else if(p.status==='sold_out'||state==='unavailable'||state==='short'){box.append(el('p',p.status==='sold_out'||p.stock_quantity===0?t('🔴 已售完'):t('🔴 暫停供應'),'cart-reason cart-reason-sold'),line())}
 else box.append(el('p',t('⚪ 需要私訊確認價格或數量'),'cart-reason cart-reason-ask'),line());
 return box}
function placeShopFooter(inMain){const footer=document.querySelector('footer.footer'),main=document.querySelector('body.shop-page > main, body.shop-page main');if(!footer||!main)return;if(inMain&&footer.parentElement!==main)main.append(footer);else if(!inMain&&footer.parentElement===main)main.after(footer)}
let shopScrollMode='';
function syncShopScroll(open){const main=document.querySelector('body.shop-page > main');if(!main)return;const mode=open?'main':'window';if(shopScrollMode===mode)return;if(open){const y=window.scrollY||0;window.scrollTo(0,0);main.scrollTop=y}else if(shopScrollMode==='main'){const y=main.scrollTop||0;main.scrollTop=0;window.scrollTo(0,y)}shopScrollMode=mode}
function renderCart(){if(!catalogReady)return;invalidateCopy();cart=cartStore.read().filter(i=>products.some(p=>p.id===i.id));const host=$('cartItems');host.after($('cartTotal'),$('checkoutBox'));host.replaceChildren();let total=0,unknown=false,okTotal=0;const okRows=[],laterRows=[];
 const okUnits=checkoutOpen?orderUnits(cart.filter(i=>itemState(products.find(p=>p.id===i.id),i.qty)==='ok')):0;
 for(const item of cart){const p=products.find(p=>p.id===item.id),state=itemState(p,item.qty),ok=state==='ok',row=el('div',null,'cartitem'),detail=el('div',null,'cartitem-info'),actions=el('div',null,'actions');detail.append(setProductName(el('strong'),displayName(p)),...englishLine(p),el('small',money(p.price==null?null:p.price*item.qty),'cartitem-price'));{const note=accountNote(p);if(note)detail.append(el('small',trNumber(note),'cart-account-note'))}if(!checkoutOpen&&p.status==='sold_out')detail.append(el('small',t('已售罄，請確認能否補貨'),'cart-flag'));
  const minus=button('−',()=>changeCart(list=>setCartQty(list,item.id,q=>q-1)),'btn alt');minus.setAttribute('aria-label',t('減少數量')+' · '+displayName(p));minus.disabled=item.qty<=1;const plus=button('＋',()=>changeCart(list=>setCartQty(list,item.id,q=>q+1)),'btn alt');plus.disabled=item.qty>=99||(checkoutOpen&&ok&&((Number.isInteger(p.stock_quantity)&&item.qty>=p.stock_quantity)||okUnits>=maxUnits));plus.setAttribute('aria-label',t('增加數量')+' · '+displayName(p));actions.append(minus,el('span',item.qty,'cart-qty'),plus,button(t('移除'),()=>{track('cart_remove',item.id);changeCart(list=>removeFromCart(list,item.id))},'btn alt'));row.append(detail,actions);
  if(checkoutOpen&&!ok){row.classList.add('cartitem-later');row.append(cartFix(p,item,state));laterRows.push(row)}else{okRows.push(row);if(ok)okTotal+=p.price*item.qty}
  if(p.price==null)unknown=true;else total+=p.price*item.qty}
 const section=(cls,title,rows)=>{const s=el('section',null,'cart-section '+cls);s.append(el('h3',title,'cart-section-title'),...rows);host.append(s);return s};
 if(checkoutOpen&&cart.length){
  if(okRows.length){const title=needsMemberLogin()?trf('✅ 可在登入後結帳（{n} 種商品）','✅ Sign in to check out ({n} item type(s))',{n:okRows.length}):trf('✅ 可結帳（{n} 種商品）','✅ Ready to check out ({n} item type(s))',{n:okRows.length});const s=section('cart-section-ok',title,okRows);$('cartTotal').textContent=t('小計：')+money(okTotal);s.append($('cartTotal'),$('checkoutBox'))}
  else $('cartTotal').textContent='';
  if(laterRows.length)section('cart-section-later',trf('⚠️ 需要先處理（{n} 種商品）','⚠️ Needs attention ({n} item type(s))',{n:laterRows.length}),laterRows).append(el('p',okRows.length?t('這區不會一起結帳，處理好會自動移到上面。'):t('處理好會自動移到「可結帳」。'),'cart-later-note'))}
 else{host.append(...okRows);$('cartTotal').textContent=cart.length?t('小計：')+money(total)+(unknown?t('（不含詢價商品）'):''):''}
 if(!cart.length)host.append(el('p',t('購物車目前是空的，請先回賣場加入商品。'),'muted'));renderCheckoutBox(okRows.length&&checkoutOpen?okRows.length:0,laterRows.length,okUnits);const count=cart.reduce((s,i)=>s+i.qty,0);paintCartCount(checkoutOpen&&laterRows.length?trf('購物車 {n} 件・可結帳 {m} 件','Cart {n} · {m} ready',{n:count,m:cart.filter(i=>itemState(products.find(p=>p.id===i.id),i.qty)==='ok').reduce((s,i)=>s+i.qty,0)}):t('購物車')+' · '+count);$('headerCartCount').textContent=String(count);$('cartbar').hidden=!cart.length;placeShopFooter(!!cart.length);syncShopScroll(!!cart.length);$('copy').disabled=!cart.length;$('clearCart').disabled=!cart.length}
$('search').oninput=()=>{renderProducts();clearTimeout(searchTimer);searchTimer=setTimeout(()=>{const term=$('search').value.trim();if(catalogReady&&term&&term!==lastSearch){lastSearch=term;track(products.some(p=>searchMatch(p,term)&&[...selected].every(t=>tagsFor(p).includes(t)))?'search_results':'search_empty');if(!products.some(p=>searchMatch(p,term)))track.emptyTerm('store',term)}},700)};$('sort').onchange=renderProducts;$('reset').onclick=()=>{$('search').value='';$('sort').value='manual';selected.clear();resetOffers();renderFilters();renderProducts()};$('minus').onclick=()=>{quantity=Math.max(1,quantity-1);hideBuyNowStop();$('quantity').textContent=quantity};$('plus').onclick=()=>{quantity=Math.min(99,quantity+1);hideBuyNowStop();$('quantity').textContent=quantity};$('addCart').onclick=()=>{if(!active||active.status==='coming_soon'||contactAction(active))return;addToInquiry(active,quantity);$('detailDialog').close()};function openInquiry(){renderCart();$('cartDialog').showModal()}$('openCart').onclick=openInquiry;$('barCheckout').onclick=()=>{if(cartReady)location.href=checkoutHref();else openInquiry()};$('buyNow').onclick=()=>{if(active)buyNow(active,quantity)};$('headerCart').onclick=openInquiry;$('headerWatch').onclick=()=>{renderWatch();$('watchDialog').showModal()};$('detailWatch').onclick=()=>toggleWatchFor(active);document.querySelectorAll('[data-close]').forEach(b=>b.onclick=()=>$(b.dataset.close).close());$('clearCart').onclick=()=>{if(confirm(t('確定清空購物車？')))changeCart(()=>[])};$('orderNote').oninput=invalidateCopy;function selectText(){$('inquiryText').focus();$('inquiryText').select();$('inquiryText').setSelectionRange(0,$('inquiryText').value.length)}$('selectInquiry').onclick=selectText;
$('copyProductLink').onclick=async()=>{
 const product=active;
 if(!product)return;
 const locale=getLocale();
 const url=productShareLink(location.href,product.id,locale);
 const text=productName(product,locale)+'\n'+url;
 const fallback=$('productLinkFallback');
 const status=$('productLinkStatus');
 const isCurrent=()=>active===product&&getLocale()===locale&&$('detailDialog').open;
 try{
  await navigator.clipboard.writeText(text);
  if(!isCurrent())return;
  fallback.hidden=true;
  status.textContent=tr('商品連結已複製，可直接分享。','Product link copied. Ready to share.');
 }catch{
  if(!isCurrent())return;
  fallback.hidden=false;
  const field=$('productLinkText');
  field.value=text;
  field.focus();
  field.select();
  status.textContent=t('請在文字框長按全選後複製。');
 }
};
$('copy').onclick=async()=>{if(!cart.length)return;const text=inquiryText(products,cart,$('orderNote').value,getLocale());try{await navigator.clipboard.writeText(text);track('inquiry_copy');$('copyStatus').textContent=t('已複製，可以貼到官方 LINE。')}catch{$('manualCopy').hidden=false;$('inquiryText').value=text;selectText();$('copyStatus').textContent=t('請在文字框長按全選後複製。')}};
let snapshotAt=null;
// Supabase unreachable: the backup catalogue is shown and ordering is paused; say so at the very top.
// 還在讀：說連線較慢；確定讀不到：說明原因並給「重新載入」。
function showBackupBanner(){const b=$('backupBanner');if(!b)return;const text=catalogBackupNotice(snapshotAt,undefined,catalogWaiting),box=$('loadStatus'),again=$('backupReload'),linked=$('detailDialog').open?null:new URL(location.href).searchParams.get('product');
 if($('backupBannerText').textContent!==text)$('backupBannerText').textContent=text;b.hidden=false;if(again){again.hidden=catalogWaiting;if(!again.disabled)again.textContent=t('重新載入')}
 box.dataset.snapshotNotice='1';box.hidden=false;box.textContent=linked&&!products.some(p=>p.id===linked)?productCheckNotice(catalogWaiting):text;paintProductCheck()}
// 開著的商品不在備份裡（可能剛上架）：說正在確認，不說已下架。
function paintProductCheck(){let note=$('detailChecking');const show=!!active&&snapshotAt!==null&&!products.some(p=>p.id===active.id);if(!show){note?.remove();return}if(!note){note=el('p',null,'notice');note.id='detailChecking';note.setAttribute('role','status');$('detailPrice').after(note)}note.textContent=productCheckNotice(catalogWaiting)}
let loadTurn=0,pageCounted=false,catalogWaiting=false,catalogFailed=false,reading=false;
async function load(){const turn=++loadTurn,mine=()=>turn===loadTurn;catalogReady=false;catalogFailed=false;catalogWaiting=reading=true;snapshotAt=null;syncOrderMode();const statusBox=$('loadStatus');delete statusBox.dataset.snapshotNotice;$('headerCart').disabled=true;statusBox.hidden=false;statusBox.textContent=t('正在載入商品…');
 try{const loaded=await loadCatalogWithFallback(fetch,{onFirst:rows=>{if(mine())showFirst(rows)},onBackup:backup=>{if(mine())applyCatalog(backup)}});if(!mine())return;settleCatalog(loaded)}
 catch{if(!mine())return;catalogReady=false;catalogWaiting=false;catalogFailed=entryStale=true;products=[];syncOrderMode();window.dispatchEvent(new Event('wj-products-error'));statusBox.replaceChildren(el('p',t('商品資料暫時無法載入，請稍後重試。')),button(t('重新載入'),load,'btn alt'));$('count').textContent='';$('products').replaceChildren();moreProducts.hidden=true;paintFilterStatus(true);positionShopRegions()}
 finally{if(mine()){reading=false;retry.next()}}}
// 備份已經在畫面上，最後還是讀不到最新資料：商品不重畫，只把說明改成確定讀不到。
function settleCatalog(loaded){catalogWaiting=false;if(loaded.snapshotAt&&catalogReady&&snapshotAt===loaded.snapshotAt)showBackupBanner();else applyCatalog(loaded);recoverEntry()}
// 出現過備份、或商品整個讀不到：當時的結帳設定也不可靠，最新商品到了就另送一次重讀。
// 恢復前送出、還在路上的那次帶的可能是舊值，不能當成答案；它晚到時由 checkout-entry 的順序規則擋掉。
// 恢復後的重試（recheckEntry）才沿用還在路上的那次；等超過 10 秒多半是卡住的，另開一次。
let entryStale=false,entryCheck=null,entryAt=0;
const readEntry=()=>{entryAt=Date.now();const check=checkEntry().finally(()=>{if(entryCheck===check)entryCheck=null});return entryCheck=check};
const recheckEntry=()=>entryCheck&&Date.now()-entryAt<10000?entryCheck:readEntry();
function recoverEntry(){if(snapshotAt!==null||!entryStale)return;entryStale=false;entryRetry.again();readEntry()}
// 結帳設定讀到過、最近一次重讀卻失敗：值先留著，自己再試幾次；都失敗就改成每 5～10 分鐘試一次。備份或商品讀不到時不試，恢復後會一併重讀。
const entryRetry=createBackoff({needed:()=>entryBehind&&snapshotAt===null&&!catalogFailed,run:()=>recheckEntry(),onChange:()=>paintOrderState()});
// 頁面放在背景時店主可能切換了結帳開關：回來時，離最近一次讀到超過 5 分鐘就重讀一次。
// 讀的時候畫面不動；失敗就走上面的重試。備份、商品讀不到或已經在重試時，各自的恢復流程會讀，這裡不重複。
const ENTRY_FRESH_MS=300000;let entryOkAt=0;
createReturnCheck({needed:()=>entryOkAt>0&&Date.now()-entryOkAt>ENTRY_FRESH_MS&&!entryBehind&&snapshotAt===null&&!catalogFailed,run:()=>recheckEntry()});
// 自動再試時畫面不動，讀到最新資料才換上。商品恢復後，結帳設定也要能恢復。
const retry=createCatalogRetry({needed:()=>!reading&&(snapshotAt!==null||catalogFailed||checkoutState==='error'),run:async()=>{
 if(snapshotAt!==null||catalogFailed){const turn=++loadTurn;reading=true;try{const loaded=await loadCatalogWithFallback(fetch);if(turn===loadTurn){catalogFailed=false;settleCatalog(loaded)}}catch{}finally{if(turn===loadTurn)reading=false}}
 if(checkoutState==='error'||entryCheck)await recheckEntry()}});
$('backupReload')?.addEventListener('click',async e=>{const again=e.currentTarget;again.disabled=true;again.textContent=t('正在載入商品…');try{await retry.now()}finally{again.disabled=false;again.textContent=t('重新載入')}});
// 第一批商品先畫出來；件數、篩選、購物車和下單等全部讀完才開。有搜尋或篩選時不先畫，免得結果不完整。
function showFirst(rows){if($('search').value.trim()||selected.size||$('sort').value!=='manual'||[...new URL(location.href).searchParams.keys()].some(k=>!['lang','product','cart','from'].includes(k)))return;products=rows;renderProducts();$('count').textContent='';moreProducts.hidden=true}
// 備份先上、最新資料後到時會跑兩次：第二次換掉商品資料，開著的商品詳情留在原本那一件。
function applyCatalog(loaded){if(loaded.snapshotAt)entryStale=true;keepCardInView(()=>putCatalog(loaded))}
// 商品重畫（備份換最新、結帳按鈕出現）時，客人正在看的那張卡留在畫面同一個高度。頁面在最上面時不動。
function keepCardInView(paint){
 // spot：用版面位置，不受卡片進場動畫的位移影響。
 const cards=()=>[...document.querySelectorAll('#products .card')],pane=document.querySelector('body.shop-page > main'),nested=!!pane&&getComputedStyle(pane).overflowY==='auto',scrollTop=nested?pane.scrollTop:scrollY,spot=c=>{if(!nested){let y=-scrollY;for(let n=c;n;n=n.offsetParent)y+=n.offsetTop;return y}return c.getBoundingClientRect().top+pane.scrollTop-pane.getBoundingClientRect().top},idOf=c=>c.querySelector('[data-watch-id]')?.dataset.watchId;
 const seen=scrollTop>0?cards().map(c=>({id:idOf(c),top:spot(c),box:c.getBoundingClientRect()})).filter(x=>x.id&&x.box.bottom>0&&x.box.top<innerHeight):[],first=seen.findIndex(x=>x.box.bottom>=x.box.height*.4),order=first>0?[...seen.slice(first),...seen.slice(0,first)]:seen;
 paint();if(!order.length)return;
 const now=new Map(cards().map(c=>[idOf(c),c])),at=order.find(x=>now.has(x.id));if(!at)return;
 const moved=spot(now.get(at.id))-at.top;if(Math.abs(moved)>=1)(nested?pane:window).scrollBy({top:moved,behavior:'instant'});
}
function putCatalog(loaded){const statusBox=$('loadStatus'),dialog=$('detailDialog'),focused=document.activeElement?.closest?.('#products .card')?.querySelector('[data-watch-id]')?.dataset.watchId,focusClass=focused&&[...document.activeElement.classList].find(c=>['product-media','product-title','buy-now','card-add','watch-toggle','card-detail-link'].includes(c));
 products=loaded.products;snapshotAt=loaded.snapshotAt;if(!pageCounted){pageCounted=true;track('page_view');track.source('store')}// 已下架的商品只在讀到最新目錄時清掉；備份目錄可能比較舊，不能拿來刪客人的購物車。
 if(!snapshotAt&&cartStore.read().some(i=>!products.some(p=>p.id===i.id)))cartStore.update(list=>list.filter(i=>products.some(p=>p.id===i.id)));watch=watchStore.read();catalogReady=true;syncOrderMode();renderWatchBadge();paintFilterStatus(false);renderFilters();renderProducts();afterFirstPhoto(loadPreviewCovers);refreshCart();$('headerCart').disabled=false;$('headerWatch').disabled=false;
 if(focusClass)[...document.querySelectorAll('#products [data-watch-id]')].find(n=>n.dataset.watchId===focused)?.closest('.card').querySelector('.'+focusClass)?.focus({preventScroll:true});
 delete statusBox.dataset.snapshotNotice;statusBox.hidden=!snapshotAt;if(snapshotAt)showBackupBanner();window.dispatchEvent(new CustomEvent('wj-products-ready',{detail:products}));if($('watchDialog').open)renderWatch();
 if(dialog.open&&active){const now=products.find(p=>p.id===active.id);if(now){active=now;renderDetail(now,true);return}if(snapshotAt){renderDetail(active,true);return}dialog.close()}
 const linkedProduct=new URL(location.href).searchParams.get('product');const target=products.find(p=>p.id===linkedProduct);if(target&&new URL(location.href).searchParams.get('from')==='bg'){try{sessionStorage.setItem('wj_from_bg','1')}catch{}track('background_referral',target.id)}if(target){if(!document.querySelector('dialog[open]'))openDetail(target)}else if(linkedProduct&&!snapshotAt){delete statusBox.dataset.snapshotNotice;statusBox.hidden=false;statusBox.textContent=tr('這項商品目前未公開或已下架，請瀏覽其他商品或聯絡我。','This product is unavailable. Browse other products or contact me.')}}
// 商品讀不到時，篩選欄也要說明，不能只剩空白。
function paintFilterStatus(failed){let note=$('filterStatus');if(!failed){note?.remove();return}if(!note){note=el('p',null,'muted filter-status');note.id='filterStatus';$('filters').before(note)}note.textContent=tr('商品讀取後才能篩選。','Filters appear once products load.')}
$('language').value=getLocale();
$('language').onchange=()=>{setLocale($('language').value);paintSiteDiscount();syncCrossLinks();clearTimeout(messageTimer);addedName='';$('catalogMessage').hidden=true;translateStatic();applyShowcaseText();initContactLinks();renderFilters();renderProducts();renderCart();if(active)renderDetail(active);if($('watchDialog').open)renderWatch();if(snapshotAt)showBackupBanner();paintOrderState();window.dispatchEvent(new Event('wj-language-change'))};
load();
// 其他分頁改了購物車或追蹤清單：這一頁（包括開著的視窗）跟著更新，內容沒變就不重畫。
watchStorage([CART_KEY,WATCHLIST_KEY],()=>{
 if(!catalogReady)return;
 const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
 if(!same(cart,cartStore.read().filter(i=>products.some(p=>p.id===i.id))))renderCart();
 if(!same(watch,watchStore.read()))paintWatch();
});
document.addEventListener('click',e=>{if(e.target.closest?.('a[data-contact-line]')){track('line_click');if(fromBackground())track('bg_line_click')}});

const setCheckoutOpen=open=>{
 checkoutEnabled=open;
 syncOrderMode();
 // Never save an empty cart while the catalog and persisted cart are loading.
 if(!catalogReady)return;
 refreshCart();
 keepCardInView(renderProducts);
};
const initCheckoutEntry=createCheckoutEntry(),checkEntry=()=>initCheckoutEntry({onConfig:c=>{entryOkAt=Date.now();if(JSON.stringify(c)===JSON.stringify(checkoutConfig))return;maxUnits=maxUnitsFrom(c);checkoutConfig=c;paintSiteDiscount();paintDetailInfo();limitKnown=orderRules(c).maxUnits!==null;if(catalogReady)refreshCart()},onEnabled:()=>setCheckoutOpen(true),onDisabled:()=>setCheckoutOpen(false),onState:s=>{checkoutState=s;paintOrderState();retry.next()},onBehind:v=>{entryBehind=v;entryRetry.next();paintOrderState()}});
readEntry();
// Keep the visitor's language when hopping to the background atlas.
function syncCrossLinks(){document.querySelectorAll('a[href^="index.html"],a[href^="backgrounds.html"],a[href^="map.html"],a[href^="guide.html"]').forEach(a=>{const page=a.getAttribute('href').split(/[?#]/)[0],u=new URL(a.getAttribute('href'),location.href);u.searchParams.set('lang',getLocale());a.setAttribute('href',page+u.search+u.hash)})}
syncCrossLinks();
// Products still waiting for photos borrow their linked atlas background as a labelled preview.
// 第一張商品圖先載完，再抓背景資料：兩個一起載會讓客人晚看到商品。最多等 4 秒。
function afterFirstPhoto(run){const img=document.querySelector('#products img.cover');let done=false;const go=()=>{if(!done){done=true;window.dispatchEvent(new Event('wj-first-photo'));run()}};if(!img||img.complete&&img.src)return go();img.addEventListener('load',go);img.addEventListener('error',go);setTimeout(go,4000)}
async function loadPreviewCovers(){const waiting=products.filter(p=>!(p.images??[]).length);if(!waiting.length)return;try{const records=await loadBackgroundRecords(),fresh=new Set();for(const p of waiting){const b=backgroundsForProduct(records,p.id).find(x=>x.image);if(b){if(!previewCovers.has(p.id))fresh.add(p.id);previewCovers.set(p.id,b)}}if(!fresh.size)return;
 // 只換需要的卡片，不重畫整個目錄。
 for(const heart of document.querySelectorAll('#products [data-watch-id]')){const id=heart.dataset.watchId,old=fresh.has(id)&&heart.closest('.card')?.querySelector('.product-media .cover'),p=old&&products.find(x=>x.id===id);if(p)replaceCover(old,cover(p),p)}
 if(active&&fresh.has(active.id)&&$('detailDialog').open)renderDetail(active)}catch{}}
// Home refresh: events, quick search and deep links share the loaded public catalog.
window.addEventListener('wj-open-product',e=>{const p=products.find(x=>x.id===e.detail);if(p)openDetail(p)});
import {initAllProducts} from './all-products.mjs';
// 頁尾的上架中商品清單：讀到即時目錄才更新；備援資料時維持快照內容和時間。分類與「請洽詢」跟著語言。
function openFromList(id,link){const p=catalogReady&&products.find(x=>x.id===id);if(!p)return false;link.focus({preventScroll:true});try{history.pushState({...history.state,wjListDetail:true},'')}catch{}openDetail(p);return true}
const allProducts=initAllProducts($('allProducts'),{t,open:openFromList});allProducts.render();
// 清單的展開狀態跟著這一筆瀏覽紀錄：離開再返回、重新整理都維持展開。
{const box=$('allProducts');if(box){if(history.state?.wjListOpen)box.open=true;box.addEventListener('toggle',()=>{if(!!history.state?.wjListOpen!==box.open)try{history.replaceState({...history.state,wjListOpen:box.open},'')}catch{}})}}
window.addEventListener('wj-products-ready',e=>allProducts.update(e.detail,snapshotAt));
window.addEventListener('wj-language-change',()=>allProducts.render());
initHomeRefresh({getProducts:()=>products,productName:displayName,stockText:p=>stockLabel(p,getLocale()).text,load});
