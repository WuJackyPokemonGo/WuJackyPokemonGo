import {createCheckoutService,checkoutPayload,P8591_MEMBER_PATTERN,CHECKOUT_ERRORS,TAIWAN_METHODS,OTHER_METHODS,CURRENCY_GROUPS,P8591_HK,is8591Choice,orderMethodName,p8591Region,itemState,P8591_PLACED,linepayNotice,LINEPAY_TEXT,BANK_TEXT,REPORT_NEEDS,cardlessGuide,CARDLESS_HELP,cardlessAmountWarning,cardlessChoice,PAY_FAILED,bankEnglish,p8591Status,p8591Amounts,p8591AmountLines,p8591DigitsWarning,p8591PayableSentence,p8591MemberHint,orderSteps,taiwanMethodCards,isOverseas,overseasPlaced,overseasStatus,OVERSEAS_REFERENCE,taipeiShort,payPhase,orderForPhase,forwardPhase,CLOCK_METHODS,offsetFromFlags,reportedAwaitingCheck,REPORTED_WAIT_TEXT,REPORTED_STATUS,payInfoMode,validDeadline,doneMessage} from './checkout-service.mjs';
import {createStoredList,parseCart,setCartQty,removeFromCart,removeOrdered,firstClear,sameItems,watchStorage} from './cart-store.mjs';
import {loadCurrentCatalog} from './storefront-service.mjs';
import {signInURL} from './signin-return.mjs';
import {isBuyNowURL,readBuyNow,updateBuyNow,clearBuyNow,buyNowStamp} from './buy-now.mjs';
import {createOrderLock,personTag} from './order-lock.mjs';
import {getLocale,setLocale} from './storefront-locale.mjs';
import {applyRules,orderRules,duration,routeLines} from './order-rules.mjs';
import {applyContactLink,LINE_CONTACT_URL} from './contact.mjs';
import {clauseNeedsShopEmail,SHOP_EMAIL_HREF,SHOP_EMAIL_TEXT} from './shop-email.mjs';
import {createMemberService,MEMBER_SESSION_KEY} from './member-service.mjs';
import {accountNote} from './checkout-service.mjs';
import {checkFields,checkReport,showFieldErrors,watchFieldErrors,MESSAGES} from './form-errors.mjs';
import {PAY_ROUTES,payRoute} from './checkout-service.mjs';
import {maxUnitsFrom,orderUnits} from './order-limits.mjs';
import {createPresence} from './checkout-presence.mjs';
let paidTimeEdited=false;// set once the buyer changes the payment date or time by hand
const $=id=>document.getElementById(id),preview=document.body.dataset.preview==='true';
const CART_KEY='wj_live_inquiry_cart_v1';
let members=null,profile=null,proofs=[];
// 立即購買（B-CART 12/17）：buyNow 時這頁只結那一件，localStorage 的購物車不讀、不寫、不刪；otherCart 只拿來顯示「購物車保留 N 件」。
let buyNow=false,buyNowLost=false,otherCart=[],buyItem=null;
// 購物車以 localStorage 為準，和商品目錄共用同一套「先重讀再改」。submitting：送單中，畫面內容不換。
const cartStore=createStoredList({storage:()=>localStorage,key:CART_KEY,parse:parseCart});
let submitting=false;
const frozen=()=>submitting||!!service?.pending;
// 同一份購物車在好幾個分頁同時確認時，只讓一頁送出。
const orderLock=createOrderLock({locks:navigator.locks,local:()=>localStorage,session:()=>sessionStorage});let leftAgreed=false;
const holdPending=()=>orderLock.keep({key:buyNow&&buyItem?'buy:'+buyItem.id:'cart',who:service.pending.owner});
import {bestDiscount,discountSeen,discountName,sameDiscount} from './discounts.mjs';
let locale=getLocale()==='zh'?'zh':'en',config=null,products=[],cart=[],current=null,code='',captchaToken='',widget=null,busy=false,service,method='',lastMessage=null;
const tr=(zh,en)=>locale==='zh'?zh:en,money=v=>'NT$ '+Number(v).toLocaleString(locale==='zh'?'zh-TW':'en-US');
const n=(tag,text,cls)=>{const e=document.createElement(tag);if(text!=null)e.textContent=text;if(cls)e.className=cls;return e};
// Messages are stored as [zh,en] so switching language re-renders them.
let placedPrompt=false;
// orderMessage：這句話是在會員自己的訂單畫面上說的（可能有應付金額），訂單收起時一起收；其他訊息照常顯示。
let orderMessage=false;
function tell(zh,en=zh){placedPrompt=false;lastMessage=zh?[zh,en]:null;orderMessage=!!zh&&!!current&&!code;$('message').textContent=zh?tr(zh,en):'';paintMessage()}
// 會員沒有查詢碼（訂單綁在帳號上），提到查詢碼的錯誤改用這組說法。
const MEMBER_ERROR_TEXT={connection:['連線結果未確認，請稍後再試一次；訂單可到「我的訂單」查看。','Connection interrupted. Please try again; your orders are under My orders.'],
 not_found:['找不到這張訂單，請到「我的訂單」確認。','Order not found. Please check My orders.'],
 conflict:['資料與上次送出的不同，請到「我的訂單」確認原本的訂單。','This differs from what you sent before. Check your original order under My orders.']};
function tellError(e){const pair=e&&((profile&&service?.pending?.owner!==null&&MEMBER_ERROR_TEXT[e.code])||CHECKOUT_ERRORS[e.code]);pair?tell(...pair):tell(...CHECKOUT_ERRORS.unknown)}
// 24-hour Taiwan time, no seconds and no AM/PM, whatever the phone's locale is.
function parts(iso){const p=Object.fromEntries(new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(new Date(iso)).map(x=>[x.type,x.value]));return p}
export function formatTaipei(iso,lang){const p=parts(iso);return lang==='zh'?`${p.year}/${p.month}/${p.day} ${p.hour}:${p.minute}（台灣時間）`:`${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute} (Taiwan time, UTC+8)`}
const fmt=iso=>formatTaipei(iso,locale),hhmm=iso=>{const p=parts(iso);return p.hour+':'+p.minute};
function paintCheckoutIntro(){const intro=document.querySelector('p.intro');if(!intro||preview)return;const needLogin=!profile&&config?.allow_guest_checkout!==true;intro.dataset.zh=needLogin?'請先登入會員，再留下聯絡方式。':'選好收藏，留下聯絡方式。付款後由 Wu Jacky 核對並安排交付。';intro.dataset.en=needLogin?'Please sign in before leaving your contact details.':'Choose your collection and leave your contact details. Wu Jacky verifies your payment and arranges delivery.';intro.textContent=locale==='zh'?intro.dataset.zh:intro.dataset.en}
function translate(){
 document.documentElement.lang=locale==='zh'?'zh-Hant':'en';signInLinks();paintCheckoutIntro();
 document.querySelectorAll('[data-zh]').forEach(e=>{if(e.matches('p.intro'))return;e.textContent=locale==='zh'?e.dataset.zh:e.dataset.en});applyRules(document,config,locale==='zh');
 if(!preview)document.title=tr('Wu Jacky｜自助結帳','Wu Jacky | Checkout');if(blocked)setCheck(checkState);renderTerms();renderMethods();renderCart();if(current)renderOrder(current);
 $('message').textContent=lastMessage?tr(...lastMessage):'';
}
// 條款（Jacky 12/06）：上方固定露出 3 條重點，完整條款收在「查看完整條款（共 N 條）」裡。
function renderTerms(){const box=$('terms');box.replaceChildren();renderTermsNotice();
 if(termsWait()){$('termsSummary').textContent=tr('查看完整條款（等待最新版本）','View full terms (waiting for the latest version)');return}
 if(!config)return;const lines=String(locale==='zh'?config.terms_zh:config.terms_en).split('\n').filter(Boolean);lines.forEach((line,i)=>{const li=n('li',line.replace(/^\d+\.\s*/,''));if(clauseNeedsShopEmail(line,i,lines.length)){li.append(document.createTextNode(locale==='zh'?' 聯絡信箱：':' Contact: '));const a=document.createElement('a');a.className='email-link';a.href=SHOP_EMAIL_HREF;a.textContent=SHOP_EMAIL_TEXT;li.append(a)}box.append(li)});$('termsSummary').textContent=tr(`查看完整條款（共 ${lines.length} 條）`,`View full terms (${lines.length})`)}
// 開頁後後台換了條款版本：送單會被拒絕（terms_changed）。重讀設定、換成新條款、取消勾選，讀到新版本才開放重送。
// 不代勾、不自動重送；購物車、聯絡資料和付款方式都留著。termsState：''、loading、offline（讀不到）、same（還是舊版）、updated。
let termsState='',termsNotice=null,termsKept=false,methodLost=false,rejectedTerms='',sameTimes=0;
const termsWait=()=>['loading','offline','same'].includes(termsState);
const methodOpen=()=>(config?.payment_methods||[]).includes(method==='p8591_hk'?'p8591':method);
const TERMS_NOTICE={loading:['條款已更新，正在讀取最新版本…','The terms were updated. Loading the latest version…'],
 offline:['條款已更新，但現在讀不到最新版本，所以這次沒有下單。請按「重新載入條款」。','The terms were updated, but the latest version could not load, so no order was placed. Press "Reload terms".'],
 same:['條款已更新，但讀到的還是原本的版本，所以這次沒有下單。請稍後按「重新載入條款」。','The terms were updated, but the earlier version was returned, so no order was placed. Press "Reload terms" in a moment.'],
 updated:['條款已更新，這次沒有下單。請閱讀上方的條款並重新勾選同意，再按「確認下單」。','The terms were updated, so no order was placed. Read the terms above, tick the box again, then place the order.'],
 login:['條款已更新，這次沒有下單。現在需要登入會員才能下單，請先登入或註冊。','The terms were updated, so no order was placed. Ordering now requires an account. Please sign in or sign up first.']};
// 「資料都還在」只有這張單是在這次開頁填的才能說；重新整理後表單可能是空的。
const TERMS_KEPT=['購物車和已填的資料都還在。','Your cart and details are still here.'],TERMS_CHECK=['請先確認聯絡資料和付款方式。','Check your contact details and payment method first.'];
// 同一次開頁第二次以後仍讀到舊版：不要讓客人一直重試。
const TERMS_STUCK=['仍無法下單請聯絡官方 LINE。','If you still cannot order, please contact us on LINE.'];
const METHOD_LOST=['這個付款方式目前不開放，請改選。','This payment method is not available now. Please choose another.'];
const METHOD_KEPT=['這次沒有下單，購物車和已填的資料都還在。','No order was placed. Your cart and details are still here.'];
function renderTermsNotice(){if(!termsNotice){if(!termsState&&!methodLost)return;
  termsNotice=n('div',null,'terms-notice');termsNotice.setAttribute('role','status');const text=n('p'),lost=n('p',null,'flag'),again=n('button',null,'secondary');again.type='button';again.onclick=()=>run(()=>refreshTerms(rejectedTerms,termsKept,true));termsNotice.append(text,lost,again)}
 // 只是付款方式被關掉：說明放在付款方式上面；條款換了就放在條款下面。
 const spot=termsState?'terms':methodLost==='alone'?'methods':termsNotice.dataset.spot;if(spot!==termsNotice.dataset.spot){termsNotice.dataset.spot=spot;spot==='methods'?$('twMethods').before(termsNotice):($('terms').closest('details')||$('terms')).after(termsNotice)}
 const [text,lost,again]=termsNotice.children;termsNotice.hidden=!termsState&&!methodLost;text.hidden=!termsState;
 if(termsState){const more=['loading','login'].includes(termsState)?null:termsKept?TERMS_KEPT:TERMS_CHECK;text.textContent=tr(...TERMS_NOTICE[termsState])+(more?tr(more[0],' '+more[1]):'')+(termsState==='same'&&sameTimes>1?tr(TERMS_STUCK[0],' '+TERMS_STUCK[1]):'')}
 lost.hidden=!methodLost;lost.textContent=methodLost?tr(...METHOD_LOST)+(methodLost==='alone'?tr(METHOD_KEPT[0],' '+METHOD_KEPT[1]):''):'';again.textContent=tr('重新載入條款','Reload terms');again.hidden=!['offline','same'].includes(termsState)}
// 勾選框只在換條款時才鎖、讀到才開；未登入的訪客另外由 guestView 鎖住，不在 sync() 動它。
function setTerms(state){termsState=state;$('orderForm').accepted_terms.disabled=termsWait();renderTerms();sync()}
// rejected：剛被拒絕的版本。byHand：客人自己按了重新載入；後台可能已換回原本那版，就以讀到的為準（版本不對伺服器仍會拒絕）。
async function refreshTerms(rejected,kept,byHand=false){rejectedTerms=rejected;termsKept=kept;$('orderForm').accepted_terms.checked=false;tell('');setTerms('loading');termsNotice.scrollIntoView({block:'center'});
 // 設定是公開資料，不帶會員憑證：登入剛好失效也讀得到條款。
 const next=await service.call('config',{},null,undefined,null).catch(()=>null);
 if(!next?.terms_version||!next.terms_zh||!next.terms_en){setTerms('offline');return}
 if(next.terms_version===rejected&&!byHand){sameTimes++;setTerms('same');return}
 useNewTerms(next)}
function useNewTerms(next){config=keepPersonal(next);const login=config.enabled&&!config.allow_guest_checkout&&!preview&&!profile;
 if(method&&!methodOpen()){method='';methodLost=!login}
 setTerms(login?'login':'updated');renderMethods();renderCart();const fold=$('terms').closest('details');if(fold)fold.open=true;
 if(!config.enabled)closeCheckout();else if(login){noticeMode('login');guestView(true)}
 termsNotice.scrollIntoView({block:'center'})}
// 送單被拒絕，因為折扣剛開始、剛結束、被收回，或已用在另一張訂單：重讀設定、換成新的金額，請客人看過再按一次。不自動重送。
// 讀不到，或折扣其實沒變（是商品改價）：回傳 false，照原本的錯誤說明。
async function refreshDiscount(payload){const next=await service.call('config').catch(()=>null);if(!next?.discounts)return false;
 const sum=payload.items.reduce((s,i)=>s+i.expected_price*i.qty,0),best=isOverseas(payload.payment_method)?null:bestDiscount(next.discounts,sum,clockNow()),now=discountSeen(best,sum);
 config={...config,discounts:next.discounts};renderCart();if(sameDiscount(now,payload.discount))return false;
 tell(`折扣剛才有變動，這次還沒有下單。現在商品應付 ${money(now.payable)}（剛才顯示 ${money(payload.discount.payable)}），確認後請再按一次「確認下單」。`,`The discount just changed, so no order was placed. The items now come to ${money(now.payable)} (it showed ${money(payload.discount.payable)}). Check it, then place the order again.`);$('message').scrollIntoView({block:'center'});return true}
// 送單被拒絕，因為後台剛關掉這個付款方式（method_unavailable），或改成限會員（login_required）：重讀設定，換成現在能用的選項。
// 不代選、不自動重送；條款版本也換了就走上面換條款的流程。讀不到，或讀到的還是舊設定：畫面不動，回傳 false，照原本的錯誤說明。
async function refreshOptions(code,payload,kept){
 const next=await service.call('config',{},null,undefined,null).catch(()=>null);
 if(!next?.terms_version||!next.terms_zh||!next.terms_en||!Array.isArray(next.payment_methods))return false;
 if(next.terms_version!==payload.terms_version){rejectedTerms=payload.terms_version;termsKept=kept;$('orderForm').accepted_terms.checked=false;tell('');useNewTerms(next);return true}
 const login=next.enabled&&!next.allow_guest_checkout&&!preview&&!profile,gone=!next.payment_methods.includes(method==='p8591_hk'?'p8591':method);
 if(next.enabled&&!login&&!(code==='method_unavailable'&&gone))return false;
 config=keepPersonal(next);if(gone){method='';methodLost=next.enabled&&!login&&'alone'}
 renderMethods();renderCart();renderTermsNotice();sync();
 if(!config.enabled){closeCheckout();return true}
 if(login){tell(...CHECKOUT_ERRORS.login_required);noticeMode('login');guestView(true);$('signInNotice').scrollIntoView({block:'center'});return true}
 tell('');termsNotice.scrollIntoView({block:'center'});return true}
function methodCard(value,label,group,available){const l=n('label',null,'method'+(available?'':' off'));const i=document.createElement('input');i.type='radio';i.name='payment_method';i.value=value;i.disabled=!available;i.checked=method===value;i.onchange=()=>{method=value;renderMethods();sync()};l.append(i,n('span',label));if(group)l.append(n('small',group));if(!available)l.append(n('small',tr('暫不開放','Not available')));return l}
function renderMethods(){
 const tw=$('twMethods'),groups=$('currencyGroups'),field=$('p8591Field'),amounts=$('p8591Amounts');
 // 先把 8591 會員編號欄搬回新台幣組下方，免得清掉港幣組時連欄位（和已填的編號）一起被移除。
 $('methodNote').after(field,amounts);tw.replaceChildren();groups.replaceChildren();
 const open=config?.payment_methods||[];
 for(const c of taiwanMethodCards(config))tw.append(methodCard(c.value,tr(c.zh,c.en),'',c.available));
 // 其他幣別各自一個收合區塊，預設收起；選到的那組保持展開。
 // 8591 香港區放在港幣組，跟台灣區一樣要後台有開 8591 才出現；不屬於「需先聯繫」的方式。
 for(const [key,gzh,gen,base] of CURRENCY_GROUPS){const list=key==='hkd'&&open.includes('p8591')?[...base,P8591_HK]:base;const d=n('details',null,'other-details currency-group');d.dataset.currency=key;d.open=list.some(m=>m[0]===method);if(d.open)$('otherCurrencies').open=true;d.append(n('summary',tr(gzh,gen)));const grid=n('div',null,'method-grid');for(const [v,zh,en] of list)grid.append(methodCard(v,tr(zh,en),'',true));d.append(grid);groups.append(d)}
 // 海外方式：後台開了就能直接送單（Jacky 12/07）；沒開才顯示「請先聯繫」。
 $('otherNotice').hidden=!(isOverseas(method)&&!open.includes(method));
 // No notice while choosing a method: 8591 and LINE Pay details appear on the order page after it is placed.
 renderCardlessNote();
 // 會員編號欄跟著選到的區移動：台灣區在新台幣組下方，香港區在港幣組裡。
 const hk=method==='p8591_hk';if(hk)groups.querySelector('[data-currency="hkd"]')?.append(field,amounts);
 {const s=field.querySelector('span'),[zh,en]=hk?['8591 香港區會員編號（必填）','8591 Hong Kong member number (required)']:['8591 台灣區會員編號（必填）','8591 Taiwan member number (required)'];s.dataset.zh=zh;s.dataset.en=en;s.textContent=tr(zh,en)}
 field.hidden=!is8591Choice(method);$('orderForm').p8591_member.required=is8591Choice(method);if(cart.length&&config?.discounts)renderTotal();renderP8591Preview();
}
// 折扣（資料庫套用折扣後，設定才會有 discounts；沒有就和以前完全一樣）。海外付款不自動折。金額以伺服器為準，這裡只是先算給客人看。
const clockNow=()=>Date.now()+(service?.serverClock?.offset||0);
const bestNow=(subtotal,m=method)=>isOverseas(m)?null:bestDiscount(config?.discounts,subtotal,clockNow());
// 重讀的是公開設定，裡面沒有個人折扣：沿用已經讀到的。
const keepPersonal=next=>next?.discounts?{...next,discounts:{...next.discounts,personal:config?.discounts?.personal||[]}}:next;
const discountLines=(best,due)=>[[tr('原價','Original price'),money(best.original)],[tr(...discountName(best)),'−'+money(best.amount)],[due,money(best.payable)]].map(([k,v],i)=>{const p=n('span',null,'total-line'+(i===1?' is-off':i===2?' is-due':''));p.append(n('span',k),n('strong',v));return p});
// 無卡存款要出門到 ATM：選的時候就說要去哪一家、多久內付清；金額有零頭或超過銀行上限也先提醒。
function renderCardlessNote(){const box=$('methodNote'),on=['cardless','cardless2'].includes(method)&&!current;box.hidden=!on;box.replaceChildren();if(!on)return;
 const bank=String(config?.cardless_banks?.[method]||'').trim(),{hold}=orderRules(config),warn=cardlessAmountWarning(cartReady()?cartSubtotal():0,bank);
 box.append(n('p',tr(...cardlessChoice(bank,hold===null?null:duration(hold)))));if(warn)box.append(n('p',tr(...warn),'pay-closed'))}
function renderTotal(){if(pendingBlocked()||orderInStep())return;const box=$('total'),order=service?.pending,sum=order?order.payload.items.reduce((s,i)=>s+i.expected_price*i.qty,0):rawSubtotal();
 // 重試中的訂單：照送出時記下的應付金額，不用現在的折扣重算。
 const seen=order?.payload.discount,best=order?(seen&&seen.source!=='none'?{...seen,original:sum,amount:sum-seen.payable}:null):bestNow(sum),label=order?tr('原訂單商品合計 ','Total of this order '):tr('商品合計 ','Total ');
 box.classList.toggle('has-discount',!!best);
 if(!best){const skipped=!order&&isOverseas(method)&&sum>0&&bestDiscount(config?.discounts,sum,clockNow());box.textContent=label+money(sum);if(skipped)box.append(n('small',tr('海外付款不會自動折扣，實際金額以報價為準。','Discounts are not applied automatically to overseas payments; the quote is final.'),'total-note'));return}
 box.replaceChildren(...discountLines(best,order?tr('原訂單應付','Amount due for this order'):tr('應付','Amount due')))}
// 8591: show subtotal, fee and amount to pay before ordering (the server fixes the same numbers).
const amountLines=a=>{const [zh,en]=p8591AmountLines(a);return (locale==='zh'?zh:en).map(t=>n('p',t))};
function cartSubtotal(){const pending=service?.pending;if(pending)return pendingTotal(pending);const sum=rawSubtotal();return bestNow(sum)?.payable??sum}
function rawSubtotal(){return cart.reduce((sum,i)=>{const p=products.find(p=>p.id===i.id);return itemState(p,i.qty)==='ok'?sum+p.price*i.qty:sum},0)}
// V3 P1-3：下單前就列出商品金額、8591 手續費和實際應付總額（與下單後、伺服器同一算式 p8591Amounts）；海外付款仍只給參考說明。
function renderP8591Preview(){const box=$('p8591Amounts');const a=is8591Choice(method)&&!current&&cartReady()?p8591Amounts(cartSubtotal(),config?.p8591?.fee_percent??6,config?.p8591?.min_fee??6):null;box.hidden=!a;box.replaceChildren(...(a?amountLines(a):[]));renderP8591Check()}
function renderP8591Check(){const out=$('p8591Check');if(!out)return;const h=is8591Choice(method)?p8591MemberHint($('orderForm').p8591_member.value):null;out.textContent=h?tr(...h.text):'';out.className='p8591-check'+(h?(h.ok?' ok':' warn'):'')}
$('orderForm').p8591_member.addEventListener('input',renderP8591Check);
// Two-section cart (Jacky 12/08): only items that can be checked out are ordered; the rest stay in the cart for later.
const isOk=i=>itemState(products.find(p=>p.id===i.id),i.qty)==='ok',okCart=()=>service?.pending?cart:cart.filter(isOk);// 待確認的訂單內容已固定，不看現在的庫存
// 客人按加減或移除：購物車先重讀最新內容，只改這一項。立即購買只改這次的商品，不碰購物車。
function changeCart(change){if(frozen())return;
 if(preview)cart=change(cart);else if(buyNow){cart=change(cart);buyItem=cart[0]||null;updateBuyNow(sessionStorage,buyItem)}else cart=cartStore.update(change);
 renderCart();sync()}
// 有結果待確認的訂單時，畫面列出那張訂單的商品（重試送出的就是它），不是現在的購物車。
function loadCart(){if(preview)return;const saved=cartStore.read(),pending=service?.pending;if(buyNow)otherCart=saved;
 cart=pending?(pendingBlocked()?[]:pending.payload.items.map(({id,qty})=>({id,qty}))):buyNow?(buyItem?[buyItem]:[]):saved}
// 其他分頁改了購物車：更新畫面和金額。送單中不換；確認畫面開著而內容不同時，關掉並請客人重新確認。
function syncCart(){if(preview||booting||loadFailed||frozen())return;
 const before=JSON.stringify([cart,otherCart.length]);loadCart();if(JSON.stringify([cart,otherCart.length])===before)return;
 renderCart();sync();if(($('digitsConfirm').open||$('emailConfirm').open)&&!sameItems(confirming.items,okCart()))askAgain()}
let confirming=null;
function askAgain(){confirming=null;for(const id of ['digitsConfirm','emailConfirm'])$(id).close();tell('購物車內容剛才有變動，這次還沒有送出。請核對商品和金額，再按一次「確認下單」。','Your cart just changed, so nothing was submitted. Check the items and total, then place the order again.');$('message').scrollIntoView({block:'center'})}
// 按下確認前再讀一次最新購物車；和確認畫面不同就不送。
function stillConfirmed(payload){syncCart();if(confirming===payload&&sameItems(payload.items,okCart()))return true;askAgain();return false}
function itemLabel(state,p){return {inquiry:tr('請洽詢','Ask for a quote'),short:tr(`庫存只剩 ${p?.stock_quantity??0} 件`,`Only ${p?.stock_quantity??0} left`),unavailable:tr('已售完或暫停供應','Sold out or unavailable'),missing:tr('商品已下架','No longer listed')}[state]||''}
let booting=true,loadFailed=false;
// 後台「正在結帳」：只有已登入會員、還沒成立訂單時回報步驟（見 checkout-presence.mjs）。看既有訂單、訪客、暫停下單都不報。
let touched=false;for(const type of ['input','change'])$('orderForm').addEventListener(type,()=>{touched=true;presence?.sync()});
const presence=preview?null:createPresence({doc:document,win:window,session:()=>members?.session,state:()=>booting||loadFailed||!profile||away||current||!config?.enabled||members?.session?.user?.id!==profile.user_id?'':submitting||service?.pending?'sending':touched?'form':'cart'});
function buyNowBanner(){const b=n('p',null,'held-banner buy-now-banner');const others=otherCart.length;b.append(document.createTextNode(others?tr(`立即購買：這次只結下面這件商品；購物車裡的 ${others} 項保留不變。`,`Buy now: only the item below is in this order; the ${others} item(s) in your cart stay as they are.`):tr('立即購買：這次只結下面這件商品。','Buy now: only the item below is in this order.')));if(others){const a=n('a',tr('改為結帳整個購物車','Check out my whole cart instead'));a.href='checkout.html';b.append(' ',a)}return b}
// 待確認的訂單不是目前這個帳號送的（或會員還沒登入）：不顯示內容、不能重試，先請對方登入原帳號。
const pendingBlocked=()=>!!service?.pending&&service.pendingAccess!=='ok';
const pendingTotal=o=>o.payload.discount?.payable??o.payload.items.reduce((sum,i)=>sum+i.expected_price*i.qty,0);
// 重試畫面：單價、數量、合計都用訂單送出時保存的內容；現在的供貨狀態和售價另外標示。
function renderPending(box,order){
 $('cartWarning')?.setAttribute('hidden','');
 if(pendingBlocked()){box.append(n('p',tr('有一筆訂單等原帳號確認，登入後才會顯示內容。','An order is waiting for its own account. Sign in to that account to see it.'),'held-banner'));$('total').textContent='';renderP8591Preview();return}
 box.append(n('p',tr('以下是這張訂單送出時的商品和價格，結果還在等確認。','These are the items and prices from when this order was sent; its result is not confirmed yet.'),'held-banner'));
 for(const i of order.payload.items){const p=products.find(p=>p.id===i.id),v=order.view?.find(v=>v.id===i.id)||p,row=n('div',null,'item');
  row.append(n('strong',v?(locale==='zh'?v.name:(v.name_en||v.name)):tr('已下架商品','Unlisted item')),n('small',(v?.sku?v.sku+' · ':'')+money(i.expected_price)+' × '+i.qty));
  const note=v?.note??accountNote(p);if(note)row.append(n('small',tr(...note),'account-note'));
  const state=itemState(p,i.qty),now=state==='ok'?tr('可供貨','available'):itemLabel(state,p);
  row.append(n('p',tr('目前供貨：','Availability now: ')+now+(p?.price>0&&p.price!==i.expected_price?tr(`・目前售價 ${money(p.price)}`,` · Current price ${money(p.price)}`):''),'small stock-now'));
  box.append(row)}
 renderTotal();renderCardlessNote();renderP8591Preview();
}
// 訂單成立後，步驟 01 改放這張訂單（預設收合），不再顯示已經清空的購物車。同時有另一筆結果待確認時，仍顯示待確認的那筆。
const orderInStep=()=>!!current&&!booting&&!service?.pending;
function orderHeading(o){if(o.auto_cancelled||o.status==='cancelled')return ['訂單已取消','Order cancelled'];if(o.status==='refunded')return ['訂單已退款','Order refunded'];if(o.expired)return ['訂單期限已過','Order deadline passed'];
 return justDone?['本次訂單已成立','This order is placed']:['訂單已成立','Order placed']}
function renderStepOne(){const items=$('items'),title=items.closest('.card')?.querySelector('h2'),link=$('total').nextElementSibling,on=orderInStep();
 const [zh,en]=on?orderHeading(shown(current)):['確認購物車','Review your cart'];if(title){title.dataset.zh=zh;title.dataset.en=en;title.textContent=tr(zh,en)}$('total').hidden=on;
 // 購物車另外留入口：還有商品就去購物車，空的就回賣場。
 const left=on?(preview?cart:cartStore.read()).length:0,[a,b]=!on?['回賣場調整商品','Edit items in the store']:left?[`購物車還有 ${left} 項商品，去看看 →`,`${left} item(s) still in your cart. View cart →`]:['回賣場選購 →','Back to the store →'];
 if(link){link.dataset.zh=a;link.dataset.en=b;link.textContent=tr(a,b);link.setAttribute('href',left?'checkout.html':'shop.html')}
 if(!on)return false;
 // 登入的人換了：和訂單內容一起收起。
 const open=!!items.querySelector('details')?.open;items.replaceChildren();$('cartWarning')?.setAttribute('hidden','');if(withheld())return true;
 const o=current,list=o.items||[],units=list.reduce((sum,i)=>sum+i.quantity,0),box=n('details',null,'ordered-items');box.open=open;
 box.append(n('summary',units?tr(`查看這張訂單的商品（${units} 件・${money(o.total)}）`,`View items in this order (${units} · ${money(o.total)})`):tr(`訂單 ${o.code}・${money(o.total)}`,`Order ${o.code} · ${money(o.total)}`)));
 for(const i of list){const p=products.find(p=>p.name===i.name),row=n('div',null,'item');row.append(n('strong',locale==='zh'?i.name:(p?.name_en||i.name)),n('small',(i.unit_price==null?'':money(i.unit_price)+' × ')+i.quantity));box.append(row)}
 items.append(box);return true}
function renderCart(){
 if(renderStepOne()){renderCardlessNote();renderP8591Preview();return}
 const box=$('items');box.replaceChildren();if(booting||loadFailed){const rows=Math.max(1,Math.min(cart.length,6));for(let i=0;i<rows;i++){const r=n('div',null,'item loading-row');r.append(n('strong',i?'\u00a0':loadFailed?tr('購物車暫時無法載入','Your cart could not be loaded'):tr('正在載入購物車…','Loading your cart…'),'loading'),n('small','\u00a0'),n('span',null,'loading-qty'));box.append(r)}return}if(service?.pending){renderPending(box,service.pending);return}const problems=[];
 if(buyNow&&!current)box.append(buyNowBanner());
 const held=cart.filter(i=>!isOk(i));if(held.length&&!current&&!buyNow){const b=n('p',tr('購物車還有 {n} 項需要先處理，這次不會一起結帳，會留在購物車。','{n} cart line(s) need attention and will not be included in this order; they stay in your cart.').replace('{n}',held.length),'held-banner');box.append(b)}
 for(const item of [...cart.filter(isOk),...held]){
  const p=products.find(p=>p.id===item.id),state=itemState(p,item.qty),name=p?(locale==='zh'?p.name:(p.name_en||p.name)):tr('已下架商品','Unlisted item');
  const row=n('div',null,'item'+(state==='ok'?'':' problem'));row.append(n('strong',name),n('small',(p?.sku?p.sku+' · ':'')+(p&&p.price!=null?money(p.price)+' × '+item.qty:'')));{const note=accountNote(p);if(note)row.append(n('small',tr(...note),'account-note'));else if(p)row.append(n('small',tr('Mini PTC 帳號及密碼','Mini PTC account with username and password'),'account-note'))}
  if(state!=='ok'){row.append(n('p',itemLabel(state,p)+(buyNow?tr('，已停止結帳，請回商品頁調整數量。',' — checkout stopped; go back and lower the quantity.'):tr('（這次不結帳）',' (not in this order)')),'flag'));problems.push(name)}
  if(!current){
   const ctl=n('div',null,'qty-row'),minus=n('button','−'),qty=n('span',String(item.qty),'qty'),plus=n('button','＋'),remove=n('button',tr('移除此項','Remove'),'secondary remove');
   for(const b of [minus,plus,remove])b.type='button';
   minus.setAttribute('aria-label',tr('減少數量','Decrease'));plus.setAttribute('aria-label',tr('增加數量','Increase'));
   // 單項上限＝庫存；整筆上限＝max_units（所有可結帳商品數量加總，order-limits.mjs）。
   const max=Math.min(Number.isInteger(p?.stock_quantity)?p.stock_quantity:1,maxUnits());
   minus.disabled=item.qty<=1;plus.disabled=item.qty>=max||(state==='ok'&&orderUnits(okCart())>=maxUnits());if(frozen())minus.disabled=plus.disabled=remove.disabled=true;
   minus.onclick=()=>changeCart(list=>setCartQty(list,item.id,q=>q-1));plus.onclick=()=>changeCart(list=>setCartQty(list,item.id,q=>q<max?q+1:q));remove.onclick=()=>changeCart(list=>removeFromCart(list,item.id));
   ctl.append(minus,qty,plus,remove);row.append(ctl);
  }
  box.append(row);
 }
 if(!cart.length)box.append(n('p',buyNowLost?tr('立即購買的選擇已失效（超過 2 小時或在其他分頁開啟），請回商品頁重新選擇；購物車內容沒有變動。','This Buy now selection has expired (over 2 hours, or opened in another tab). Choose the item again; your cart has not changed.'):tr('購物車目前是空的，請先回賣場加入商品。','Your cart is empty. Add items in the store first.')));
 const warn=$('cartWarning')||Object.assign(n('p',null,'flag'),{id:'cartWarning'});if(!warn.isConnected)$('submit').before(warn);
 renderTotal();renderCardlessNote();renderP8591Preview();
 const units=orderUnits(okCart()),limit=maxUnits();
 warn.textContent=problems.length&&!okCart().length?(buyNow?tr('庫存不足，這次立即購買已停止結帳，不會改用其他數量或商品。','Not enough stock, so this Buy now was stopped; no other quantity or item is used instead.'):tr('購物車裡沒有可以直接結帳的商品，請回賣場處理或用 LINE 詢問。','Nothing in your cart can be checked out here; go back to the store or ask us on LINE.')):units>limit?orderRules(config).maxUnits===null?tr('商品件數超過單筆訂單上限，請先減少數量。','Too many items for one order; please lower the quantity.'):tr(`一筆訂單最多 ${limit} 件，目前 ${units} 件，請先減少數量。`,`One order can have at most ${limit} items (now ${units}); please lower the quantity.`):'';warn.hidden=!warn.textContent;
}
function maxUnits(){return maxUnitsFrom(config)}
// 購物車是空的：不顯示聯絡資料、付款方式和條款。有訂單或有待確認的訂單時照常顯示。
function hideWhenEmpty(){$('contactCard').classList.toggle('no-cart',!cart.length&&!current&&!service?.pending)}
function cartReady(){return okCart().length>0&&orderUnits(okCart())<=maxUnits()}
function sync(){presence?.sync();
 if(!booting)hideWhenEmpty();
 document.querySelectorAll('button').forEach(b=>{if(!b.closest('.qty-row'))b.disabled=busy});
 const taiwan=methodOpen(),accepted=$('orderForm').accepted_terms.checked,canOrder=!termsWait()&&!away&&!!config?.enabled&&(config.allow_guest_checkout||preview||!!profile);
 // 沒勾條款也可以按送出：按下去會在條款旁顯示紅字並捲過去，而不是讓按鈕沒反應
 // 重試待確認的訂單：內容早已確認並固定，不看現在的庫存和付款方式選擇（重新整理後兩者都可能是空的）。
 $('submit').disabled=busy||!canOrder||pendingBlocked()||(!preview&&!captchaToken)||(!service?.pending&&(!cartReady()||!taiwan))||!!current;
 $('buyerFields').disabled=busy||!!service?.pending;
 if(termsState==='updated'&&accepted||methodLost&&method){if(accepted&&termsState==='updated')termsState='';if(method)methodLost=false;renderTermsNotice()}
 $('submit').textContent=service?.pending?tr('重試原訂單（資料已保留）','Retry the same order'):tr('確認下單，查看付款資訊','Place order & view payment details');
 if(current){const o=shown(current),open=['pending_review','awaiting_payment'].includes(o.status);$('report').disabled=busy||o.payment_reported||o.expired||!open||!['pay','report_only'].includes(payInfoMode(o));$('cancelOrder').disabled=busy||current.received>0||current.payment_reported||!open}
 renderStale();renderLastOrder();
}
const statuses={pending_review:['待付款','Awaiting payment'],awaiting_payment:['待付款','Awaiting payment'],arrived_for_check:['已核款・待人工交付','Payment verified · awaiting delivery'],completed:['已完成交付','Delivered'],cancelled:['已取消','Cancelled'],refund_pending:['退款處理中','Refund in progress'],refunded:['已退款','Refunded'],paid_awaiting_purchase:['已核款・處理中','Payment verified · processing'],ordered_from_supplier:['處理中','Processing']};
function statusText(o){
 // 自動取消不一定是沒付款：也可能已準時付款但沒在期限內回報（B-PAY-CLOCK）。不說「未付款」，請已付款的人找 LINE。
 if(o.auto_cancelled)return CLOCK_METHODS.includes(o.payment_method)?tr('期限內未收到付款回報，已自動取消・已付款請聯絡官方 LINE','No payment report in time; cancelled automatically · if you paid, contact official LINE'):tr('逾時未付款，已自動取消','Not paid in time; cancelled automatically');
 if(o.status==='cancelled')return tr(...statuses.cancelled);
 if(reportedAwaitingCheck(o)||(o.payment_reported&&o.received===0&&['pending_review','awaiting_payment'].includes(o.status)))return tr(...REPORTED_STATUS);
 if(o.expired)return tr('付款期限已過，請先聯絡官方 LINE','Payment deadline passed; contact official LINE');
 // 付款期限已過、還在回報寬限內（Jacky 12/11）：不能再付，已在期限內付清的仍可回報。
 if(payInfoMode(o)==='unknown')return o.pay_closed?tr('付款期限已過，回報期限待確認','Payment closed. Report deadline unverified.'):tr('付款期限待確認','Payment deadline unverified');
 if(payInfoMode(o)==='stop'&&['pending_review','awaiting_payment'].includes(o.status))return tr('請確認訂單狀態，暫勿付款','Check your order status before paying');
 if(payInfoMode(o)==='stop')return tr(...(statuses[o.status]||[o.status,o.status]));
 if(o.pay_closed)return tr(`付款期限已過・已付清請於 ${hhmm(o.report_until)} 前回報`,`Payment deadline passed · if you paid in time, report by ${hhmm(o.report_until)}`);
 const p8=p8591Status(o);if(p8)return tr(...p8);
 const ov=overseasStatus(o);if(ov)return tr(...ov);
 if(['pending_review','awaiting_payment'].includes(o.status)&&o.received===0)return o.report_until&&o.report_until!==o.hold_until?tr(`待付款（${hhmm(o.hold_until)} 前付款・${hhmm(o.report_until)} 前回報）`,`Awaiting payment (pay by ${hhmm(o.hold_until)} · report by ${hhmm(o.report_until)})`):tr(`待付款（保留至 ${hhmm(o.hold_until)}）`,`Awaiting payment (held until ${hhmm(o.hold_until)})`);
 return tr(...(statuses[o.status]||[o.status,o.status]));
}
function holdLeft(o){if(!o||!o.hold_until||o.expired||o.payment_reported||o.received>0||(CLOCK_METHODS.includes(o.payment_method)&&payInfoMode(o)!=='pay')||!['pending_review','awaiting_payment'].includes(o.status))return '';const m=Math.ceil((new Date(o.hold_until)-clock())/60000);if(m<=0)return '';if(m>120){const h=Math.floor(m/60);return tr(`（剩約 ${h} 小時）`,` (about ${h} h left)`)}return tr(`（剩約 ${m} 分鐘）`,` (${m} min left)`)}
// Jacky 12/07：摘要只留必要的（編號、狀態、付款方式），付款期限改成每秒倒數的計時器。
function renderSummary(){if(!current)return;const o=shown(current);const lines=[tr('訂單編號：','Order: ')+o.code+' · '+(holdLeft(o)?tr('待付款','Awaiting payment'):statusText(o)),tr('付款方式：','Payment: ')+methodName(o.payment_method,p8591Region(o))];if(o.p8591?.member)lines.push(tr('8591 會員編號：','8591 member number: ')+'No. '+o.p8591.member);if(o.discount)lines.push(tr('折扣：','Discount: ')+tr(...discountName(o.discount))+tr(`，原價 ${money(o.discount.original)}，折 ${money(o.discount.amount)}`,`, original ${money(o.discount.original)}, −${money(o.discount.amount)}`));if(o.p8591?.payable!=null)lines.push(tr('8591 應付金額：','Amount to pay on 8591: ')+money(o.p8591.payable));else if(reportedAwaitingCheck(o)){lines.push(tr('訂單總額：','Order total: ')+money(o.total));if(o.reported_at)lines.push(tr('付款回報時間：','Payment reported at: ')+taipeiShort(o.reported_at))}else if(!holdLeft(o))lines.push(tr('金額：','Amount: ')+money(o.total));$('orderSummary').textContent=lines.join('\n');renderTimer()}
// 付款期間同時顯示回報截止（Jacky 12/14）：1 小時內付款、2 小時內回報；只有 report_until 晚於付款期限的單（轉帳、無卡、LINE Pay）才顯示。
function renderReportDeadline(o,show){const r=$('reportDeadline');if(!r)return;const on=show&&!!o?.report_until&&o.report_until!==o.hold_until&&new Date(o.report_until)>new Date(o.hold_until);r.hidden=!on;if(on)r.textContent=tr(`回報期限：${taipeiShort(o.report_until)} 前。付款後請按「前往回報付款」；逾時未回報會自動取消。`,`Report deadline: ${taipeiShort(o.report_until)} (Taiwan time). After paying, tap “Report payment”. Unreported orders are cancelled automatically.`)}
// 校正後的時間：伺服器有給時間（2 分鐘內）就用伺服器時間差；沒有就用伺服器的 pay_closed／expired 夾住裝置時間，
// 並在付款／回報期間每 60 秒向伺服器確認一次（只在分頁顯示時）；畫面階段只往前走，不會來回跳。
let skew=0,shownPhase='',shownId='',phaseRefresh=0;const clock=()=>Date.now()+skew;
const freshClock=()=>{const sc=service?.serverClock;return !!sc&&Date.now()-sc.at<120000};
function syncClock(o){const sc=service?.serverClock;skew=freshClock()?sc.offset:offsetFromFlags(o,Date.now(),sc?sc.offset:skew)}
function phaseNow(o){const p=payPhase(o,clock());return !freshClock()&&o.id===shownId?forwardPhase(p,shownPhase):p}
const shown=o=>orderForPhase(o,phaseNow(o));
// B-PAY-CLOCK：頁面開著跨過付款期限或回報期限時，立刻重畫（收起帳號與複製鈕、改成勿再付款），並向伺服器重抓一次狀態。
// A previous tab can still have a valid clock but stale payment instructions.
let revision=0, pendingCheck=null, queuedCheck=false, blocked=false;
// 前景自動重查連續失敗的次數：第一次失敗 15 秒後再查，連續兩次才遮住付款資訊，網路閃一下不會擋住客人。
let missedChecks=0;const RECHECK_MS=60000,RETRY_MS=15000,MISSED_LIMIT=2;
// 付款回報送出後沒拿到明確結果：先遮住付款資訊與表單，以重新查到的訂單狀態為準。
let reportUnsure=false;
// 按了取消但還不知道結果：查到最新狀態前，付款資訊、回報表單和取消鍵都不出現。
let cancelUnsure=false;
// 這個瀏覽器登入的人還是不是這一頁的會員：''（是）、'out'（已登出）、'other'（換了別人）。
let away='';
// openedAs：開頁時登入的人；veiled：忙碌中先收起，等那次操作結束再決定怎麼顯示。
let openedAs='',veiled=false;
// 會員資料（訂單、會員列、聯絡卡）只能從這裡打開：換語言、跨過期限、晚到的回應、操作結束都走同一個判斷。
// 換了人、登出，或忙碌中已經先收起時一律不打開；查詢碼開的訂單不受登入狀態影響，只收會員列。各處可以直接收起，不能直接打開。
const personGone=()=>veiled||!!away,withheld=()=>personGone()&&(!current||!code);
const paintMessage=()=>{$('message').hidden=blocked||withheld()&&orderMessage};
function reveal(back=false){
 paintMessage();if(orderInStep())renderStepOne();
 if(current)$('result').hidden=blocked||withheld();
 if(withheld())$('contactCard').classList.add('put-away');else if(back||!blocked)$('contactCard').classList.remove('put-away');
 if(personGone())$('memberBar').hidden=true;else if((back||!blocked)&&(profile||(booting||loadFailed)&&members?.session))$('memberBar').hidden=false}
// 目前遮罩的階段：'sending'（回報送出中）、'loading'（查詢中）、'failed'（查不到）、null（沒有遮）。
let checkState=null;
const gate=n('section',null,'card'), notice=n('p'), retry=n('button');
gate.id='orderCheck';gate.hidden=true;notice.setAttribute('role','status');
retry.type='button';retry.onclick=()=>refreshOrder(true);
// 會員登入失效：另開分頁登入，這一頁的回報內容和截圖都留著；回到這一頁會自動重新查詢。
const signIn=n('a',null,'button');signIn.href='account.html';signIn.target='_blank';signIn.rel='noopener';signIn.hidden=true;
gate.append(notice,retry,signIn);$('result').before(gate);
function setCheck(state){
 checkState=state;blocked=Boolean(state);gate.className='card check-'+(state||'none');
 gate.hidden=!blocked;
 $('result').hidden=blocked||withheld();
 paintMessage();
 retry.hidden=!['failed','signin','cancel_unsure'].includes(state);retry.className=state==='signin'?'secondary':'';signIn.hidden=state!=='signin';signIn.textContent=tr('重新登入','Sign in again');
 retry.textContent=tr('重新查詢','Retry');
 if(state==='signin'){$('memberBar').hidden=true;$('contactCard').classList.add('put-away');notice.textContent=away==='other'?tr('登入的帳號已經變更，這張訂單的內容已收起。請改用原本的帳號登入，再回到這一頁。訂單還在；已付款請勿重複付款。','A different account is signed in, so this order is hidden. Sign in to its own account, then return to this page. Your order is still here; if you already paid, do not pay again.'):tr('登入已過期，請重新登入同一個帳號，再回到這一頁。訂單還在；已付款請勿重複付款。','Your sign-in has expired. Sign in to the same account again, then return to this page. Your order is still here; if you already paid, do not pay again.');return}
 if(state==='cancel_unsure'){notice.textContent=tr('還不能確認訂單是否已取消，請先不要付款。請按「重新查詢」確認；已付款請勿重複付款，並聯絡官方 LINE。','We cannot confirm whether the order was cancelled. Do not pay for now. Press "Retry" to check; if you already paid, do not pay again and contact official LINE.');return}
 if(state!=='failed'){
  notice.textContent=state==='cancelling'?tr('正在確認取消結果，請先不要付款。','Confirming the cancellation. Please do not pay.'):state==='sending'?tr('付款回報送出中，請勿再次付款。請不要關閉頁面。','Sending your payment report. Please do not pay again. Keep this page open.'):tr('正在確認訂單狀態，請先不要付款。','Checking your order. Please wait before paying.');
  return;
 }
 const until=current?.hold_until;
 const deadline=validDeadline(until)?taipeiShort(until):'';
 notice.textContent=tr(
  '目前無法確認訂單狀態。已付款請勿重複付款。尚未付款請先重新查詢，確認仍可付款再操作。',
  'Unable to verify order status. Already paid? Do not pay again. If unpaid, retry and confirm payment is still open before paying.'
 )+(deadline?tr(` 原付款期限為台灣時間 ${deadline}，重查不會延長期限。`,` Original payment deadline: ${deadline} (Taiwan time). Retrying does not extend it.`):'');
}
const lookupCurrent=id=>code?service.lookup(code):service.lookupMember(id);
// 會員訂單而且登入已失效（查詢碼開的訂單不需要登入）。
const signedOut=e=>!code&&!preview&&['session_expired','login_required'].includes(e?.code);
const siteTimed=o=>CLOCK_METHODS.includes(o?.payment_method);
async function refreshOrder(foreground=false){
 if(preview||!current)return;
 if(foreground){
  if(pendingCheck===revision)return;
  // 回報還在送：維持「送出中」，等結果出來再查。
  if(busy){queuedCheck=true;if(!blocked)setCheck('loading');return}
  setCheck('loading');
 }else if(blocked||busy)return;
 phaseRefresh=Date.now();
 const id=current.id, ticket=++revision;
 if(foreground)pendingCheck=ticket;
 try{
  const o=await lookupCurrent(id);
  if(ticket!==revision||current?.id!==id)return;
  if(!o||o.id!==id)throw Error('Unexpected order');
  renderOrder(o);settleReport(o);
 }catch(e){
  if(ticket===revision){if(signedOut(e)&&(foreground||siteTimed(current)))setCheck('signin');else if(foreground&&cancelUnsure)setCheck('cancel_unsure');else if(foreground||++missedChecks>=MISSED_LIMIT&&siteTimed(current))setCheck('failed');renderStale()}
 }finally{if(pendingCheck===ticket)pendingCheck=null}
}
const holdPassed=o=>['p8591','overseas'].includes(payInfoMode(o))&&validDeadline(o.hold_until)&&Date.parse(o.hold_until)<=clock();
function watchPhase(){if(!current)return;const phase=phaseNow(current);
 if(phase!==shownPhase){renderOrder(current);if(Date.now()-phaseRefresh>=30000)refreshOrder();return}
 const waited=Date.now()-phaseRefresh;
 if(['pay','report'].includes(phase)&&document.visibilityState==='visible'&&(missedChecks?waited>=RETRY_MS:!freshClock()&&waited>=RECHECK_MS))refreshOrder();
 // 8591 與海外單：期限由伺服器判斷，時間到了就去問最新狀態。
 else if(holdPassed(current)&&document.visibilityState==='visible'&&waited>=30000)refreshOrder()}
// 前景自動重查第一次失敗：先提醒並暫停付款資訊的複製按鈕；下一次查到就恢復，連續兩次失敗才整個遮住。
const staleNote=n('p',null,'pay-closed');staleNote.id='staleNote';staleNote.hidden=true;staleNote.setAttribute('role','status');$('payInfo').before(staleNote);
function renderStale(){const on=missedChecks>0&&!blocked&&!!current&&['pay','report_only'].includes(payInfoMode(shown(current)));
 if(staleNote.hidden===on)staleNote.hidden=!on;const text=on?tr('訂單狀態暫時無法確認，已付款請勿再付。','We cannot confirm your order status right now. If you already paid, do not pay again.'):'';if(staleNote.textContent!==text)staleNote.textContent=text;
 for(const b of $('payInfo').querySelectorAll('.copy'))b.disabled=busy||on}
function renderTimer(){const t=$('holdTimer');if(!t)return;watchPhase();const o=current&&shown(current),left=holdLeft(o)?new Date(o.hold_until)-clock():0;t.hidden=!(left>0);renderReportDeadline(o,canReportPayment(o));if(!(left>0))return;const s=Math.floor(left/1000),h=Math.floor(s/3600),m=Math.floor(s%3600/60),sec=s%60,pad=x=>String(x).padStart(2,'0'),left_=(h?h+':'+pad(m):m)+':'+pad(sec);
 // 金額和期限放在同一條，第一眼就看得到。8591 用專屬賣場的應付金額；還沒有金額時只寫期限。
 const due=o.payment_method==='p8591'?o.p8591?.payable:isOverseas(o.payment_method)?null:o.total-(o.received||0),sum=due>0?money(due)+'｜':'';
 t.textContent=tr(`⏱ ${sum}請在 ${left_} 內付款（${taipeiShort(o.hold_until)} 前）`,`⏱ ${sum}Pay within ${left_} (by ${taipeiShort(o.hold_until)}, Taiwan time)`);t.classList.toggle('urgent',s<600)}
setInterval(renderTimer,1000);setInterval(renderSummary,30000);
// 選付款截圖：手機開相簿會讓頁面進背景。proofPickAt 在點選檔時寫入；回來後短暫保持安靜重查，避免整頁被遮住看起來像刷新。
let proofPickAt=0,proofPickTimer=0,proofQuietUntil=0;
const VIEW_KEY='wj_checkout_view_v1',DRAFT_KEY='wj_report_draft_v1';
const quietProofResume=()=>!!proofPickAt||Date.now()<proofQuietUntil;
function resumeOrder(){
 if(document.visibilityState!=='visible'||!current||preview)return;
 if(quietProofResume()){
  if(blocked)return;
  if(siteTimed(current)&&['pay','report_only','unknown'].includes(payInfoMode(current)))refreshOrder();
  else if(['p8591','overseas'].includes(payInfoMode(current)))refreshOrder();
  else renderTimer();
  return;
 }
 if(blocked||siteTimed(current)&&['pay','report_only','unknown'].includes(payInfoMode(current)))refreshOrder(true);
 // 8591 與海外單沒有收款帳號要遮：安靜地更新，查不到就維持原畫面。
 else if(['p8591','overseas'].includes(payInfoMode(current)))refreshOrder();
 else renderTimer();
}
document.addEventListener('visibilitychange',()=>{
 if(document.visibilityState==='visible')resumeOrder();
 else {revision++;pendingCheck=null}
});
window.addEventListener('focus',resumeOrder);
window.addEventListener('online',()=>{if(blocked)resumeOrder()});
window.addEventListener('pageshow',e=>{if(e.persisted)resumeOrder()});
const methodName=(v,r)=>tr(...orderMethodName(v,r));
async function copyText(text,button){let ok=false;try{await navigator.clipboard.writeText(text);ok=true}catch{const t=document.createElement('textarea');t.value=text;t.setAttribute('readonly','');t.style.position='fixed';t.style.opacity='0';document.body.append(t);t.select();try{ok=document.execCommand('copy')}catch{}t.remove()}const label=button.textContent;button.textContent=ok?tr('已複製 ✓','Copied ✓'):tr('請長按複製','Long-press to copy');setTimeout(()=>button.textContent=label,2000)}
function copyRow(label,value,copyValue=value){const row=n('p',null,'copy-row');row.append(n('span',label+'：'+value));if(copyValue){const b=n('button',tr('複製','Copy'),'secondary copy');b.type='button';b.setAttribute('aria-label',tr('複製','Copy')+' '+label);b.onclick=()=>copyText(String(copyValue),b);row.append(b)}return row}
// 帳號每 4 碼分開顯示，方便在 ATM 對照輸入；中間沒有真的空格，長按或按複製拿到的都是完整數字。
function accountRow(value){const text=String(value||''),row=copyRow(tr('帳號','Account'),text);if(/^\d{8,}$/.test(text)){const label=n('span',tr('帳號：','Account: ')),digits=n('span',null,'digits');digits.append(...text.match(/.{1,4}/g).map(x=>n('span',x)));label.append(digits);row.children[0].replaceWith(label)}return row}
function renderPayInfo(o){
 const box=$('payInfo');box.replaceChildren();box.classList.remove('pay-steps');
 const mode=payInfoMode(o),again=()=>{const p=n('p',null,'back-hint');if(code||preview)p.textContent=tr('關掉這一頁後：回到結帳頁，在「已有訂單？」貼上查詢碼，就能再打開這張訂單。','Closed this page? Go to checkout and paste your lookup code under "Already ordered?" to open this order again.');
  else{const a=n('a',tr('我的訂單','My orders'));a.href='account.html';p.append(n('span',tr('關掉這一頁後：到會員頁的','Closed this page? Open ')),a,n('span',tr('點這張訂單，就能回來付款或回報。',' on your account page and tap this order to pay or report.')))}return p};
 if(mode==='unknown'){box.append(n('p',tr('無法確認訂單期限，請先不要付款。請重新查詢訂單，若已付款請勿重付，請聯絡官方 LINE 核對。','Unable to verify deadlines. Please do not pay. Refresh the order status. If you already paid, do not pay again. Contact official LINE for help.'),'pay-closed'));return}
 if(mode==='reported'){box.append(n('p',tr(...REPORTED_WAIT_TEXT),'pay-closed pay-reported'));return}
 if(mode==='report_only'){box.append(n('p',tr(`付款期限已過，請勿再付款。若已在期限內付清，請於 ${taipeiShort(o.report_until)} 前在下方回報付款；逾時未回報的訂單會自動取消。`,`The payment deadline has passed. Please do not pay now. If you already paid in time, report it below by ${taipeiShort(o.report_until)} (Taiwan time); unreported orders are then cancelled automatically.`),'pay-closed'));return}
 if(mode==='stop'&&o.auto_cancelled&&CLOCK_METHODS.includes(o.payment_method)){box.append(n('p',tr('這張訂單已自動取消，請不要再付款。已經付款的，請聯絡官方 LINE 核對；還沒付款、還想買的，請回商品目錄重新下單。','This order was cancelled automatically, so please do not pay for it. If you already paid, contact official LINE. If you have not paid and still want the items, place a new order from the collection.')));return}
 if(mode==='stop'){box.append(n('p',tr('目前請勿再付款；如有疑問請聯絡官方 LINE。','Please do not pay again. Contact official LINE if you have questions.')));return}
 const p=o.payment||{},due=o.total-(o.received||0);
 // 8591: no account details and no report here; the buyer pays on the private 8591 listing.
 if(o.payment_method==='p8591'){const amounts=n('div',null,'p8591-amounts');amounts.append(...amountLines(o.p8591));box.append(n('p',tr(...(o.p8591?.store_until?p8591Status(o)||P8591_PLACED:P8591_PLACED)),'p8591-placed'),amounts);return}
 // 海外單：沒有帳號資訊、不用回報；Wu Jacky 透過 LINE 報價（新台幣金額僅供參考）。
 if(isOverseas(o.payment_method)){const t=o.overseas?.contacted_at&&o.hold_until?taipeiShort(o.hold_until):'';
  box.append(n('p',t?tr(`Wu Jacky 已透過 LINE 聯繫你，請依報價付款。保留至 ${t}，逾時未付款會自動取消。`,`Wu Jacky has contacted you on LINE. Please pay the quoted amount by ${t}; unpaid orders are cancelled automatically.`):tr(...overseasPlaced(o.payment_method)),'p8591-placed'),n('p',tr(...OVERSEAS_REFERENCE),'instructions'));return}
 const amountRow=()=>copyRow(tr('應付金額','Amount to pay'),money(due),String(due));
 // 每種台灣付款方式都用 ①②③ 步驟呈現（Jacky 12/07：客人反映找不到銀行）。
 const step=(num,title,...kids)=>{const d=n('div',null,'lp-step'),h=n('p',null,'lp-step-title');h.append(n('span',num,'lp-num'),n('strong',tr(...title)));d.append(h,...kids);return d};
 const list=items=>{const ul=n('ul',null,'lp-shots');for(const s of items)ul.append(n('li',tr(...s)));return ul};
 box.classList.add('pay-steps');
 if(o.payment_method==='linepay'){
  // ① 加好友 ② 轉帳 ③ 上傳 2 張截圖，最後提醒代收帳號不做客服。
  const T=LINEPAY_TEXT;box.append(step('1',T.add,copyRow('LINE ID',p.linepay_id||''),n('p',tr(...linepayNotice(p)),'lp-sub')),step('2',T.pay,amountRow()),step('3',T.proof,list(T.shots)),n('p',tr(...T.fraud),'lp-fraud'),n('p',tr(...T.warn),'lp-warn'),n('p',tr(...PAY_FAILED),'lp-sub'),again());return}
 if(['bank','cardless','cardless2'].includes(o.payment_method)){
  const T=BANK_TEXT[o.payment_method==='bank'?'bank':'cardless'],bank=String(p.bank_name||'').trim(),code=String(p.bank_code||'').trim(),holder=String(p.account_name||'').trim();
  const first=step('1',T.where(bank),copyRow(tr('銀行','Bank'),(locale==='zh'?bank:bankEnglish(bank))+(code?tr(`（代碼 ${code}）`,` (code ${code})`):''),code),accountRow(p.bank_account));if(holder)first.append(n('p',tr('戶名','Account holder')+'：'+holder,'lp-sub'));
  if(o.payment_method==='bank'){box.append(first,step('2',T.amount,amountRow()),step('3',T.report,list(T.proof)),n('p',tr(...PAY_FAILED),'lp-sub'),again());return}
  // 無卡存款：說清楚去哪台 ATM、選哪個功能；存不進去時怎麼辦收在一個可以點開的區塊。
  const G=cardlessGuide(bank),warn=cardlessAmountWarning(due,bank,true),help=n('details',null,'pay-help');first.children[0].after(n('p',tr(...G.how),'lp-sub'),n('p',tr(...G.only),'lp-only'));
  help.append(n('summary',tr(...CARDLESS_HELP)),list(G.help));box.append(first,step('2',T.amount,amountRow(),...(warn?[n('p',tr(...warn),'pay-closed')]:[])),help,step('3',T.report,list(T.proof)),again());return}
 box.append(amountRow());
}
function renderContact(o){const dl=$('contactList');dl.replaceChildren();const c=o.contact||{};for(const [k,zh,en] of [['line_name','LINE 名稱','LINE name'],['line_id','LINE ID','LINE ID'],['email','Email','Email'],['fb_name','FB 名稱','Facebook name']]){if((k==='fb_name'||k==='line_id')&&!c[k])continue;dl.append(n('dt',tr(zh,en)),n('dd',c[k]||''))}}
// 每種付款方式要提供的東西不同：只有轉帳／匯款要帳號末五碼；截圖說明依付款方式。
function renderReportFields(o){
 const need=REPORT_NEEDS[o.payment_method]||REPORT_NEEDS.bank;$('lastFiveLabel').textContent=tr('付款帳號末五碼（必填）','Last 5 digits of your account (required)');
 $('lastFiveField').hidden=!need.lastFive;$('paymentForm').last_five.required=need.lastFive;if(!need.lastFive)$('paymentForm').last_five.value='';
 const when=$('paidHint');if(when){[when.dataset.zh,when.dataset.en]=need.time;when.textContent=tr(...need.time)}
 const hint=$('proofHint');if(hint){const zh=need.proof[0]+'JPG、PNG、WebP 都可以；若 iPhone 的 HEIC 照片讀不到，請改傳截圖或先轉成 JPG。上傳前會自動縮小。',en=need.proof[1]+' JPG, PNG or WebP are accepted; if an iPhone HEIC photo cannot be read, upload a screenshot or convert it to JPG. Images are resized before upload.';hint.dataset.zh=zh;hint.dataset.en=en;hint.textContent=tr(zh,en)}
}
// Big ✅ right after the buyer places an order or sends a payment report in this visit.
let justDone='';
// V3 P0-1 補修（Dot V3 複驗）：完成卡和頁首通知都依「目前畫面上的訂單狀態」決定文字，
// 只有還能付款（mode==='pay'）時才出現付款指示；別頁回報後按更新、跨過付款期限或已核款時，不再催付款。
function renderDone(){const box=$('orderDone');if(!box)return;const o=current&&shown(current),mode=payInfoMode(o),msg=doneMessage(justDone,o,mode);
 box.hidden=!msg;if(!msg)return;$('orderDoneTitle').textContent=tr(msg[0],msg[2]);$('orderDoneText').textContent=tr(msg[1],msg[3]);$('orderDoneCode').textContent=current?.code?tr('訂單編號：','Order: ')+current.code:'';const links=box.querySelector('.done-links');const mustReport=justDone==='placed'&&(mode==='pay'||mode==='report_only');if(links)links.hidden=mustReport;$('orderDoneMine').hidden=!profile}
// 下單時頁首那句「依下方資訊付款並回報」：狀態離開可付款後改成中性文字。
function settlePlacedPrompt(o){if(placedPrompt&&payInfoMode(o)!=='pay'&&!['p8591','overseas'].includes(payInfoMode(o))){placedPrompt=false;tell('訂單狀態已更新，請看下方最新狀態。','Order status updated. See the latest status below.')}}
// 從「我的訂單」或查詢碼打開既有訂單：直接停在訂單與付款資訊，不用先滑過購物車和聯絡資料才看到回報入口。
function showOrder(){if(!$('result').hidden)$('result').scrollIntoView({block:'start'})}
function canReportPayment(o){return !!o&&['pay','report_only'].includes(payInfoMode(o))&&o.payment_method!=='p8591'&&!isOverseas(o.payment_method)&&!o.expired&&!o.auto_cancelled&&!o.payment_reported&&!(o.received>=o.total)&&['pending_review','awaiting_payment'].includes(o.status)}
function jumpToReport(){const form=$('paymentForm');if(!form||form.hidden)return;form.scrollIntoView({behavior:'smooth',block:'start'});const amount=form.amount||form.elements?.amount;amount?.focus?.({preventScroll:true})}
function renderReportJump(o){const jump=$('reportJump');if(!jump)return;const on=canReportPayment(o);jump.hidden=!on;jump.onclick=on?jumpToReport:null}
function renderSteps(o){const ol=$('orderSteps');if(!ol)return;const r=orderSteps(o);ol.replaceChildren();$('orderStopped').hidden=true;if(!r||payInfoMode(o)==='unknown')return;ol.classList.toggle('stopped',r.stopped);
 ol.setAttribute('role','list');ol.setAttribute('aria-label',tr('訂單進度','Order progress'));
 // 圖示（✓／●／空圈／✕）和讀屏文字都標出狀態，不只靠顏色。
 // 「待回報付款」看起來像按鈕：可回報時點它會捲到下方表單，避免客人以為不能回報。
 const jump=canReportPayment(o);
 for(const st of r.steps){const li=n('li',null,'step-'+st.state),dot=n('span',{done:'✓',current:'●',stop:'✕'}[st.state]??'','dot');dot.setAttribute('aria-hidden','true');if(st.state==='current')li.setAttribute('aria-current','step');
  const parts=[dot,n('span',tr(...{done:['已完成：','Completed: '],current:['目前步驟：','Current step: '],todo:['尚未開始：','Not started: '],stop:['已停止：','Stopped: ']}[st.state]),'step-state'),n('span',tr(st.zh,st.en),'label')];
  // li 維持清單項目，裡面放真的按鈕；名稱就是畫面上的字，再補一句按了會去哪裡。
  if(jump&&st.state==='current'){const go=n('button',null,'step-go');go.type='button';go.onclick=jumpToReport;go.append(...parts,n('span',tr('，前往回報付款',', go to payment report'),'step-state'));li.classList.add('step-jump');li.append(go)}
  else li.append(...parts);
  ol.append(li)}
 $('orderStopped').hidden=!r.stopped;$('orderStopped').textContent=r.stopped?statusText(o):''}
function renderOrder(o){
 // 登入的人已經不是這張會員訂單的主人：切換語言、跨過期限、晚到的回應都會重畫，資料要維持收起。查詢碼開的訂單不受影響。
 const locked=!!away&&!code;
 if(o!==current){revision++;missedChecks=0;if(blocked)setCheck(null);syncClock(o);phaseRefresh=Date.now()}current=o;shownPhase=phaseNow(o);shownId=o.id;o=orderForPhase(o,shownPhase);if(locked&&!blocked)setCheck('signin');reveal();$('orderForm').hidden=true;$('contactSummary').hidden=false;$('signInNotice').hidden=true;$('lookupCard').hidden=true;
 renderContact(o);renderSummary();renderSteps(o);renderDone();renderPayInfo(o);settlePlacedPrompt(o);renderReportFields(o);renderCart();
 $('codeBox').hidden=!code;$('privateCode').value=code;$('privateCode').style.height='auto';$('privateCode').style.height=$('privateCode').scrollHeight+'px';
 $('paymentForm').hidden=!canReportPayment(o);renderReportJump(o);
 // Default the payment time to when the payment step is shown, not when the page was opened (an order can take minutes to fill in).
 if(!$('paymentForm').hidden&&!paidTimeEdited)fillTime();
 dropStaleDrafts();
 if(orderDraftDone(o))clearOrderDraft(o.id);else{rememberView(o);restoreDraft(o)}
 // 已付款、已回報或已結束的訂單，伺服器不接受客人取消：不顯示按了也沒用的按鈕。
 $('cancelOrder').hidden=!config?.allow_buyer_cancel_unpaid||o.received>0||!!o.payment_reported||!['pending_review','awaiting_payment'].includes(o.status);sync();
}
// Screenshots: decoded and re-encoded as JPEG with the long edge at most 1280px, so uploads stay
// small; anything the browser cannot decode (unreadable HEIC, PDF, renamed files) is refused before sending.
// 付款截圖最長邊 1280px（12/02 Jacky 決定；轉帳文字仍看得清楚，檔案約小一半）
const MAX_PROOFS=3,MAX_EDGE=1280,MAX_BYTES=5*1024*1024,MAX_ORIGINAL=40*1024*1024;
const proofFail=code=>Object.assign(Error(code),{code});
// LINE 內建瀏覽器常把 type 留空，檔名也可能沒有副檔名。讀不到時改看檔頭，才知道是不是 HEIC。
async function proofErrorCode(file){
 if(/heic|heif/i.test((file?.type||'')+(file?.name||'')))return 'proof_heic';
 try{const b=new Uint8Array(await file.slice(0,16).arrayBuffer());
  if(b.length>=12&&String.fromCharCode(...b.slice(4,8))==='ftyp'&&/^(heic|heix|hevc|heim|heis|mif1|msf1)$/.test(String.fromCharCode(...b.slice(8,12))))return 'proof_heic';
 }catch{}
 return 'proof_invalid'}
async function decodeProof(file){
 // 先依長邊縮小再解碼，避免 iPhone 原圖／HEIC 一次佔滿記憶體導致分頁被系統重載。
 if(typeof createImageBitmap==='function'){try{
  let bitmap=null;try{bitmap=await createImageBitmap(file,{resizeWidth:MAX_EDGE,resizeQuality:'high'})}catch{bitmap=await createImageBitmap(file)}
  const edge=Math.max(bitmap.width||0,bitmap.height||0);
  if(edge>MAX_EDGE){const scale=MAX_EDGE/edge;try{const small=await createImageBitmap(bitmap,{resizeWidth:Math.max(1,Math.round((bitmap.width||1)*scale)),resizeHeight:Math.max(1,Math.round((bitmap.height||1)*scale)),resizeQuality:'high'});bitmap.close?.();bitmap=small}catch{}}
  return {bitmap};
 }catch{}}
 const url=URL.createObjectURL(file);
 try{const bitmap=await new Promise((resolve,reject)=>{const img=new Image();img.onload=()=>resolve(img);img.onerror=async()=>reject(proofFail(await proofErrorCode(file)));img.src=url});return {bitmap,url}}
 catch(err){URL.revokeObjectURL(url);throw err}
}
async function shrink(file){
 if(!file||file.size===0)throw proofFail('proof_empty');
 // 原圖可以比上傳上限大：先縮小再看。超過 40MB 才直接拒絕，避免手機一次讀太大的檔。
 if(Number(file.size)>MAX_ORIGINAL)throw proofFail('proof_too_large');
 let decoded;try{decoded=await decodeProof(file)}catch{throw proofFail(await proofErrorCode(file))}
 const bitmap=decoded.bitmap,width=bitmap.width||bitmap.naturalWidth,height=bitmap.height||bitmap.naturalHeight;
 try{
  if(!width||!height)throw proofFail(await proofErrorCode(file));
  const scale=Math.min(1,MAX_EDGE/Math.max(width,height)),c=document.createElement('canvas');c.width=Math.round(width*scale);c.height=Math.round(height*scale);
  c.getContext('2d').drawImage(bitmap,0,0,c.width,c.height);bitmap.close?.();
  const blob=await new Promise(r=>c.toBlob(r,'image/jpeg',0.85));if(!blob)throw proofFail('proof_invalid');if(blob.size>MAX_BYTES)throw proofFail('proof_too_large');return blob;
 }finally{if(decoded.url)URL.revokeObjectURL(decoded.url)}
}
function proofStatus(pair,kind='error'){const box=$('proofStatus');if(!box)return;if(!pair){box.hidden=true;box.textContent='';delete box.dataset.zh;return}
 box.hidden=false;box.className='report-status '+kind;box.dataset.zh=pair[0];box.dataset.en=pair[1];box.textContent=tr(...pair);box.scrollIntoView({block:'nearest',behavior:'smooth'})}
function renderProofs(){const list=$('proofList');list.replaceChildren();proofs.forEach((p,i)=>{const li=n('li');const img=document.createElement('img');img.src=p.url;img.alt=tr(`付款截圖 ${i+1}`,`Payment screenshot ${i+1}`);const b=n('button',tr('移除','Remove'),'secondary');b.type='button';b.onclick=()=>{URL.revokeObjectURL(p.url);proofs.splice(i,1);renderProofs();saveDraft()};li.append(img,b);list.append(li)});$('proofInput').disabled=proofs.length>=MAX_PROOFS}
function markProofPick(){proofPickAt=Date.now();proofQuietUntil=Date.now()+8000;saveDraft({picking:true})}
$('proofInput').addEventListener('pointerdown',markProofPick);
$('proofInput').addEventListener('click',markProofPick);
$('proofInput').onchange=async e=>{const picking=quietProofResume();proofPickAt=0;if(picking)proofQuietUntil=Date.now()+4000;clearTimeout(proofPickTimer);const files=[...e.target.files];e.target.value='';if(!files.length){proofStatus(CHECKOUT_ERRORS.proof_picker);saveDraft({picking:false});return}proofStatus(['正在處理截圖…','Processing screenshot…'],'busy');
 for(const f of files){if(proofs.length>=MAX_PROOFS){proofStatus(['最多 3 張截圖。請先移除一張再選。上傳失敗時，也可以直接把截圖傳到官方 LINE @WuJacky。','Up to 3 screenshots. Remove one before adding another. If upload fails, you can also send the screenshot directly to official LINE @WuJacky.']);break}
  try{const blob=await shrink(f);proofs.push({blob,url:URL.createObjectURL(blob)});proofStatus(null)}catch(err){proofStatus(CHECKOUT_ERRORS[err?.code]||CHECKOUT_ERRORS.proof_invalid)}}
 renderProofs();saveDraft({picking:false})};
// Android LINE / WebView：選檔視窗常常打不開，或回來時沒有 change。回到頁面仍沒選到檔，就顯示原因。
const watchProofPick=()=>{if(!proofPickAt)return;clearTimeout(proofPickTimer);proofPickTimer=setTimeout(()=>{if(!proofPickAt)return;proofPickAt=0;if(!proofs.length)proofStatus(CHECKOUT_ERRORS.proof_picker)},900)};
window.addEventListener('focus',watchProofPick);document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')watchProofPick()});
if(/Line\//i.test(navigator.userAgent||'')){const hint=$('lineBrowserHint');if(hint)hint.hidden=false}
if($('proofLine'))applyContactLink($('proofLine'),tr('用 LINE 傳截圖','Send screenshots on LINE'));
function readJSON(key){try{return JSON.parse(sessionStorage.getItem(key)||'null')}catch{return null}}
function writeJSON(key,value){try{value?sessionStorage.setItem(key,JSON.stringify(value)):sessionStorage.removeItem(key)}catch{}}
const DRAFT_TTL=2*60*60*1000,MAX_DRAFT_CHARS=1500000;
const draftAlive=rec=>!!rec&&Number.isFinite(rec.at)&&Date.now()-rec.at<=DRAFT_TTL;
function dropStaleDrafts(){const draft=readJSON(DRAFT_KEY),view=readJSON(VIEW_KEY);if(draft&&!draftAlive(draft))writeJSON(DRAFT_KEY,null);if(view&&!draftAlive(view))writeJSON(VIEW_KEY,null)}
function orderDraftDone(o){return !!o&&(!!o.payment_reported||o.received>0||!!o.expired||!!o.auto_cancelled||o.status==='cancelled'||!['pending_review','awaiting_payment'].includes(o.status))}
function clearOrderDraft(id){if(preview)return;const draft=readJSON(DRAFT_KEY),view=readJSON(VIEW_KEY);
 if(!id||!draft||draft.id===id)writeJSON(DRAFT_KEY,null);
 if(!id||!view||view.id===id)writeJSON(VIEW_KEY,null);
 if(id&&code)try{service?.forgetCode?.(id)}catch{}}
function rememberView(o){if(!o?.id||preview||orderDraftDone(o))return;writeJSON(VIEW_KEY,{id:o.id,at:Date.now(),...(code?{code}:{})})}
async function blobToDataURL(blob){const buf=new Uint8Array(await blob.arrayBuffer());let bin='';for(let i=0;i<buf.length;i+=8192)bin+=String.fromCharCode(...buf.subarray(i,i+8192));return 'data:'+(blob.type||'image/jpeg')+';base64,'+btoa(bin)}
function dataURLToBlob(url){const cut=String(url||'').split(','),bin=atob(cut[1]||''),bytes=new Uint8Array(bin.length);for(let i=0;i<bin.length;i++)bytes[i]=bin.charCodeAt(i);return new Blob([bytes],{type:(cut[0].match(/data:([^;]+)/)||[])[1]||'image/jpeg'})}
let draftSaving=0;
async function saveDraft(extra={}){if(preview||!current?.id||orderDraftDone(current))return;const f=$('paymentForm');if(!f)return;const ticket=++draftSaving;
 const draft={id:current.id,at:Date.now(),amount:f.amount?.value||'',last_five:f.last_five?.value||'',paid_date:f.paid_date?.value||'',paid_hour:f.paid_hour?.value||'',paid_minute:f.paid_minute?.value||'',paidTimeEdited,picking:!!extra.picking,proofs:[]};
 try{for(const p of proofs){if(ticket!==draftSaving)return;draft.proofs.push(await blobToDataURL(p.blob))}
  if(draft.proofs.reduce((n,s)=>n+s.length,0)>MAX_DRAFT_CHARS)draft.proofs=[]}catch{draft.proofs=[]}
 if(ticket!==draftSaving)return;writeJSON(DRAFT_KEY,draft)}
function restoreDraft(o){if(preview||!o?.id||draftRestored===o.id)return;dropStaleDrafts();const draft=readJSON(DRAFT_KEY);if(!draft||draft.id!==o.id||!draftAlive(draft))return;const f=$('paymentForm');if(!f||f.hidden)return;
 if(draft.amount)f.amount.value=draft.amount;if(draft.last_five)f.last_five.value=draft.last_five;
 if(draft.paidTimeEdited){paidTimeEdited=true;if(draft.paid_date)f.paid_date.value=draft.paid_date;if(draft.paid_hour)f.paid_hour.value=draft.paid_hour;if(draft.paid_minute)f.paid_minute.value=draft.paid_minute}
 if(!proofs.length&&Array.isArray(draft.proofs)&&draft.proofs.length){for(const url of draft.proofs.slice(0,MAX_PROOFS)){try{const blob=dataURLToBlob(url);proofs.push({blob,url:URL.createObjectURL(blob)})}catch{}}renderProofs()}
 if(draft.picking&&!proofs.length)proofStatus(['頁面剛才重新載入，已填的資料還在。請再選一次付款截圖。上傳失敗時，也可以直接把截圖傳到官方 LINE @WuJacky。','This page reloaded. Your entered details are still here. Please choose the payment screenshot again. If upload fails, you can also send the screenshot directly to official LINE @WuJacky.']);
 draftRestored=o.id}
let draftRestored='';
async function restoreGuestOrder(){if(preview||profile||current)return;dropStaleDrafts();const view=readJSON(VIEW_KEY),draft=readJSON(DRAFT_KEY);const token=service?.returnCode||view?.code;if(!token||(!draftAlive(view)&&!draftAlive(draft)))return;
 try{const result=await service.lookup(token);if(result?.id&&(!(view?.id||draft?.id)||result.id===(view?.id||draft?.id))){code=token;renderOrder(result)}}catch{}}
// Payment time: date + 24-hour selects, defaulting to now in Taiwan.
function fillTime(){const f=$('paymentForm'),p=parts(new Date().toISOString());f.paid_date.value=`${p.year}-${p.month}-${p.day}`;f.paid_hour.value=p.hour;f.paid_minute.value=p.minute}
for(let h=0;h<24;h++)$('paymentForm').paid_hour.append(new Option(String(h).padStart(2,'0')));
for(let m=0;m<60;m++)$('paymentForm').paid_minute.append(new Option(String(m).padStart(2,'0')));
fillTime();$('paidNow').onclick=()=>{fillTime();saveDraft()};for(const k of ['paid_date','paid_hour','paid_minute'])$('paymentForm')[k].addEventListener('change',()=>{paidTimeEdited=true;saveDraft()});
if($('reportJump'))$('reportJump').onclick=jumpToReport;
async function run(fn){if(busy)return;revision++;busy=true;sync();try{await fn()}catch(e){tellError(e)}finally{busy=false;checkMember();sync();if(queuedCheck){queuedCheck=false;resumeOrder()}}}
$('language').value=locale;$('language').onchange=()=>{locale=$('language').value;setLocale(locale);translate();sync()};
const helpLink=n('a',null,'button secondary check-help');helpLink.dataset.zh='聯絡官方 LINE';helpLink.dataset.en='Contact official LINE';applyContactLink(helpLink,tr('聯絡官方 LINE','Contact official LINE'));gate.append(helpLink);
applyContactLink($('lineLink'));applyContactLink($('otherLine'));
$('orderForm').accepted_terms.onchange=sync;
$('copyCode').onclick=()=>copyText(code,$('copyCode'));
watchFieldErrors($('orderForm'));
$('orderForm').onsubmit=e=>{e.preventDefault();if(busy)return;
 if(!service.pending){const f=$('orderForm');const errors=checkFields('order',{...Object.fromEntries(new FormData(f)),accepted_terms:f.accepted_terms.checked},{method,captcha:preview||!!captchaToken,p8591Pattern:P8591_MEMBER_PATTERN});if(showFieldErrors(f,errors,tr)){tell('','');return}}
 syncCart();let payload;try{payload=service.pending?.payload??checkoutPayload({...Object.fromEntries(new FormData($('orderForm'))),payment_method:method,accepted_terms:$('orderForm').accepted_terms.checked},okCart(),products,config,crypto.randomUUID());if(!service.pending&&config.discounts){const sum=payload.items.reduce((s,i)=>s+i.expected_price*i.qty,0);payload.discount=discountSeen(bestNow(sum,payload.payment_method),sum)}}catch(err){tellError(err);return}
 if(service.pending){submitOrder(payload);return}
 confirming=payload;
 // An 8591 number outside the usual 6-7 digits needs the buyer's explicit confirmation first.
 const warning=payload.payment_method==='p8591'&&p8591DigitsWarning(payload.p8591_member);
 if(warning){const d=$('digitsConfirm');$('digitsText').textContent=tr(...warning);d.showModal();$('digitsOk').onclick=()=>{d.close();if(stillConfirmed(payload))confirmEmail(payload)};$('digitsBack').onclick=()=>{d.close();$('orderForm').p8591_member.focus()};return}
 confirmEmail(payload)};
// 送出前的最後確認（Jacky 12/06）：聯絡資訊（Email 放大）、備註、付款方式、總金額、訂單明細。
// B-UNIT-GUARANTEE（12/17）：明細一律展開，標出款數與件數，每列寫 SKU、單價 × 數量、小計和商品說明裡的帳號承諾。
function confirmSummary(payload){
 const body=$('confirmBody');body.replaceChildren();
 const row=(label,value,cls)=>{if(value==null||value==='')return;const d=n('div',null,'confirm-row'+(cls?' '+cls:''));d.append(n('span',label,'confirm-label'),n('span',value,'confirm-value'));body.append(d)};
 const lines=cart.map(i=>({p:products.find(p=>p.id===i.id),qty:i.qty})).filter(x=>itemState(x.p,x.qty)==='ok');
 const units=lines.reduce((s,x)=>s+x.qty,0),full=rawSubtotal(),subtotal=payload.discount?.payable??full;
 const p8591=payload.payment_method==='p8591'&&p8591Amounts(subtotal,config?.p8591?.fee_percent??6,config?.p8591?.min_fee??6);
 body.append(n('p',tr('聯絡資訊','Contact'),'confirm-heading'));
 row(tr('LINE 名稱','LINE name'),payload.line_name);row('LINE ID',payload.line_id);row(tr('FB 名稱','Facebook'),payload.fb_name);
 row('Email',payload.email,'email-row');
 row(tr('備註','Notes'),payload.note);
 row('💳 '+tr('付款方式','Payment'),methodName(payload.payment_method,payload.p8591_region)+(p8591?` · No.${payload.p8591_member}`:''));
 // B-PAY-ROUTE（12/17）：送出前再說一次這條付款路線在哪裡付、期限、要不要回報（文字與購買須知相同）。
 {const r=PAY_ROUTES[payRoute(payload.payment_method)];if(r)row('🧭 '+tr('付款流程','How to pay'),routeLines(payRoute(payload.payment_method),config).map(l=>tr(...l)).join('\n'),'route-row')}
 if(subtotal<full){const d=config?.discounts?.personal?.find(d=>d.id===payload.discount.id)||{kind:'percent',value:config?.discounts?.site?.percent};row(tr('原價','Original price'),money(full));row(tr(...discountName({source:payload.discount.source,...d})),'−'+money(full-subtotal))}
 row('💰 '+tr('總金額','Total'),p8591?`${money(p8591.payable)}（${tr('含 8591 手續費','incl. 8591 fee')} ${money(p8591.fee)}）`:isOverseas(payload.payment_method)?`${money(subtotal)}（${tr('新台幣參考價，實際以報價為準','NT$ reference; the quote is final')}）`:money(subtotal),'total-row');
 const det=n('details',null,'confirm-items');det.open=true;
 det.append(n('summary',tr(`訂單明細（${lines.length} 款・共 ${units} 件）`,`Order details (${lines.length} product${lines.length===1?'':'s'} · ${units} item${units===1?'':'s'})`)));
 const ul=n('ul');for(const {p,qty} of lines){const li=n('li'),info=n('span',null,'confirm-line');info.append(n('span',locale==='zh'?p.name:(p.name_en||p.name)),n('small',(p.sku?p.sku+' · ':'')+money(p.price)+' × '+qty,'confirm-sub'));const note=accountNote(p);if(note)info.append(n('small',tr(...note),'account-note'));li.append(info,n('span',money(p.price*qty),'confirm-price'));ul.append(li)}
 det.append(ul);body.append(det);
}
function confirmEmail(payload){confirmSummary(payload);const d=$('emailConfirm');d.showModal();$('emailOk').onclick=()=>{d.close();if(!stillConfirmed(payload))return;confirming=null;submitOrder(payload)};$('emailBack').onclick=()=>{d.close();$('orderForm').email.focus()}}
// 這張訂單來自立即購買還是購物車。重試時可能已換到另一種結帳頁，要照原本的來源清，不能清錯。
const SOURCE_KEY='wj_checkout_source_v1';
function rememberSource(){try{sessionStorage.setItem(SOURCE_KEY,buyNow?'buy':'cart')}catch{}}
function orderFromBuyNow(){let v=null;try{v=sessionStorage.getItem(SOURCE_KEY);sessionStorage.removeItem(SOURCE_KEY)}catch{}return v?v==='buy':buyNow}
function clearOrdered(payload){if(preview)return;if(!firstClear(()=>localStorage,personTag(payload.request_id)))payload={...payload,items:[]};// 已經扣過：購物車不再動，立即購買照常清掉
 if(orderFromBuyNow()){clearBuyNow(sessionStorage);buyItem=null}else cartStore.update(list=>removeOrdered(list,payload.items));loadCart()}
// 會員下單成功後，網址換成這張訂單，重新整理或 App 重新載入都會回到訂單。用 replaceState，不多一筆返回紀錄；buy=now 一併拿掉。
// 訪客沒有登入可以證明身分，查詢碼就是訂單鑰匙，不能放進網址，所以訪客不換。
function keepOrderURL(id){if(preview||!profile||!id)return;try{const url=new URL(location.href);url.searchParams.delete('buy');url.searchParams.set('order',id);history.replaceState(history.state,'',url)}catch{}}
// 這張訂單算會員的還是訪客的：看送出時的身分，不看現在畫面上有沒有會員資料。
const memberOrder=()=>service.pending&&service.pending.owner!==undefined?service.pending.owner!==null:!!profile;
// 會員訂單先確認「用會員身分查得到」才清掉查詢碼；查不到就把查詢碼給客人保存，連不上就先留著。
async function settleCode(id){const kept=service.lastCode||'';if(!kept.startsWith(id+'.'))return;
 try{const o=await service.lookupMember(id);if(o?.id===id)service.forgetCode(id)}
 catch(e){if(e?.code==='not_found'&&current?.id===id&&!code&&!withheld()){code=kept;renderOrder(current);tell('這張訂單不在「我的訂單」裡，請保存下方的查詢碼。','This order is not under My orders. Please save the lookup code below.')}}}
// 另一個分頁正在送、或結果還沒確認：這一頁不送，請客人回到原本那一頁。
const ELSEWHERE={busy:['另一個分頁正在送出這份訂單，或結果還沒確認，所以這一頁沒有送出。請回到那個分頁確認，不要重新下單或付款。','Another tab is sending this order or still confirming its result, so nothing was sent from this page. Go back to that tab to check; do not order or pay again.'],
 left:['剛才有一筆下單還沒確認結果，那個分頁已經關閉或離開，所以這次先不送出。會員請到「我的訂單」確認，訪客請用查詢碼或聯絡官方 LINE。確定要另外下一張，請再按一次「確認下單」。','An earlier order was not confirmed before its tab was closed, so nothing was sent this time. Members can check My orders; guests can use the lookup code or contact official LINE. To place a separate order anyway, place the order again.'],
 done:['這次立即購買已經在另一個分頁下單，這一頁沒有再送出。要再買一次，請回商品頁重新選擇。','This Buy now was already ordered in another tab, so nothing was sent. To buy again, choose the item on its page.']};
// 送出新訂單前：核對登入的人、確認沒有別的分頁在送，再核對一次購物車。
async function readyToSend(payload){
 if(profile?.user_id&&members.check()!==profile.user_id&&members.storedUser){tell('登入的帳號已經變更，這次沒有送出。請重新整理，用目前登入的帳號下單。','A different account is signed in, so nothing was sent. Reload to order with the current account.');return false}
 if(!profile&&!members.session&&members.storedUser){noticeMode('joined');tell('你已經登入會員，這次沒有送出。請重新整理，用會員身分下單。','You are now signed in, so nothing was sent. Reload to order as a member.');return false}
 const got=await orderLock.acquire({key:buyNow?'buy:'+payload.items[0].id:'cart',who:profile?.user_id,stamp:buyNow?buyNowStamp(sessionStorage):null,force:leftAgreed});leftAgreed=got==='left';
 if(got!=='ok'){tell(...ELSEWHERE[got]);$('message').scrollIntoView({block:'center'});return false}
 loadCart();if(sameItems(payload.items,okCart()))return true;
 orderLock.release();renderCart();askAgain();return false}
let filledHere='';// 這次開頁填好並送出的那張單
function submitOrder(payload){run(async()=>{if(!preview&&!service.pending&&!await readyToSend(payload))return;const mine=memberOrder();let placed=false,unsure='',oldTerms='',refused=null;if(!service.pending){rememberSource();filledHere=payload.request_id}submitting=true;presence?.sync();renderCart();try{const result=await service.create(payload,captchaToken);placed=true;clearOrdered(payload);if(result.discount?.id&&config?.discounts)config.discounts.personal=config.discounts.personal.filter(d=>d.id!==result.discount.id);code=mine?'':service.lastCode;if(mine)settleCode(result.id);if(mine)keepOrderURL(result.id);justDone='placed';renderOrder(result);window.scrollTo({top:0,behavior:'smooth'});if(result.payment_method==='p8591'){const [zh,en]=p8591PayableSentence(result.p8591);tell(P8591_PLACED[0]+' '+zh,P8591_PLACED[1]+' '+en)}else if(isOverseas(result.payment_method))tell(...overseasPlaced(result.payment_method));else if(payInfoMode(shown(result))!=='pay')mine?tell('訂單已成立，請確認最新狀態；之後可到「我的訂單」再看。','Order placed. Check the latest status; you can open it again from My orders.'):tell('訂單已成立，請保存查詢碼並確認最新狀態。','Order placed. Save your lookup code and check the latest status.');else{mine?tell('下單成功。請依下方資訊付款並回報；之後可到「我的訂單」再看這張訂單。','Order placed. Pay and report below; you can open this order again from My orders.'):tell('下單成功。請保存查詢碼，再依下方資訊付款並回報。','Order placed. Save your lookup code, then pay and report below.');placedPrompt=true}$('result').scrollIntoView({behavior:'smooth'})}
 catch(e){if(['signin_again','session_expired'].includes(e?.code))askSignIn('again');else if(e?.code==='other_account')askSignIn('other');
  // 結果不明：用下面那段完整說明，不要被一般錯誤訊息蓋掉。
  if(service.pending&&['connection','unknown','rate_limited'].includes(e?.code)){unsure=e.code;return}if(!service.pending&&(e?.code==='price_changed'&&payload.discount||e?.code==='method_unavailable'||e?.code==='login_required'&&!profile))refused=e;
  else if(e?.code!=='terms_changed')throw e;else oldTerms=payload.terms_version}
 finally{submitting=false;loadCart();renderCart();if(!preview)service.pending?holdPending():orderLock.release(placed);if(service.pending){code=mine?'':service.lastCode;const [zh,en]=unsure==='connection'?['連線中斷，下單結果未確認。','Connection interrupted. ']:['下單結果尚待確認。',''];mine?tell(zh+'請按「重試原訂單」，不會變成兩張訂單。確認前請不要重新下單或付款。',en+'The order result is not confirmed. Press "Retry the same order"; it will not create a second order. Do not order again or pay until it is confirmed.'):tell(zh+'請保存查詢碼，再按「重試原訂單」。確認前請不要重新下單或付款。',en+'The order result is not confirmed. Save your lookup code, then retry the same order. Do not order again or pay until it is confirmed.')}if(widget!==null){window.turnstile?.reset(widget);captchaToken=''}}
 const kept=filledHere===payload.request_id;if(oldTerms)await refreshTerms(oldTerms,kept);if(refused&&!await(refused.code==='price_changed'?refreshDiscount(payload):refreshOptions(refused.code,payload,kept)))throw refused})}
// 別的分頁登出或換了帳號：收起這一頁原本會員的資料；換回來就恢復。送出、查詢用的憑證另外由 member-service 核對。
// 開頁中先收會員列，載入完會再核對一次；忙碌中先收起，操作結束再核對；商品目錄讀不到時照樣核對。
function checkMember(){const me=profile?.user_id||(booting||loadFailed?openedAs:'');if(preview)return;
 // 載入途中登入失效或換了人，載入完這一頁沒有會員資料：當成未登入的頁面打開，不能停在收起的狀態。
 if(!me){if(veiled&&!busy){veiled=false;reveal(true)}suggestReload();return}
 if(booting){if(members.storedUser!==me){veiled=true;reveal()}return}
 const id=members.check(),next=id===me?'':id||members.storedUser?'other':'out';
 if(busy){if(next&&!veiled){veiled=true;reveal()}return}
 if(next===away&&!veiled)return;veiled=false;away=next;if(!code)revision++;/* 還在路上的會員查詢作廢；查詢碼開的訂單不受影響 */
 for(const d of ['digitsConfirm','emailConfirm'])if(next&&$(d).open)$(d).close();
 const mine=!!current&&!code;reveal(!next);
 if(loadFailed&&!current)return;
 if(mine){next?setCheck('signin'):resumeOrder()}
 else if(!current){if(next)noticeMode(next==='other'?'changed':'again');else $('signInNotice').hidden=true}
 loadCart();renderCart();sync()}
// 開頁時是會員、載入完卻沒有會員資料：這個瀏覽器有人登入，就請客人重新整理；又登出就換回一般說明。
let reloadHint=false;
function suggestReload(){if(!openedAs||!config?.enabled||current||service?.pending)return;
 if(members.storedUser){if(members.storedUser===openedAs||!new URLSearchParams(location.search).get('order')){reloadHint=true;noticeMode('joined')}}
 else if(reloadHint){reloadHint=false;noticeMode(config.allow_guest_checkout?'guest':'login')}}
function askSignIn(mode){if(mode==='again')$('memberBar').hidden=true;noticeMode(mode);$('signInNotice').scrollIntoView({block:'center'})}
$('lookupForm').onsubmit=e=>{e.preventDefault();run(async()=>{const c=$('lookupCode').value.trim();const result=await service.lookup(c);code=c;renderOrder(result);tell(null);showOrder()})};
// 訪客重新整理後：查詢碼還在這個分頁（sessionStorage，關掉分頁就清除）就給一個按鈕，按了才查詢。不放網址、不放 localStorage，畫面也不顯示查詢碼。
// 部署前就打開的舊頁面沒有這塊；新增的元素都要先確認存在再用。
function renderLastOrder(){const box=$('lastOrder');if(box)box.hidden=!(earlyGuest&&!profile&&!current&&!preview&&service?.returnCode)}
$('openLastOrder')?.addEventListener('click',()=>run(async()=>{const c=service.returnCode;try{const result=await service.lookup(c);code=c;renderOrder(result);service.pending?tell('這是上一張訂單。另一筆下單結果還沒確認，重新整理這一頁就能回去重試。','This is your previous order. Another order is still unconfirmed; reload this page to go back and retry it.'):tell(null);showOrder()}catch(e){if(['not_found','invalid_code'].includes(e?.code))service.forgetCode(c.split('.')[0]);throw e}finally{renderLastOrder()}}));
$('refreshOrder').onclick=()=>run(async()=>{try{renderOrder(await lookupCurrent(current.id))}catch(e){if(signedOut(e)){setCheck('signin');return}throw e}tell('已更新訂單狀態。','Order status refreshed.')});
// 付款回報：所有原因都顯示在「送出付款回報」按鈕下方（紅字），欄位本身也標紅；送出中顯示「送出中…」並防止重複按。
// 付款回報不需要人機驗證：伺服器只在下單時檢查 Turnstile，回報靠查詢碼或會員登入確認是本人。
let reportConfirmKey='',reportSending=false;
function reportStatus(pair,kind='error'){const box=$('reportStatus');if(!pair){box.hidden=true;box.textContent='';delete box.dataset.zh;return}
 box.hidden=false;box.className='report-status '+kind;box.dataset.zh=pair[0];box.dataset.en=pair[1];box.textContent=tr(...pair);if(kind==='error')box.scrollIntoView({block:'nearest',behavior:'smooth'})}
function reportButton(sending){reportSending=sending;const b=$('report');b.textContent=sending?tr('送出中…','Sending…'):tr('送出付款回報','Submit payment report');b.setAttribute('aria-busy',String(sending))}
// 伺服器明確拒絕（欄位、期限、登入等）才留在表單上顯示原因；沒有明確結果，或伺服器說已有另一份回報，都要重新查詢訂單。
const REPORT_REFUSED=['付款回報沒有送出，訂單可能已超過期限或狀態有變。已付款請勿重複付款，請聯絡官方 LINE；也可以按「更新訂單狀態」確認。','Your payment report was not accepted; the order may be past its deadline or its status changed. If you already paid, do not pay again and contact official LINE. You can also press "Refresh status".'];
const reportUncertain=e=>!CHECKOUT_ERRORS[e?.code]||['connection','unknown','conflict'].includes(e.code);
function settleCancel(o){if(!cancelUnsure)return;cancelUnsure=false;
 if(o.status==='cancelled')tell('訂單已取消。','Order cancelled.');else if(['pay','p8591','overseas'].includes(payInfoMode(shown(o))))tell('訂單還沒有取消，內容都還在。要取消請再按一次。','The order has not been cancelled and nothing changed. To cancel it, press the button again.');else tell('已更新訂單狀態。','Order status refreshed.')}
function settleReport(o){settleCancel(o);if(!reportUnsure)return;reportUnsure=false;reportStatus(null);
 if(payInfoMode(o)==='reported'){justDone='reported';clearOrderDraft(o.id);renderDone();proofs=[];renderProofs();reportConfirmKey='';tell('付款回報已送出，等待 Wu Jacky 核對收款。','Payment report sent. Wu Jacky will verify it.')}
 else if(!$('paymentForm').hidden)reportStatus(['目前還沒有收到剛才的付款回報，填寫內容和截圖都還在。已付款請勿重複付款，請再按一次「送出付款回報」。若一直傳不上去，請直接用 LINE 傳截圖給我們，並附上訂單編號。','We have not received your payment report yet. Your details and screenshots are still here. If you already paid, do not pay again; press "Submit payment report" once more. If upload keeps failing, send the screenshots to us on LINE with your order number.'])}
watchFieldErrors($('paymentForm'));$('paymentForm').addEventListener('input',()=>{reportConfirmKey='';if(!reportSending)reportStatus(null);saveDraft()});
window.addEventListener('pagehide',()=>saveDraft({picking:!!proofPickAt}));
$('paymentForm').onsubmit=e=>{e.preventDefault();if(blocked||busy||reportSending||!current||!['pay','report_only'].includes(payInfoMode(shown(current))))return;const f=$('paymentForm'),v=Object.fromEntries(new FormData(f));
 const {errors,mismatch}=checkReport(v,{method:current?.payment_method,total:current?.total,createdAt:current?.created_at,proofs:proofs.length});
 if(showFieldErrors(f,errors,tr)){reportStatus(MESSAGES[errors[0].code]);return}
 const key=[v.amount,current?.total].join('|');
 if(mismatch&&reportConfirmKey!==key){reportConfirmKey=key;reportStatus([`填的金額 NT$ ${v.amount} 和這筆訂單應付 NT$ ${current.total} 不同。確認無誤請再按一次「送出付款回報」。`,`The amount NT$ ${v.amount} differs from the NT$ ${current.total} due for this order. If it is correct, press "Submit payment report" again.`]);return}
 const paid_at=`${v.paid_date}T${String(v.paid_hour).padStart(2,'0')}:${String(v.paid_minute).padStart(2,'0')}:00+08:00`;
 const report={amount:Number(v.amount),paid_at:new Date(paid_at).toISOString(),...(v.last_five?{last_five:v.last_five}:{})};
 // 一開始送出就收起付款資訊、倒數和表單，到有明確結果為止；付款時間固定成這次送出的值，恢復表單時不變。
 paidTimeEdited=true;reportStatus(null);reportButton(true);setCheck('sending');gate.scrollIntoView({block:'center',behavior:'smooth'});
 run(async()=>{try{const blobs=proofs.map(p=>p.blob);const reported=await (code?service.report(code,report,blobs):service.reportMember(current.id,report,blobs));if(reported?.id!==current.id)throw Error('Unexpected order');justDone='reported';clearOrderDraft(reported.id);renderOrder(reported);$('orderDone')?.scrollIntoView({behavior:'smooth',block:'start'});proofs=[];renderProofs();reportConfirmKey='';
   reportStatus(null);tell('付款回報已送出，等待 Wu Jacky 核對收款。','Payment report sent. Wu Jacky will verify it.')}
  catch(err){if(signedOut(err)){reportUnsure=true;setCheck('signin');return}
   if(reportUncertain(err)&&!preview){reportUnsure=true;setCheck('loading');queuedCheck=true;return}
   setCheck(null);const pair=err?.code==='check_order'?REPORT_REFUSED:CHECKOUT_ERRORS[err?.code]||CHECKOUT_ERRORS.unknown;reportStatus(pair);if(err?.code==='proof_required')showFieldErrors(f,[{name:'proof',code:'proof_required'}],tr)}
  finally{reportButton(false)}})};
// 取消：一按就收起付款資訊、回報表單和取消鍵；沒拿到明確結果就重查，查到伺服器的最新狀態才恢復。
async function cancelCurrent(){const id=current.id;let failed=null;tell(null);setCheck('cancelling');gate.scrollIntoView({block:'center',behavior:'smooth'});
 try{renderOrder(await (code||preview?service.cancel(code):service.cancelMember(id)))}
 catch(e){failed=e;let lost=e;
  if(!signedOut(e))try{renderOrder(await lookupCurrent(id));lost=null}catch(again){lost=signedOut(again)?again:e}
  if(lost){cancelUnsure=true;setCheck(signedOut(lost)?'signin':'cancel_unsure');return}}
 if(current.status==='cancelled'){tell('訂單已取消。','Order cancelled.');return}
 if(reportUncertain(failed))tell('訂單還沒有取消，內容都還在。要取消請再按一次。','The order has not been cancelled and nothing changed. To cancel it, press the button again.');
 else if(failed?.code==='check_order')tell('這張訂單目前不能在這裡取消，請看下方最新狀態；要取消請聯絡官方 LINE。','This order cannot be cancelled here. See the latest status below, or contact official LINE to cancel it.');
 else throw failed}
$('cancelOrder').onclick=()=>{if(confirm(tr('確認取消這筆未付款訂單並釋放庫存？','Cancel this unpaid order and release its stock?')))run(cancelCurrent)};
function closeCheckout(reason='closed'){document.querySelector('.layout').style.display='none';tell(...(CHECKOUT_ERRORS[reason]||CHECKOUT_ERRORS.closed))}
// 未登入（不開放訪客結帳）：照樣看得到購物車、付款方式與交易條款，但不能填聯絡資料、不能下單（Jacky 12/14）。
const PRIVATE_FIELDS=['line_name','line_id','email','fb_name','note','accepted_terms','p8591_member'];
function guestView(on){$('contactCard').classList.toggle('guest-view',on);$('guestPrompt').hidden=!on;for(const name of PRIVATE_FIELDS){const f=$('orderForm').elements[name];if(f)f.disabled=on}}
// V4 P1-1 結帳頁 CLS：開頁就先排好最終版面，不等網路回來才插入或藏起整塊區域。
// 1) 聯絡卡用 .booting 保留位置（看不見、不能操作），不再先 hidden 再顯示。
// 2) 瀏覽器沒有會員登入紀錄 → 直接用「需先登入」版面（預設不開放訪客結帳）；有紀錄 → 先放會員列。設定回來若不同再改，只有少見情況才會移動。
// 3) 購物車依本機購物車筆數先放同高度的「載入中」列。
let earlyGuest=false;
// 網址指定的訂單因為連線問題讀不到：訂單還在，重新整理就會再試，不要重新下單。
const ORDER_UNREAD=['暫時讀不到這張訂單，訂單沒有消失。請重新整理這一頁，不用重新下單。','We could not load this order just now. It still exists: reload this page, and do not order again.'];
// V4.2 P1-01：登入提示卡是固定的「狀態區」。訪客可結帳或設定載入失敗時，在同一張卡內換文字，不把卡片收起來，下面的購物車就不會往上跳。
// 登入連結跟著現在的網址：立即購買、語言都要帶過去，登入後才會回到同一次購買。
const SIGN_IN='account.html?next=checkout';
function signInLinks(){for(const a of document.querySelectorAll('a[href^="account.html?next=checkout"]'))a.href=signInURL(location.search)}
const NOTICE={login:[['自助結帳需要先註冊或登入會員。','Please sign up or sign in to place an order.'],['登入／註冊','Sign in / Sign up'],SIGN_IN],
 guest:[['也可以不登入，直接以訪客身分結帳。','You can also check out as a guest without signing in.'],['登入／註冊','Sign in / Sign up'],SIGN_IN],
 again:[['請重新登入同一個帳號，再回到這一頁。購物車和還沒確認的訂單都會留著。','Sign in to the same account again, then return to this page. Your cart and any unconfirmed order are kept.'],['重新登入','Sign in again'],SIGN_IN],
 other:[['那張訂單是用其他帳號送出的。請登出後改用原本的帳號登入，再回到結帳頁確認；要用目前的帳號下單，請另開新分頁。','That order was placed from another account. Sign out, sign in to that account, then return to checkout. To order with the current account, open a new tab.'],['前往會員頁','Go to account'],'account.html'],
 order:[['登入下單的帳號，就能看到這張訂單。','Sign in to the account that placed this order to see it.'],['登入','Sign in'],'account.html'],
 joined:[['你已經登入會員。重新整理後，就能用會員身分下單。','You are signed in. Reload to order as a member.'],['重新整理','Reload'],null],
 changed:[['登入的帳號已經變更，原本會員的資料已收起，這一頁不會送出訂單。要用目前的帳號下單，請重新整理。','A different account is signed in, so the previous member’s details are hidden and nothing will be sent from this page. Reload to order with the current account.'],['重新整理','Reload'],null],
 storage:[['這個瀏覽器封鎖了網站資料，所以不能結帳。請允許本站儲存資料後重新整理，或透過官方 LINE 聯絡。','This browser blocks site data, so checkout cannot run. Allow site data for this site and reload, or contact us on official LINE.'],['聯絡官方 LINE','Contact official LINE'],LINE_CONTACT_URL],
 failed:[CHECKOUT_ERRORS.load_failed,['重新整理','Reload'],null]};
function noticeMode(mode){const [text,button,href]=NOTICE[mode];const p=$('signInText'),a=$('signInLink');[p.dataset.zh,p.dataset.en]=text;[a.dataset.zh,a.dataset.en]=button;a.href=href===SIGN_IN?signInURL(location.search):href||location.href;$('signInNotice').classList.toggle('failed',['failed','storage'].includes(mode));$('signInNotice').hidden=false;p.textContent=tr(...text);a.textContent=tr(...button)}
function earlyLayout(){if(preview)return;members=createMemberService({storage:localStorage});cart=cartStore.read();if(isBuyNowURL(location.search)){const item=readBuyNow(sessionStorage);cart=item?[item]:[]}
 if(members.session){openedAs=members.session.user?.id||'';$('memberBar').hidden=false;$('memberName').textContent=tr('已登入：','Signed in: ')+(members.session.user?.email||'')}
 else{earlyGuest=true;$('signInNotice').hidden=false;guestView(true);$('lookupCard').hidden=true}}
async function boot(){$('contactCard').classList.add('booting');$('contactCard').setAttribute('aria-busy','true');earlyLayout();translate();try{
 if(preview){$('reviewBanner').hidden=false;const {createPreviewService,previewProducts,previewCart}=await import('./checkout-preview.mjs');products=previewProducts;cart=previewCart;service=createPreviewService();config=await service.call('config');captchaToken='preview'}
 else{// 登入憑證先在這裡更新：伺服器拒絕就照未登入顯示；只是連不上就停在「暫時載入失敗」，不當成未登入，也不讓會員誤用訪客身分下單。
  if(members.session)try{await members.token()}catch(e){if(members.session)throw e;$('memberBar').hidden=true}
  service=createCheckoutService({session:sessionStorage,local:localStorage,token:stale=>members?members.token(stale):null,account:()=>members?.session?.user||null,buyer:()=>profile?{id:profile.user_id}:members?.session?.user||null,
   describe:payload=>payload.items.map(({id})=>{const p=products.find(p=>p.id===id);return {id,sku:p.sku,name:p.name,name_en:p.name_en,note:accountNote(p)}})});// 看既有訂單不需要商品目錄：目錄暫時讀不到，訂單和付款資訊照樣顯示。
  const wanted=new URLSearchParams(location.search).get('order');let catalogError=null;const loaded=await Promise.all([service.call('config'),loadCurrentCatalog().catch(e=>{if(!wanted)throw e;catalogError=e;return []})]);config=loaded[0];products=loaded[1];
  if(isBuyNowURL(location.search)){buyNow=true;buyItem=readBuyNow(sessionStorage);buyNowLost=!buyItem}
  service.pending?holdPending():orderLock.clear();
  loadCart();
  // Signed-in member: prefill from the account; a temporary password must be changed first.
  if(members.session){try{profile=await members.profile()}catch(e){if(members.session)throw e;profile=null}if(!profile)$('memberBar').hidden=true;
   if(profile?.must_change_password){location.href=signInURL(location.search);return}
   if(profile){const f=$('orderForm');// 會員下單：聯絡資料鎖定成會員資料（Jacky 12/06），要改到會員頁「編輯資料」。
   for(const k of ['line_id','line_name','email','fb_name']){f[k].value=profile[k]||'';f[k].readOnly=true;f[k].classList.add('locked')}$('profileLockNote').hidden=false;reveal();$('memberName').textContent=tr('已登入：','Signed in: ')+profile.email}}
  if(wanted&&profile){try{renderOrder(await service.lookupMember(wanted));service.forgetCode(wanted)}catch(e){['connection','unknown'].includes(e?.code)?tell(...ORDER_UNREAD):tellError(e)}}
  else if(wanted&&!preview)tell('請先登入，再到「我的訂單」查看這張訂單。','Please sign in, then open this order from My orders.');
  else if(!preview&&!current)await restoreGuestOrder();
  if(catalogError){if(!current)throw catalogError;loadFailed=true}
  if(config.enabled&&config.turnstile_site_key){const script=document.createElement('script');script.src='https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';script.onload=()=>{widget=window.turnstile.render('#captcha',{sitekey:config.turnstile_site_key,action:'checkout',callback:token=>{captchaToken=token;sync()},'expired-callback':()=>{captchaToken='';sync()},'error-callback':()=>{captchaToken='';tell('驗證載入失敗，請重新整理。','Verification failed to load; please reload.');sync()}})};script.onerror=()=>tell('驗證載入失敗，請重新整理。','Verification failed to load; please reload.');document.head.append(script)}}
 loadCart();booting=false;translate();$('contactCard').classList.remove('booting');$('contactCard').removeAttribute('aria-busy');if(current)showOrder();
 const guestBlocked=!config.allow_guest_checkout&&!preview&&!profile;
 // 暫停下單時，訪客仍要能用查詢碼看既有訂單、回報付款。
 if(!config.enabled){if(earlyGuest){$('signInNotice').hidden=true;if(!current)$('lookupCard').hidden=false}closeCheckout()}else if(guestBlocked){$('signInNotice').hidden=false;guestView(true);$('lookupCard').hidden=true}
 else if(earlyGuest){noticeMode('guest');guestView(false);if(!current)$('lookupCard').hidden=false}
 if(pendingBlocked()&&config.enabled){const other=service.pendingAccess==='other';noticeMode(other?'other':'again');tell('有一筆下單結果尚待確認，請先登入原本的帳號。','An order result is pending. Sign in to its account first.')}
 else if(service.pending)tell('有一筆下單結果尚待確認，請重試原訂單。','An order result is pending. Retry the same order.');
 else if(config.enabled&&!preview&&!profile&&!current&&new URLSearchParams(location.search).get('order'))noticeMode('order');sync();checkMember();
}catch(e){booting=false;$('contactCard').classList.remove('booting');$('contactCard').removeAttribute('aria-busy');
 // V4.2 P1-01：第一次載入失敗時版面留在原位：錯誤寫在原本的狀態區（訪客）或訊息列（會員），購物車列改成「暫時無法載入」，聯絡卡收起、不能下單。
 if(config&&config.enabled===false){if(earlyGuest){$('signInNotice').hidden=true;$('lookupCard').hidden=false}translate();closeCheckout('closed')}
 else{loadFailed=true;$('contactCard').hidden=true;if(earlyGuest){noticeMode('failed');$('lookupCard').hidden=false}translate();if(!earlyGuest)tell(...(new URLSearchParams(location.search).get('order')?ORDER_UNREAD:CHECKOUT_ERRORS.load_failed))}
 $('submit').disabled=true;renderLastOrder();checkMember()}}
if(!preview){watchStorage([CART_KEY],syncCart,{win:window,doc:document});watchStorage([MEMBER_SESSION_KEY],checkMember,{win:window,doc:document});window.addEventListener('focus',checkMember)}
// 瀏覽器封鎖網站資料時讀不到登入和購物車：直接說明原因，不要停在載入中。
function storageBlocked(){try{localStorage.getItem(CART_KEY);sessionStorage.getItem(SOURCE_KEY);return false}catch{return true}}
function explainBlocked(){booting=false;loadFailed=true;$('contactCard').classList.add('put-away');$('contactCard').classList.remove('booting');$('contactCard').removeAttribute('aria-busy');$('memberBar').hidden=true;$('lookupCard').hidden=true;noticeMode('storage');translate();$('submit').disabled=true}
!preview&&storageBlocked()?explainBlocked():boot();
