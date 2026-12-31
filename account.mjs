import {createMemberService,MEMBER_ERRORS} from './member-service.mjs';
import {createCheckoutService,CHECKOUT_ERRORS,CLOCK_METHODS,orderMethodName,ROUND_UP_TEXT,CREDIT_TEXT,p8591Region,p8591Status,p8591AmountLines,overseasStatus,taipeiShort,validDeadline} from './checkout-service.mjs';
import {getLocale,setLocale,wantsJapanese} from './storefront-locale.mjs';
import {applyContactLink} from './contact.mjs';
import {checkFields,showFieldErrors,watchFieldErrors} from './form-errors.mjs';
import {addPasswordToggles} from './password-eye.mjs';
import {ownCredit,creditPage,creditLine,discountMinimum,creditAmount,ownDiscounts,usable,nextExpiry,discountAmount,discountNote} from './member-discounts.mjs';
import {checkoutURL,wantsCheckout} from './signin-return.mjs';
import {pageStorage,storageBlocked} from './page-storage.mjs';
const $=id=>document.getElementById(id);
let locale=getLocale()==='zh'?'zh':'en',lastMessage=null,captchaToken='',widget=null,busy=false,profile=null,orders=[];
const tr=(zh,en)=>locale==='zh'?zh:en,tx=([zh,en,ja])=>ja&&wantsJapanese()?ja:tr(zh,en),money=v=>'NT$ '+Number(v).toLocaleString(locale==='zh'?'zh-TW':'en-US');
const n=(tag,text,cls)=>{const e=document.createElement(tag);if(text!=null)e.textContent=text;if(cls)e.className=cls;return e};
// 「我的折扣」由程式放在「我的訂單」前面：客人手上還沒更新的舊頁面也能用。
{const card=n('section',null,'card account-card'),title=n('h2','我的折扣'),head=n('div',null,'section-head'),box=n('div');head.append(title);card.id='discountsCard';card.hidden=true;title.id='discountsTitle';title.tabIndex=-1;title.dataset.zh='我的折扣';title.dataset.en='My discounts';box.id='discounts';card.append(head,box);$('ordersCard').before(card);
 const more=n('section',null,'card account-card'),name=n('h2','購物餘額'),top=n('div',null,'section-head'),body=n('div');top.append(name);more.id='creditCard';more.hidden=true;name.id='creditTitle';name.tabIndex=-1;body.id='credit';more.append(top,body);card.before(more)}
const members=createMemberService({storage:pageStorage('localStorage')});
const checkout=createCheckoutService({session:pageStorage('sessionStorage'),local:pageStorage('localStorage'),token:()=>members.token()});
function tell(zh,en=zh){lastMessage=zh?[zh,en]:null;$('message').textContent=zh?tr(zh,en):''}
function tellError(e){const pair=MEMBER_ERRORS[e?.code]||CHECKOUT_ERRORS[e?.code]||MEMBER_ERRORS.unknown;tell(...pair)}
function parts(iso){return Object.fromEntries(new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(new Date(iso)).map(x=>[x.type,x.value]))}
const fmt=iso=>{const p=parts(iso);return locale==='zh'?`${p.year}/${p.month}/${p.day} ${p.hour}:${p.minute}（台灣時間）`:`${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute} (Taiwan time, UTC+8)`};
// 還沒回報的訂單：直接列出付款和回報期限，不用點進去才知道快到期。期限過了沒，照伺服器的判斷。
function unpaidStatus(o){const at=t=>validDeadline(t)?taipeiShort(t):'';
 if(CLOCK_METHODS.includes(o.payment_method)&&!(o.received>0)){const pay=at(o.hold_until),report=at(o.report_until);
  if(o.expired)return tr('付款期限已過，請勿再付款；已付款請聯絡官方 LINE','Payment deadline passed; please do not pay now. If you paid, contact official LINE');
  if(o.pay_closed)return report?tr(`付款期限已過・已付清請於 ${report} 前回報`,`Payment deadline passed · if you paid in time, report by ${report}`):tr('付款期限已過，請勿再付款','Payment deadline passed; please do not pay now');
  if(pay)return report&&report!==pay?tr(`待付款（${pay} 前付款・${report} 前回報）`,`Awaiting payment (pay by ${pay} · report by ${report})`):tr(`待付款（${pay} 前付款）`,`Awaiting payment (pay by ${pay})`)}
 return tr('待付款','Awaiting payment')}
const statusOf=o=>p8591Status(o)?tr(...p8591Status(o)):overseasStatus(o)?tr(...overseasStatus(o)):o.auto_cancelled?(CLOCK_METHODS.includes(o.payment_method)?tr('期限內未收到付款回報，已自動取消・已付款請聯絡官方 LINE','No payment report in time; cancelled automatically · if you paid, contact official LINE'):tr('逾時未付款，已自動取消','Not paid in time; cancelled automatically')):o.payment_reported&&o.received===0&&['pending_review','awaiting_payment'].includes(o.status)?tr('已回報付款・待人工核對','Payment reported · awaiting manual review'):['pending_review','awaiting_payment'].includes(o.status)?unpaidStatus(o):({arrived_for_check:tr('已核款・待人工交付','Payment verified · awaiting delivery'),completed:tr('已完成交付','Delivered'),cancelled:tr('已取消','Cancelled'),refund_pending:tr('退款處理中','Refund in progress'),refunded:tr('已退款','Refunded')}[o.status]||o.status);
const methodName=o=>tr(...orderMethodName(o.payment_method,p8591Region(o)));
const relabelEyes=addPasswordToggles(document,shown=>shown?tr('隱藏密碼','Hide password'):tr('顯示密碼','Show password'));
// 從結帳頁過來登入：頁首改成返回結帳（同一次購買），並說明登入後會回去。登入區塊等程式才顯示，先放好就不會推動版面。
function returnLinks(){if(wantsCheckout(location.search))document.querySelector('.back-link a')?.setAttribute('href',checkoutURL(location.search))}
if(wantsCheckout(location.search)){const a=document.querySelector('.back-link a'),note=n('p','登入後會回到結帳。','small');if(a){a.dataset.zh='← 返回結帳';a.dataset.en='← Back to checkout'}note.id='returnNote';note.dataset.zh='登入後會回到結帳。';note.dataset.en='You will return to checkout after signing in.';$('signedOut').prepend(note)}
function translate(){relabelEyes();returnLinks();document.documentElement.lang=locale==='zh'?'zh-Hant':'en';document.title=locale==='zh'?'Wu Jacky｜會員':'Wu Jacky | Account';document.querySelectorAll('[data-zh]').forEach(e=>e.textContent=locale==='zh'?e.dataset.zh:e.dataset.en);render();$('message').textContent=lastMessage?tr(...lastMessage):''}
function render(){
 const s=members.session,forced=!!profile?.must_change_password;
 $('signedOut').hidden=!!s;$('forceChange').hidden=!s||!forced;$('signedIn').hidden=!s||forced;$('ordersCard').hidden=!s||forced;renderDiscounts();
 const dl=$('profileList');dl.replaceChildren();dl.hidden=editing;$('profileForm').hidden=!editing;$('editProfile').hidden=!profile;$('profileActions').hidden=editing;
 if(profile)for(const [k,zh,en] of [['email','Email','Email'],['line_id','LINE ID','LINE ID'],['line_name','LINE 名稱','LINE name'],['fb_name','FB 名稱','Facebook name']]){if((k==='fb_name'||k==='line_id')&&!profile[k])continue;dl.append(n('dt',tr(zh,en)),n('dd',profile[k]))}
 let cart=[];try{cart=JSON.parse(localStorage.getItem('wj_live_inquiry_cart_v1')||'[]')}catch{}
 // 購物車空的時候給「去逛商品」，不然註冊完只剩「登出」會卡住（Jacky 12/06）。
 const hasCart=Array.isArray(cart)&&cart.length>0;$('goCheckout').hidden=!hasCart;$('goShop').hidden=hasCart;
 const box=$('orders');box.replaceChildren();
 box.setAttribute('aria-busy',String(!!s&&!loaded));
 if(s&&!loaded){dl.append(n('p',tr('正在載入會員資料…','Loading your account…'),'small loading'));box.append(n('p',tr('正在載入訂單…','Loading your orders…'),'small loading'))}
 // 讀取失敗不可以說成「沒有訂單」；只在這裡說一次，旁邊就是重試。
 else if(unread){const again=n('button',tr('重試','Try again'),'secondary');again.type='button';again.id='retryLoad';again.onclick=retry;const text=n('p',tr(...unread));text.setAttribute('role','alert');box.append(text,again)}
 else if(!orders.length)box.append(n('p',tr('目前還沒有訂單。','No orders yet.'),'small'));
 // 最新的訂單放最上面並標示
 [...orders].sort((a,b)=>(Date.parse(b.created_at)||0)-(Date.parse(a.created_at)||0)).forEach((o,i)=>{const a=n('a',null,'order-row');if(!i)a.append(n('span',tr('最新訂單','Latest order'),'order-latest'));a.href='checkout.html?order='+encodeURIComponent(o.id);a.append(n('strong',o.code),n('span',statusOf(o),'order-status'),n('small',fmt(o.created_at)+' · '+money(o.total)+' · '+methodName(o)));if(o.credit?.given)a.append(n('small',tx(ROUND_UP_TEXT.given(o.credit))));if(o.p8591?.payable!=null){const [zh,en]=p8591AmountLines(o.p8591);a.append(n('small',(locale==='zh'?zh:en).join(locale==='zh'?'｜':' | '),'p8591-lines'))}box.append(a)});
}
// 我的折扣：沒有折扣就整塊不顯示；讀不到要說讀不到。和訂單分開讀、分開失敗。
let gifts=null,giftTurn=0,giftTimer=null,giftAt=0,opening=null;// gifts：null 還沒讀到、'failed' 讀不到、陣列是清單
const serverNow=()=>Date.now()+(checkout.serverClock?.offset||0);
// 購物餘額：有餘額或有紀錄才顯示；讀不到（'failed'）要說讀不到，不能顯示成 0 元或整塊消失。用法和明細都來自伺服器，這裡不計算。
let credit=null;
function renderCredit(){const box=$('credit'),failed=credit==='failed',show=!!members.session&&!!profile&&!profile.must_change_password&&Array.isArray(gifts)&&!!credit&&(failed||credit.balance>0||credit.entries.length>0);$('creditTitle').textContent=tx(CREDIT_TEXT.name);$('creditCard').hidden=!show;
 const open=box.querySelector?.('details')?.open;box.replaceChildren();if(!show)return;
 if(failed){const again=n('button',tx(CREDIT_TEXT.retry),'secondary'),text=n('p',tx(CREDIT_TEXT.failed));again.type='button';again.id='retryCredit';again.onclick=async()=>{again.disabled=true;await loadDiscounts();($('retryCredit')||$('creditTitle')).focus({preventScroll:true})};text.setAttribute('role','alert');box.append(text,again);return}
 const now=n('p',tx(CREDIT_TEXT.balance));now.append(n('strong',money(credit.balance)));box.append(now,n('p',tx(CREDIT_TEXT.how),'small'));
 if(!credit.entries.length)return;const fold=n('details'),dl=n('dl',null,'contact-list');fold.open=!!open;fold.append(n('summary',tx(CREDIT_TEXT.recent)),dl);for(const e of credit.entries){const what=n('dt',null);what.append(n('strong',creditAmount(e.amount)));what.style.color='var(--ink)';dl.append(what,n('dd',tx(creditLine(e))+' · '+fmt(e.created_at)))}
 if(credit.more){const b=n('button',tx(CREDIT_TEXT.more),'secondary'),say=n('p',credit.missed?tx(CREDIT_TEXT.moreFailed):'','small');b.type='button';b.id='moreCredit';say.setAttribute('role','status');b.onclick=()=>moreCredit(b);fold.append(b,say)}box.append(fold)}
// 更早的紀錄一次 20 筆。讀到一半換人、登出或餘額重讀過，結果不用。
async function moreCredit(b){const mine=credit;b.disabled=true;let page=null;try{page=creditPage(await members.creditHistory(mine.entries.at(-1).id))}catch{}
 if(credit!==mine)return;credit=page?{...mine,entries:[...mine.entries,...page.entries],more:page.more,missed:false}:{...mine,missed:true};renderCredit();($('moreCredit')||$('creditTitle')).focus({preventScroll:true})}
function renderDiscounts(){renderCredit();const box=$('discounts'),failed=gifts==='failed',list=Array.isArray(gifts)?usable(gifts,serverNow()):[],show=!!members.session&&!!profile&&!profile.must_change_password&&(failed||list.length>0);clearTimeout(giftTimer);$('discountsCard').hidden=!show;box.replaceChildren();if(!show)return;
 if(failed){const again=n('button',tr('重試','Try again'),'secondary'),text=n('p',tr('暫時讀不到你的折扣，請按「重試」。','We could not load your discounts. Please try again.'));again.type='button';again.id='retryDiscounts';again.onclick=async()=>{again.disabled=true;await loadDiscounts();if($('discountsCard').hidden)$('ordersTitle')?.focus({preventScroll:true});else($('retryDiscounts')||$('discountsTitle')).focus({preventScroll:true})};text.setAttribute('role','alert');box.append(text,again);return}
 const dl=n('dl',null,'contact-list');for(const d of list){const what=n('dt',null);what.append(n('strong',tr(...discountAmount(d))));what.style.color='var(--ink)';dl.append(what,n('dd',d.expires_at?tr('使用期限：','Use by: ')+fmt(d.expires_at):tr('沒有使用期限','No expiry date')));const least=discountMinimum(d);if(least)dl.lastChild.append(' · '+tr(...least))}box.append(dl,n('p',tr(...discountNote(list.length)),'small'));
 const until=nextExpiry(list,serverNow());if(until!==null)giftTimer=setTimeout(renderDiscounts,Math.min(until-serverNow()+500,2147483647))}
// 開頁時已經帶著登入讀過一次結帳設定，同一個人就直接用；登入、重試、回到這一頁才重讀。讀到一半換人或登出，結果不用。
async function loadDiscounts(){const mine=++giftTurn,who=members.session?.user?.id,ready=opening?.who===who?opening.config:null;opening=null;if(!who)return;let found;
 let money=null;try{const config=ready??await checkout.call('config');try{money=ownCredit(config)}catch{money='failed'}found=ownDiscounts(config)}catch{found='failed'}
 if(mine!==giftTurn||members.session?.user?.id!==who)return;gifts=found;credit=found==='failed'?null:money;giftAt=Date.now();renderDiscounts()}
// 從結帳頁按返回，或切回這個分頁：折扣可能剛用掉。
function recheckDiscounts(){if(loaded&&profile&&gifts!==null)loadDiscounts()}
window.addEventListener('pageshow',e=>{if(e.persisted)recheckDiscounts()});
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'&&Date.now()-giftAt>30000)recheckDiscounts()});
// 有登入時，第一次拿到會員資料前顯示「正在載入」，不要先閃「目前還沒有訂單」（Jacky 12/14）。
let loaded=false,unread=null,turn=0;
const UNREAD_OFFLINE=['連線不穩，暫時讀不到訂單。你沒有被登出，請按「重試」。','The connection is unstable, so your orders could not be loaded. You are still signed in. Please try again.'],UNREAD=['暫時讀不到訂單和會員資料，請按「重試」。','We could not load your orders and details. Please try again.'],UNREAD_ORDERS=['暫時讀不到訂單，請按「重試」。','We could not load your orders. Please try again.'],UNREAD_BUSY=['操作太頻繁，暫時讀不到訂單。請稍等一下再按「重試」。','Too many attempts, so your orders could not be loaded. Wait a moment, then try again.'];
// 先切到載入畫面再讀資料；讀到一半登出或換帳號，舊的結果不寫回畫面。回傳這次的結果有沒有用上。
async function refresh(){const mine=++turn,stale=()=>mine!==turn;loaded=false;unread=null;profile=null;orders=[];gifts=null;giftTurn++;
 if(!members.session){loaded=true;render();return true}
 render();let found=null,list=[],failed=null;loadDiscounts();
 // 會員資料和訂單共用 20 秒：沒有回應時不會等兩次。
 const until=Date.now()+20000,left=()=>Math.max(1,until-Date.now());
 try{found=await members.profile({timeout:left()});if(stale())return false;if(found&&!found.must_change_password)list=await checkout.myOrders({timeout:left()})}catch(e){failed=e}
 if(stale())return false;
 profile=found;orders=list;loaded=true;
 if(failed){if(members.session)unread=failed.code==='rate_limited'?UNREAD_BUSY:failed.code==='unavailable'?UNREAD_OFFLINE:found?UNREAD_ORDERS:UNREAD;else tellError(failed)}
 else if(!found)tell('找不到會員資料，請聯絡官方 LINE。','Member profile not found. Please contact official LINE.');
 render();return true}
// 重試：讀取中按鈕已經收起，不會連按；讀完把焦點放回重試鈕或標題。
async function retry(){if(!loaded)return;$('ordersTitle')?.focus({preventScroll:true});if(await refresh()&&members.session)($('retryLoad')||$('ordersTitle'))?.focus({preventScroll:true})}
// 登入、註冊、改密碼成功後：表單先收起來，按鈕恢復，再讀資料。
async function enter(){if(await refresh()&&members.session)after()}
async function run(fn){if(busy)return;busy=true;document.querySelectorAll('button').forEach(b=>b.disabled=true);try{await fn()}catch(e){tellError(e)}finally{busy=false;document.querySelectorAll('button').forEach(b=>b.disabled=false)}}
function after(){if(wantsCheckout(location.search)&&!profile?.must_change_password)location.href=checkoutURL(location.search)}
function tab(signUp){$('signInForm').hidden=signUp;$('signUpForm').hidden=!signUp;$('tabSignIn').setAttribute('aria-selected',String(!signUp));$('tabSignUp').setAttribute('aria-selected',String(signUp));$('tabSignIn').className=signUp?'secondary':'';$('tabSignUp').className=signUp?'':'secondary'}
$('tabSignIn').onclick=()=>tab(false);$('tabSignUp').onclick=()=>tab(true);
// 表單下方的「還沒有會員？免費註冊 →」／「已經有會員？登入 →」：切換分頁並捲回表單頂端。
const jump=signUp=>{tab(signUp);$(signUp?'tabSignUp':'tabSignIn').scrollIntoView({block:'nearest'})};
$('toSignUp').onclick=()=>jump(true);$('toSignIn').onclick=()=>jump(false);
const resetCaptcha=()=>{if(widget!==null){window.turnstile?.reset(widget);captchaToken=''}};
// 欄位不符合規則：在欄位下方顯示紅字、框變紅，捲到第一個錯誤欄位，不送出
const invalid=(form,kind)=>{const errors=checkFields(kind,Object.fromEntries(new FormData(form)),{captcha:kind==='change'||kind==='profile'||!!captchaToken});if(errors.length)tell('');return showFieldErrors(form,errors,tr)};
for(const id of ['signInForm','signUpForm','changeForm','profileForm'])watchFieldErrors($(id));
// 編輯資料（Jacky 12/06）：結帳頁的聯絡資料鎖定成會員資料，要改就在這裡改 LINE 名稱、LINE ID、FB 名稱；Email 是登入帳號不能改。
let editing=false;
function editMode(on){editing=on;const f=$('profileForm');if(on&&profile)for(const k of ['line_name','line_id','fb_name'])f[k].value=profile[k]||'';render();if(on)f.line_name.focus()}
$('editProfile').onclick=()=>editMode(true);$('cancelProfile').onclick=()=>{tell('');editMode(false)};
$('profileForm').onsubmit=e=>{e.preventDefault();const f=$('profileForm');if(invalid(f,'profile'))return;run(async()=>{const saved=await members.updateProfile(Object.fromEntries(new FormData(f)));if(saved)profile={...profile,...saved};tell('資料已更新。','Your details are updated.');editMode(false)})};
$('signInForm').onsubmit=e=>{e.preventDefault();if(invalid($('signInForm'),'signin'))return;let done=false;run(async()=>{const f=$('signInForm');try{await members.signIn(f.email.value,f.password.value,captchaToken)}finally{resetCaptcha()}f.password.value='';tell('已登入。','Signed in.');done=true}).then(()=>{if(done)enter()})};
$('signUpForm').onsubmit=e=>{e.preventDefault();if(invalid($('signUpForm'),'signup'))return;let done=false;run(async()=>{const f=$('signUpForm');try{await members.signUp(Object.fromEntries(new FormData(f)),captchaToken)}finally{resetCaptcha()}f.password.value='';f.password_confirm.value='';tell('註冊完成，已登入。','Signed up and signed in.');done=true}).then(()=>{if(done)enter()})};
$('changeForm').onsubmit=e=>{e.preventDefault();if(invalid($('changeForm'),'change'))return;let done=false;run(async()=>{const f=$('changeForm');await members.changePassword(f.password.value,f.password_confirm.value);f.password.value='';f.password_confirm.value='';tell('新密碼已設定。','Your new password is set.');done=true}).then(()=>{if(done)enter()})};
// 先收起訂單和個資（讀到一半的結果也作廢），再等伺服器回應。
$('signOut').onclick=()=>run(async()=>{turn++;giftTurn++;gifts=null;opening=null;editing=false;profile=null;orders=[];unread=null;loaded=true;$('profileForm').reset();tell('登出中…','Signing out…');const left=members.signOut();render();await left;tell('已登出。','Signed out.');render()});
$('language').value=locale;$('language').onchange=()=>{locale=$('language').value;setLocale(locale);translate()};
applyContactLink($('lineLink'));
// ?tab=signup 直接開註冊頁，不等網路（Jacky 12/14）。
if(new URLSearchParams(location.search).get('tab')==='signup')tab(true);
async function boot(){translate();
 const who=members.session?.user?.id;
 try{const config=await checkout.call('config');if(who&&members.session?.user?.id===who)opening={who,config};if(config.turnstile_site_key){const script=document.createElement('script');script.src='https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';script.onload=()=>{widget=window.turnstile.render('#captcha',{sitekey:config.turnstile_site_key,action:'account',callback:t=>{captchaToken=t},'expired-callback':()=>{captchaToken=''}})};document.head.append(script)}}catch{}
 if(new URLSearchParams(location.search).get('tab')==='signup')tab(true);
 if(await refresh()&&members.session&&profile&&!profile.must_change_password)after()}
// 瀏覽器封鎖網站資料時登入記不住，結帳頁也開不了：直接說明原因和聯絡方式，不讓客人白填表單。
function explainBlocked(){for(const id of ['tabSignIn','signInForm','signUpForm'])(id==='tabSignIn'?$(id).parentElement:$(id)).hidden=true;translate();
 tell('這個瀏覽器封鎖了網站資料，所以不能登入。請允許本站儲存資料後重新整理，或透過官方 LINE 聯絡。','This browser blocks site data, so you cannot sign in. Allow site data for this site and reload, or contact us on official LINE.')}
storageBlocked('localStorage')||storageBlocked('sessionStorage')?explainBlocked():boot();
