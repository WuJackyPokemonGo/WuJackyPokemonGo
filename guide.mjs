// 公開購買須知（guide.html，Jacky 12/14 第三階段）：未登入也能看。
// 正式條款只有一份：自助結帳設定的 terms_zh／terms_en（與結帳頁相同）。本頁各段只放一句已確認的導讀，
// 條文本身一律從設定即時引用（data-clauses="1,12"），條款改了這頁跟著變，不另存一份會過期的條款。
// 條款若重新編號，要一起更新 guide.html 的 data-clauses（tests/guide-page.test.mjs 會核對對照表）。
import {createCheckoutService,TAIWAN_METHODS,CURRENCY_GROUPS,P8591_HK,PAY_ROUTES,payRoute} from './checkout-service.mjs';
import {clauseNeedsShopEmail,SHOP_EMAIL_HREF,SHOP_EMAIL_TEXT} from './shop-email.mjs';
import {applyContactLink} from './contact.mjs';
import {NAV_LANGS,navLabel} from './nav-labels.mjs';
import {applyRules,routeLines} from './order-rules.mjs';

export const GUIDE_LOCALE_KEY='wj_store_locale';
// 只有中文與英文；其他語言先看英文（與結帳頁、會員頁一致）。
export function guideLocale(search='',saved=null,languages=[]){
 const q=new URLSearchParams(search).get('lang');const pick=v=>typeof v==='string'&&v?(v.toLowerCase().startsWith('zh')?'zh':'en'):null;
 return pick(q)??pick(saved)??pick(languages.find(Boolean))??'zh';
}
// 選單、按鈕和回到其他頁的連結維持客人原本的語言（九種）；上面的 guideLocale 只決定內文用中文或英文。
export function guideChoice(search='',saved=null,languages=[]){
 const pick=v=>{const s=String(v||'').toLowerCase();return s?(s.startsWith('zh')?'zh':NAV_LANGS.find(l=>l===s.split('-')[0])??'en'):null};
 return pick(new URLSearchParams(search).get('lang'))??pick(saved)??pick(languages.find(Boolean))??'zh';
}
// 條款文字 → {編號: 條文}；編號取每行開頭的「N.」。
export function parseClauses(text){const out=new Map();for(const raw of String(text||'').split('\n')){const line=raw.trim();const m=line.match(/^(\d+)\.\s*(.*)$/);if(m)out.set(Number(m[1]),m[2])}return out}
// 付款方式只列名稱（來自設定 payment_methods）；收款帳號、LINE Pay ID 只在成立訂單後的私人頁面顯示。
export function paymentGroups(config,zh){
 const open=new Set(config?.payment_methods||[]);const name=([,z,e])=>zh?z:e;
 const taiwan=TAIWAN_METHODS.filter(([id])=>open.has(id));
 // 第二家無卡存款與第一家同名，只列一次。
 const tw=[...new Set(taiwan.map(name))];
 // 8591 香港區跟結帳頁一樣放在港幣組，只在後台有開 8591 時列出（Dot 品管 12/15：原本少列這一項）。
 const overseas=CURRENCY_GROUPS.map(([key,z,e,methods])=>[zh?z:e,[...methods.filter(([id])=>open.has(id)),...(key==='hkd'&&open.has('p8591')?[P8591_HK]:[])].map(name)]).filter(([,m])=>m.length);
 return {taiwan:tw,overseas};
}

// B-PAY-ROUTE（12/17）：後台有開的方式各屬哪一條付款路線；文字共用結帳頁最後確認的 PAY_ROUTES。
export function openRoutes(config){const keys=new Set((config?.payment_methods||[]).map(payRoute).filter(Boolean));return ['taiwan','p8591','overseas'].filter(k=>keys.has(k))}
if(typeof document!=='undefined'){
 const $=id=>document.getElementById(id);
 let saved=null;try{saved=localStorage.getItem(GUIDE_LOCALE_KEY)}catch{}
 let locale=guideLocale(location.search,saved,Array.from(navigator.languages||[])),choice=guideChoice(location.search,saved,Array.from(navigator.languages||[]));
 let config=null,state='loading';
 const tr=(zh,en)=>locale==='zh'?zh:en;
 function clauseItem(number,text){const li=document.createElement('li');li.value=number;li.textContent=text;
  if(clauseNeedsShopEmail(`${number}. ${text}`,number-1,99)){li.append(document.createTextNode(tr(' 聯絡信箱：',' Contact: ')));const a=document.createElement('a');a.className='email-link';a.href=SHOP_EMAIL_HREF;a.textContent=SHOP_EMAIL_TEXT;li.append(a)}return li}
 function renderClauses(){
  const clauses=parseClauses(config?(locale==='zh'?config.terms_zh:(config.terms_en||config.terms_zh)):'');
  for(const box of document.querySelectorAll('[data-clauses]')){
   const list=document.createElement('ol');list.className='clause-list';
   const wanted=box.dataset.clauses==='all'?[...clauses.keys()]:box.dataset.clauses.split(',').map(Number);
   for(const n of wanted)if(clauses.has(n))list.append(clauseItem(n,clauses.get(n)));
   const note=document.createElement('p');note.className='clause-note';
   note.textContent=state==='loading'?tr('正在載入條款…','Loading the terms…'):list.children.length?(box.dataset.clauses==='all'?tr(`條款版本 ${config.terms_version||''}，共 ${clauses.size} 條。下單時以結帳頁顯示並勾選同意的版本為準。`,`Terms version ${config.terms_version||''}, ${clauses.size} clauses. The version shown and accepted at checkout applies to your order.`):tr('以下引用交易條款原文：','From the terms:')):tr('條款暫時無法載入，請稍後再試，或透過官方 LINE、客服信箱詢問。','The terms could not load right now. Please try again later, or ask us on official LINE or by email.');
   box.replaceChildren(note,...(list.children.length?[list]:[]));
  }
 }
 function renderPayments(){
  const box=$('paymentMethods');if(!box)return;box.replaceChildren();if(!config){box.textContent=state==='loading'?tr('正在載入…','Loading…'):tr('付款方式暫時無法載入。','Payment methods could not load.');return}
  const {taiwan,overseas}=paymentGroups(config,locale==='zh');
  const add=(title,items)=>{if(!items.length)return;const h=document.createElement('h3');h.textContent=title;const ul=document.createElement('ul');ul.className='method-list';for(const t of items){const li=document.createElement('li');li.textContent=t;ul.append(li)}box.append(h,ul)};
  add(tr('台灣（新台幣）','Taiwan (TWD)'),taiwan);
  for(const [cur,methods] of overseas)add(cur,methods);
  // 三條付款路線分開寫：在哪裡付、期限、要不要在網站回報。
  const routes=openRoutes(config);if(routes.length){const h=document.createElement('h3');h.textContent=tr('依付款方式，流程分三種','Three ways to pay, each with its own steps');box.append(h);
   for(const key of routes){const r=PAY_ROUTES[key],card=document.createElement('div');card.className='g-route';card.dataset.route=key;const t=document.createElement('strong');t.textContent=tr(...r.title);const ul=document.createElement('ul');for(const line of routeLines(key,config)){const li=document.createElement('li');li.textContent=tr(...line);ul.append(li)}card.append(t,ul);box.append(card)}}
 }
 // 目錄標出正在讀的段落；手機的目錄橫著排，跟著捲到看得到的位置。
 function spyToc(){const toc=document.querySelector('.g-toc'),links=[...document.querySelectorAll('.g-toc a')],secs=links.map(a=>document.getElementById(a.getAttribute('href').slice(1)));if(!toc||!secs.length)return;let now=-1,queued=false;
  const mark=()=>{queued=false;const end=innerHeight+scrollY>=document.documentElement.scrollHeight-4;let i=end?secs.length-1:Math.max(0,secs.findLastIndex(s=>s&&s.getBoundingClientRect().top<innerHeight*.3));if(i===now)return;now=i;links.forEach((a,k)=>k===i?a.setAttribute('aria-current','true'):a.removeAttribute('aria-current'));
   const row=toc.querySelector('ol'),a=links[i];if(row.scrollWidth>row.clientWidth)row.scrollLeft=a.offsetLeft-(row.clientWidth-a.offsetWidth)/2};
  addEventListener('scroll',()=>{if(!queued){queued=true;requestAnimationFrame(mark)}},{passive:true});addEventListener('resize',mark);mark()}
 function translate(){
  document.documentElement.lang=locale==='zh'?'zh-Hant':'en';
  document.title=tr('購買須知｜Wu Jacky Pokémon GO','Before you buy | Wu Jacky Pokémon GO');
  document.querySelector('meta[name="description"]')?.setAttribute('content',tr('Wu Jacky Pokémon GO 購買須知：購買流程、Mini PTC 說明、交付方式、付款方式與期限、商品保證、常見問題、售後與退款、完整交易條款與聯絡方式。','Before you buy from Wu Jacky Pokémon GO: how to order, Mini PTC, delivery, payment methods and deadlines, guarantee, FAQ, after-sales and refunds, full terms and contact.'));
  document.querySelectorAll('[data-zh]').forEach(e=>{e.textContent=locale==='zh'?e.dataset.zh:e.dataset.en});
  // 內文是英文、選單是客人的語言時，各自標示語言，讀屏才會唸對。
  document.querySelectorAll('[data-nav]').forEach(e=>{e.textContent=navLabel(e.dataset.nav,choice);if(choice===locale)e.removeAttribute('lang');else e.lang=choice});
  applyRules(document,config,locale==='zh');
  $('language').value=choice;
  document.querySelectorAll('a[data-keep-lang]').forEach(a=>{const u=new URL(a.getAttribute('href'),location.href);u.searchParams.set('lang',choice);a.href=u.pathname.split('/').pop()+u.search+u.hash});
  renderClauses();renderPayments();
 }
 $('language').onchange=e=>{choice=e.target.value;locale=choice==='zh'?'zh':'en';try{localStorage.setItem(GUIDE_LOCALE_KEY,choice)}catch{}const u=new URL(location.href);u.searchParams.set('lang',choice);history.replaceState(history.state,'',u);translate()};
 document.querySelectorAll('[data-contact-line]').forEach(a=>applyContactLink(a));
 translate();spyToc();
 createCheckoutService({session:sessionStorage,local:localStorage}).call('config').then(c=>{config=c&&(c.terms_zh||c.terms_en)?c:null;state=config?'ready':'failed'}).catch(()=>{state='failed'}).finally(()=>{translate();if(location.hash){const t=document.getElementById(location.hash.slice(1));if(t){if(t.tagName==='DETAILS')t.open=true;t.scrollIntoView()}}});
}
