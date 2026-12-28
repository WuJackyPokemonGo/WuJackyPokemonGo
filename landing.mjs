// Home page: intro video, collection counters and entry cards.
// The catalog itself lives on shop.html; old product links (index.html?product=… / ?q=) are forwarded there.
import {syncPageMeta} from './page-meta.mjs';
import {getLocale,setLocale,bindStaticTranslations,t} from './storefront-locale.mjs';
import {localeReady,loadLocale} from './storefront-translations-lazy.mjs';
import {displayName,loadLocalNames,nameNote} from './product-display-name.mjs';
import {initContactLinks,syncMemberWidth} from './contact.mjs';
import {initAnalytics} from './analytics.mjs';
import {loadCatalogWithFallback,imageURL,imageFallbackURL,newestInStock} from './storefront-service.mjs';
import {ACTIVITY_FEED_URL,BACKGROUNDS_DATA_URL} from './background-data.mjs';
import {eventGroup} from './activity-feed-service.mjs';
import {setProductName} from './product-name-wrap.mjs';
import {catalogBackupNotice} from './catalog-backup-notice.mjs';
import {heroCountText} from './hero-counts.mjs';
import {cardFrame} from './card-crops.mjs';
import {initMenu,initHeaderFit,cardMarks,isMaster,whenNear} from './showcase.mjs';
import {applyShowcaseText} from './showcase-text.mjs';
import {SHOP_EMAIL_TEXT} from './shop-email.mjs';
import {initHomeInfo} from './home-info.mjs';

const $=id=>document.getElementById(id);
// 只載目前語言的字典；載不到就先用中文，連到其他頁時仍帶客人選的語言。
let wanted=null;const linkLocale=()=>wanted??getLocale(),KEY='wj_store_locale';
// 商品連結：中文是預設，不帶 lang；其他語言（包括字典載不到、暫時顯示中文時）照樣帶。
const langPart=()=>linkLocale()==='zh'?'':'&lang='+linkLocale();
// 這次先用中文，但不改記住的語言和網址：重新整理會再試一次。
function giveUp(want){wanted=want;const href=location.href;let saved=null;try{saved=localStorage.getItem(KEY)}catch{}
 setLocale('zh');history.replaceState(history.state,'',href);try{if(saved===null)localStorage.removeItem(KEY);else localStorage.setItem(KEY,saved)}catch{}}
if(!localeReady(getLocale())){const want=getLocale();if(!await loadLocale(want))giveUp(want)}
const translatePage=bindStaticTranslations(document,{pageTitle:'色違與限定背景收藏'}),translateStatic=()=>{translatePage();syncPageMeta('home',getLocale())};translateStatic();initContactLinks();syncMemberWidth();initMenu();applyShowcaseText();const track=initAnalytics(),renderInfo=initHomeInfo({t,locale:getLocale,whenNear});
const updateLanguageHint=()=>{}; // The landing page keeps the header clean; other pages show the one-time language tip.
let products=[],snapshotAt=null,catalogWaiting=false;// snapshotAt 有值：目前是備援資料，供貨和價格以商品頁為準

// Product links should open in the shop. Hero video: muted autoplay loop; still poster when the visitor asks for less motion.
const video=$('heroVideo');
if(video){
 // 減少動態、省流量：都停在封面，不下載影片（index.html 影片後面的小段程式先處理第一次載入）。
 const motion=matchMedia('(prefers-reduced-motion: reduce)'),reduce={get matches(){return motion.matches||!!navigator.connection?.saveData}};
 // 影片網址平常由 index.html 的小段程式填入；一開始是減少動態或省流量的人，之後關掉才在這裡補上。
 const fillVideo=()=>{const missing=[...video.querySelectorAll('source')].filter(s=>!s.getAttribute('src'));if(!missing.length)return;for(const s of missing)s.src=s.dataset.src;video.load()};
 const apply=()=>{if(reduce.matches){video.removeAttribute('autoplay');video.pause()}else{fillVideo();video.muted=true;video.play?.().catch(()=>{})}};
 apply();motion.addEventListener?.('change',apply);
 document.addEventListener('visibilitychange',()=>{if(document.hidden)video.pause();else if(!reduce.matches)video.play?.().catch(()=>{})});
 // Some in-app browsers (Messenger, LINE) ignore loop or pause the video on their own: restart it.
 const resume=()=>{if(!document.hidden&&!reduce.matches&&video.paused)video.play?.().catch(()=>{})};
 video.addEventListener('ended',()=>{if(!reduce.matches){video.currentTime=0;resume()}});
 video.addEventListener('pause',()=>{if(!document.hidden)setTimeout(resume,400)});
 // Coming back from another app or tab: iOS often skips visibilitychange, so also listen for
 // pageshow (back/forward cache) and focus, resume on any touch, and check every 2 s as a last resort.
 for(const ev of ['pageshow','focus'])window.addEventListener(ev,()=>setTimeout(resume,200));
 document.addEventListener('touchstart',resume,{passive:true});
 setInterval(resume,2000);
}

function syncCrossLinks(){
 for(const a of document.querySelectorAll('a[href^="shop.html"],a[href^="backgrounds.html"],a[href^="map.html"],a[href^="guide.html"]')){
  const u=new URL(a.getAttribute('href'),location.href);u.searchParams.set('lang',linkLocale());a.setAttribute('href',u.pathname.split('/').pop()+u.search+u.hash);
 }
}
syncCrossLinks();
const noImage=()=>{const box=document.createElement('span');box.className='newest-noimage';box.setAttribute('aria-hidden','true');box.append('◓',Object.assign(document.createElement('small'),{textContent:t('商品圖片整理中')}));return box};
const shopHref=p=>'shop.html?product='+encodeURIComponent(p.id)+langPart(),priceText=p=>p.price==null?t('請洽詢'):'NT$ '+Number(p.price).toLocaleString('zh-TW');
// 圖片包進外框：放大或拼貼、大師球和套組標示。
function dressCard(card,p,path){
 const pic=document.createElement('span'),photo=card.firstChild,marks=cardMarks(p);pic.className='newest-pic'+(isMaster(p)?' is-master':'');photo.replaceWith(pic);
 if(photo.tagName==='IMG')pic.append(cardFrame(photo,path));else pic.append(photo);
 if(marks)pic.append(marks);
}
function renderNewest(){
 const backup=$('homeBackup');if(backup){backup.hidden=!snapshotAt;backup.textContent=snapshotAt?catalogBackupNotice(snapshotAt,undefined,catalogWaiting):''}
 const host=$('newestProducts'),grid=$('newestGrid');if(!host||!grid)return;
 const picks=newestInStock(products);grid.replaceChildren();host.hidden=picks.length<6;
 for(const p of picks){
  const card=document.createElement('a');card.className='newest-card';card.href=shopHref(p);
  const path=p.images?.[0]?.path,url=path&&imageURL(path),img=document.createElement('img');
  // 第十階段 P1-1：圖片讀不到時最多換一次備用網址，再失敗就換成「商品圖片整理中」，不顯示破圖、不無限重試。
  if(url){img.decoding='async';whenNear(card,()=>{img.src=url});img.onerror=()=>{const next=imageFallbackURL(path);if(next&&next!==img.src&&!img.dataset.fallback){img.dataset.fallback='1';img.src=next;return}img.onerror=null;img.replaceWith(noImage())}}img.alt='';
  const name=document.createElement('span');name.className='newest-name';setProductName(name,displayName(p));
  // 日文、韓文名稱維持英文時，下面放當地的寶可夢名（和商品目錄一樣）。
  const [note,noteLang]=nameNote(p);if(note&&noteLang!=='en')name.append(Object.assign(document.createElement('small'),{className:'newest-local',textContent:note,lang:noteLang}));
  const price=document.createElement('span');price.className='newest-price';price.textContent=priceText(p);
  card.append(url?img:noImage(),name,price);dressCard(card,p,path);grid.append(card);
 }
}
// 日文、韓文：對照表載入後重畫商品名稱。
const refreshNames=()=>loadLocalNames().then(fresh=>{if(fresh){renderNewest();window.dispatchEvent(new Event('wj-language-change'))}});
// 切換語言：字典還沒載過就先載，畫面維持原本的語言；連續切換只認最後一次。
let pick=0;
async function chooseLanguage(want){const mine=++pick;
 if(!localeReady(want)){lang.setAttribute('aria-busy','true');const ok=await loadLocale(want);if(mine!==pick)return;lang.removeAttribute('aria-busy');if(!ok){giveUp(want);return showLanguage()}}
 lang.removeAttribute('aria-busy');wanted=null;setLocale(want);showLanguage()}
const lang=$('language'),showLanguage=()=>{lang.value=getLocale();updateLanguageHint();translateStatic();applyShowcaseText();initContactLinks();syncCrossLinks();renderCounters();renderNewest();renderInfo();window.dispatchEvent(new Event('wj-language-change'));refreshNames()};
if(lang){lang.value=getLocale();lang.onchange=()=>chooseLanguage(lang.value)}
refreshNames();

// The badge starts from the numbers stamped into index.html at build time (scripts/stamp-hero-counts.mjs), so it is
// right on first paint in every language; the live catalog and activity feed only refresh it if something changed.
const stamped=k=>{const v=Number($('heroCounts')?.dataset[k]);return Number.isInteger(v)&&v>=0?v:null};
const counts={products:stamped('products'),live:null,backgrounds:stamped('backgrounds')};
// Without stamped numbers, show the badge once, with products and backgrounds together, so it never jumps from one number to two.
let countersReady=counts.products!=null&&counts.backgrounds!=null;
const showCounters=()=>{if(countersReady)return;countersReady=true;renderCounters()};
setTimeout(showCounters,4000);
function renderCounters(){
 const host=$('heroCounts');if(!host)return;
 const text=heroCountText(counts,t);
 if(countersReady&&text&&host.textContent!==text)host.textContent=text;
 const live=$('heroLive');if(live&&counts.live!=null){live.hidden=!counts.live;live.querySelector('span').textContent=t('目前 {n} 個活動進行中').replace('{n}',counts.live)}
}
renderCounters();

window.addEventListener('wj-open-product',e=>{location.href='shop.html?product='+encodeURIComponent(e.detail)+langPart()});
const applyProducts=(r,waiting=false)=>{catalogWaiting=waiting;products=r.products;snapshotAt=r.snapshotAt;counts.products=products.length;if(counts.backgrounds!=null)showCounters();renderCounters();renderNewest();window.dispatchEvent(new CustomEvent('wj-products-ready',{detail:products}))};
loadCatalogWithFallback(fetch,{onBackup:r=>applyProducts(r,true)}).then(r=>applyProducts(r)).catch(()=>{showCounters();window.dispatchEvent(new Event('wj-products-error'))});
// Background count comes from the small activity feed (about 40 KB) instead of the full 180 KB backgrounds file.
const setBackgroundCount=n=>{counts.backgrounds=n;if(counts.products!=null)showCounters();renderCounters()};
const loadBackgroundCount=()=>fetch(BACKGROUNDS_DATA_URL).then(r=>r.ok?r.json():null).then(d=>{if(Array.isArray(d?.records))setBackgroundCount(d.records.length)}).catch(showCounters);
fetch(ACTIVITY_FEED_URL).then(r=>r.ok?r.json():null).then(feed=>{
 if(Number.isInteger(feed?.background_count))setBackgroundCount(feed.background_count);else loadBackgroundCount();
 if(!Array.isArray(feed?.events))return;
 counts.live=feed.events.filter(e=>{try{return eventGroup(e)==='live'}catch{return false}}).length;renderCounters();
}).catch(loadBackgroundCount);
document.addEventListener('click',e=>{if(e.target.closest?.('a[data-contact-line]'))track('line_click')});
track('page_view');track.source?.('home');
// 第十階段 P0-2：電腦版頁首排成一列；較長的語言或瀏覽器放大後一列放不下時，導覽改到第二列，避免文字互相蓋住。
initHeaderFit('(min-width:900px) and (orientation:landscape)');
// 窄電腦版只顯示信封圖示，滑過時顯示完整信箱。
document.querySelector('.landing-header .header-email')?.setAttribute('title','Email：'+SHOP_EMAIL_TEXT);
