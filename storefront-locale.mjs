import {savedLocale,visitLocale,saveLocale,saveVisitLocale,keepLinkLocale} from './visit-locale.mjs';
import {additionalLocales, translatedLabel, singularLabel} from './storefront-translations.mjs';

export const supportedLocales = ['zh', 'en', ...additionalLocales];
export const localeTag = (value = getLocale()) => value === 'zh' ? 'zh-Hant' : value;
export const tr = (zh,en,locale=getLocale()) => locale==='zh'?zh:translatedLabel(zh,locale)??en;
// 帶數量 {n} 的句子：西文、葡文在數量是 1 時用單數。回傳的文字仍保留 {n}。
export const trCount = (zh,en,n,locale=getLocale()) => (Number(n)===1?singularLabel(zh,locale):undefined)??tr(zh,en,locale);
// Translate a keyed label, then fill {name} placeholders (keys must not contain the values themselves).
export const trf = (zh,en,vars={}) => Object.entries(vars).reduce((text,[k,v])=>text.split('{'+k+'}').join(String(v)),trCount(zh,en,vars.n));
const bilingualPage = typeof document !== 'undefined' && !document.getElementById('language')?.querySelector('option[value="ja"]');
const pageLocale = value => bilingualPage && additionalLocales.includes(value) ? 'en' : value;
// 句子裡已經填好數字（例如「每套交付 4 個帳號」）時，用 {n} 的版本找翻譯。開頭的 📦 保留。
export function trNumber([zh,en],locale=getLocale()){
 const icon=/^📦\s*/.exec(zh)?.[0]??'',text=zh.slice(icon.length);if(locale==='zh')return zh;
 const exact=translatedLabel(text,locale);if(exact)return icon+exact;
 for(const m of text.matchAll(/\d+/g)){const found=translatedLabel(text.slice(0,m.index)+'{n}'+text.slice(m.index+m[0].length),locale);if(found)return icon+found.split('{n}').join(m[0])}
 return en}
// 並列用的符號：中文、日文用頓號，其他語言用逗號。
export const listSeparator=(locale=getLocale())=>['zh','ja'].includes(locale)?'、':', ';
export function resolveLocale(saved,languages=[],fallback='zh-Hant',requested=null){
 if(supportedLocales.includes(requested))return requested;
 if(supportedLocales.includes(saved))return saved;
 // First visit: follow the phone's language list in order; the first one the site speaks wins (Indonesian may report the old code "in").
 for(const value of [...languages,fallback]){if(typeof value!=='string'||!value.trim())continue;const code=value.trim().toLowerCase().split(/[-_]/)[0],language=code==='in'?'id':code;if(supportedLocales.includes(language))return language}
 return 'en';
}
const phoneLanguages=typeof navigator==='undefined'?[]:Array.from(navigator.languages??[]),phoneLanguage=typeof navigator==='undefined'?'zh-Hant':navigator.language||'zh-Hant';
// 沒有指定語言時會用哪一種：這次造訪的、記住的、手機的，照順序。
const pickLocale=(visit,saved)=>resolveLocale(supportedLocales.includes(visit)?visit:saved,phoneLanguages,phoneLanguage);
const plainLocale=()=>pickLocale(visitLocale(),savedLocale());
let requestedLocale=null,shareProductLanding=false;
try{
 const params=new URL(location.href).searchParams;
 requestedLocale=params.get('lang');
 shareProductLanding=Boolean(params.get('product')&&params.get('src'));
}catch{}
// Shared product links without ?lang= default to Traditional Chinese; in-shop browsing still follows the visit, saved or phone language.
const linkedLocale=supportedLocales.includes(requestedLocale)?requestedLocale:shareProductLanding?'zh':null;
let visiting=linkedLocale??plainLocale(),locale=pageLocale(visiting);
if(linkedLocale){
 // 連結指定的語言只用在這次造訪。從來沒有記住過語言、第一頁就帶 ?lang= 的客人，才當作第一次的語言記下來。
 if(linkedLocale===requestedLocale&&locale===requestedLocale&&!supportedLocales.includes(savedLocale())&&!visitLocale())saveLocale(locale);
 saveVisitLocale(linkedLocale);
}
keepLinkLocale(()=>visiting,pickLocale);
export const getLocale=()=>locale;
// 只有中英文的頁面（結帳、會員）：客人這次用的是日文，畫面照舊英文，但有日文稿的段落要用日文。客人自己切換語言後就照他選的。
export const wantsJapanese=()=>locale==='en'&&visiting==='ja';
// 中文連結平常不帶 lang；下一頁判斷不出中文時（儲存被擋、手機是外語）才要帶。
export const zhNeedsLang=()=>plainLocale()!=='zh';
// remember=false：暫時換顯示的語言，不改記住的語言、這次的語言和網址。
export function setLocale(value,remember=true){
 locale=pageLocale(supportedLocales.includes(value)?value:'zh');
 if(!remember)return locale;
 visiting=locale;saveLocale(locale);saveVisitLocale(locale);
 if(typeof location!=='undefined'&&typeof history!=='undefined'){
  const url=new URL(location.href),current=url.searchParams.get('lang'),want=locale==='zh'&&!zhNeedsLang()?null:locale;
  if(current!==want){
   if(want)url.searchParams.set('lang',want);else url.searchParams.delete('lang');
   history.replaceState(history.state,'',url);
  }
 }
 return locale;
}
export const labels={
'付款':"Payment",'交付':"Delivery",'看購買須知 ›':"Buying guide ›",'目前可用的付款方式以結帳頁為準':"See checkout for the methods available now",'海外付款請看購買須知':"Overseas: see buying guide",'確認收款後預計 24～48 小時內':"Est. 24–48 hours after payment is confirmed",'8591 與海外付款的時間請看購買須知':"8591, overseas: see buying guide",'付款、交付與保固':"Payment, delivery, warranty",'保固':"Warranty",'每個帳號送出後起算 7 天店家保固。':"7-day shop warranty per account, from when we send it.",'轉帳／匯款':"Bank transfer (TWD)",'無卡存款':"Cardless deposit",'8591 台灣區':"8591 (Taiwan)",
'追蹤清單':"Watchlist",'查看追蹤清單':"View watchlist",'加入追蹤清單：':"Add to watchlist: ",'從追蹤清單移除：':"Remove from watchlist: ",'♡ 加入追蹤清單':"♡ Add to watchlist",'♥ 已追蹤（再點一次取消）':"♥ Watching (tap again to remove)",'追蹤清單目前是空的，點商品上的愛心就能加入。':"Your watchlist is empty. Tap the heart on a product to add it.",'追蹤清單只存在這台裝置的瀏覽器，換裝置不會同步。':"Your watchlist is saved only in this browser on this device. It does not sync to other devices.",'已下架':"No longer listed",'這項商品已下架':"This product is no longer listed",
'加入購物車：':'Add to cart: ','＋ 加入購物車':'＋ Add to cart','已加入購物車：':'Added to cart: ','（此購物清單不代表訂單成立）':'(This cart list is not a confirmed order.)','確認購物車':'Review your cart',
'🌐 選擇您的語言':'🌐 Choose your language',
'Language / 語言':'Language',
'聯絡方式 / Contact':'Contact',
'色違與限定背景收藏':'Shiny Pokémon & Limited Backgrounds',
'Pokémon GO 玩家的寶可夢賣場':'A Pokémon shop for Pokémon GO players',
'逛商品 →':'Browse products →',
'🛒 立即線上下單 →':'🛒 Order online →',
'有問題？LINE 詢問 ↗':'Questions? Ask on LINE ↗',
'下單步驟':'How to order',
'① 選購商品':'① Pick items',
'② 登入結帳':'② Sign in & check out',
'③ 付款回報':'③ Pay & report payment',
'買了會收到什麼':'What you will receive','Mini PTC 帳號及密碼；帳號數以商品說明為準。':'Mini PTC account(s) with username and password; the item description shows how many.',
'24 小時自助結帳，付款後由專人核對交付':'Self-checkout 24/7 — after you pay, we check it and deliver on LINE',
'✅ 支援 24 小時自助結帳':'✅ Self-checkout, 24/7',
"📦 Mini PTC｜透過 LINE 交付｜":"📦 Mini PTC · Delivered via LINE · ",

"購買須知 ↗":"Before you buy ↗",
"📖 購買須知 ›":"📖 Before you buy ›",
"購買須知 ›":"Before you buy ›",
'登入會員後即可結帳，付款後請回報付款資訊。':'Sign in to check out, then report your payment after you pay.',
'挑選商品，加入購物車或立即購買。':'Pick items, then add to cart or buy now.',
'立即購買':'Buy it now','查看商品詳情 ›':'View details ›',"LINE 詢問補貨":"Ask about restock on LINE","LINE 詢問":"Ask on LINE","🔴 已售完":"🔴 Sold out","🔴 暫停供應":"🔴 Currently unavailable","⚪ 需要私訊確認價格或數量":"⚪ Message us to confirm price or quantity","這區不會一起結帳，處理好會自動移到上面。":"These are not included in checkout; once fixed they move up automatically.","處理好會自動移到「可以直接結帳」。":"Once fixed, items move to “Ready to check out”.",
'前往結帳 →':'Checkout →',
'看地圖 →':'Open the map →',
'查背景 →':'Explore backgrounds →',
'色違、極巨化、限定背景，挑好加入購物車':'Browse Shiny and Dynamax Pokémon and limited backgrounds, then add your picks to your cart.',
'歷年地點與特殊背景，9種語言可查':'Explore past Location and Special Backgrounds in nine languages.',
'按城市找活動與限定背景':'Find events and limited backgrounds by city.',
'Wu Jacky Pokémon GO 開場動畫':'Wu Jacky Pokémon GO intro animation',
'往下看更多':'Scroll to explore',
'網站內容':'Explore the site',
'隱私說明':'Privacy information',
'{n} 件商品':'{n} items',
'{n} 筆背景紀錄':'{n} background entries',
'目前 {n} 個活動進行中':'{n} events in progress',
'複製商品連結':'Copy product link','商品連結':'Product link',
"商品內容：ESA 太空裝皮卡丘，六國背景。\n單隻價格：NT$ 80\n六國各一套組價格：NT$ 450":"Contents: Astronaut Pikachu with six ESA Location Backgrounds.\nSingle Pokémon: NT$ 80\nSet of six, one from each country: NT$ 450",
"商品內容：2025 大阪萬博背景，皮卡丘、小火龍、傑尼龜、妙蛙種子。\n小火龍單隻價格：NT$ 200\n皮卡丘、傑尼龜、妙蛙種子單隻價格：NT$ 150\n四隻各一套組價格：NT$ 500":"Contents: EXPO 2025 Osaka backgrounds for Pikachu, Charmander, Squirtle and Bulbasaur.\nCharmander: NT$ 200 each\nPikachu, Squirtle or Bulbasaur: NT$ 150 each\nSet of four, one of each Pokémon: NT$ 500",

"單區：NT$ 100\n四款一套：NT$ 300\n\n爆炸頭髮色對照：\n馬來西亞・吉隆坡：藍綠色\n台灣・台北：粉紅色\n新加坡：藍色\n菲律賓・馬尼拉：紅色\n\n以上為四款爆炸頭髮色，各款附對應地區背景。泰國曼谷橘色款另列為即將推出，不包含在本四色套組。":"Single region: NT$ 100\nSet of four: NT$ 300\n\nAfro hair colors:\nKuala Lumpur, Malaysia: Turquoise\nTaipei, Taiwan: Pink\nSingapore: Blue\nManila, Philippines: Red\n\nThese are the four afro hair colors, each with its corresponding Location Background. The orange Bangkok, Thailand variant is listed separately as Coming soon and is not included in this four-color set.",
"泰國・曼谷：橘色爆炸頭皮卡丘。\nPokéXciting! 曼谷活動預定於 2027/02/13–02/14 舉行。\n此款獨立預告，不包含在現有四色套組。":"Bangkok, Thailand: Orange Afro Pikachu.\nThe PokéXciting! Bangkok event is scheduled for February 13–14, 2027.\nThis is a separate preview and is not included in the existing four-color set.",

'從喜歡的款式開始，收藏你的下一段旅程。':'Find a favorite. Start your next collection.',
'探索背景圖鑑 ↗':'Explore backgrounds ↗',
'挑選商品，加入購物車後透過 LINE 確認。':'Choose your favorites, add them to your cart, then confirm on LINE.',

'背景收藏圖鑑 ↗':'Background collection ↗',
'官方 LINE ↗':'Official LINE ↗','尋找你的下一隻收藏。':'Find your next collectible.',
'瀏覽商品、把想要的放進購物車，再透過 LINE 與我確認供貨和交付方式。':'Browse the collection, add what you want to your cart, then contact me on LINE to confirm availability and delivery.',
'商品供應、最終價格與交付時間，以私訊確認為準。':'Availability, final prices and delivery times are confirmed by private message.',
'搜尋寶可夢、英文名稱、圖鑑編號或分類':'Search Chinese or English names, Pokédex numbers or categories',
'搜尋':'Search','搜尋商品':'Search products','首頁':'Home','背景圖鑑':'Backgrounds','世界地圖':'World map','會員':'Account','會員登入':'Sign in','會員登入／我的訂單':'Sign in / My orders','按城市找歷年活動與限定背景。':'Find past events and location backgrounds by city.','探索世界地圖':'Explore the world map','色違與限定背景，':'Shiny & limited backgrounds, ','一次找齊':'all in one place','活動快訊與限定背景，看進行中活動':'Events & limited backgrounds — see what is on now','九大地區':'Nine regions','點選地區瀏覽完整原圖':'Tap a region to view the full artwork','正在載入活動…':'Loading events…','主要導覽':'Main navigation','快速搜尋商品':'Quick product search','活動快訊':'Event updates','清除':'Clear','商品排序':'Sort products','推薦排序':'Recommended','最新上架':'Newest listings','價格由低至高':'Price: low to high','價格由高至低':'Price: high to low','名稱排序':'Name','商品分類':'Categories','商品目錄':'Collection','正在載入商品…':'Loading products…',
'放進購物車不代表訂單成立，也不保留庫存。沒有走自助結帳的話，請複製購物清單到官方 LINE 確認供貨後再付款。':'Adding items to your cart does not place an order or reserve stock. If you do not use self-checkout, copy your cart list to official LINE and confirm availability before paying.',
'聯絡 Wu Jacky':'Contact Wu Jacky','匿名統計':'Anonymous analytics','停用匿名統計':'Disable anonymous analytics','啟用匿名統計':'Enable anonymous analytics','匿名統計已停用':'Anonymous analytics disabled','匿名統計已啟用':'Anonymous analytics enabled','已依瀏覽器隱私設定停用':'Disabled by your browser privacy settings','此瀏覽器無法使用匿名統計':'Analytics unavailable in this browser','匿名統計暫時無法送達':'Analytics temporarily unavailable',
'登入會員打開結帳頁時，我們會暫時記錄你的結帳步驟和最後動作時間，方便店家避免在你結帳時更改價格或收款資料；離開或完成下單就移除，沒有收到離開通知時，約 5 分鐘後不再顯示，並於之後自動刪除，不保留歷史紀錄。':"When a signed-in member opens checkout, we temporarily record the checkout step and the time of the last action, so the shop can avoid changing prices or payment details while you check out. The record is removed when you leave or place the order. If we receive no sign that you left, it stops being shown after about 5 minutes and is deleted automatically later. No history is kept.",
'我們也會用匿名統計估算最近 5 分鐘約有多少人在逛，不會知道是誰，停用匿名統計後就不會計入。':"We also use anonymous analytics to estimate how many people were browsing in the last 5 minutes. We cannot tell who they are, and you are not counted if you disable anonymous analytics.",
'匿名統計只累計瀏覽與清單操作，保留 30 天；不記錄姓名、聯絡資料、完整 IP 或搜尋文字，並遵守瀏覽器隱私設定。':'Anonymous analytics count views and list actions for 30 days. Names, contact details, full IP addresses and search text are not recorded. Browser privacy settings are respected.',
'查看購物車':'View cart','關閉':'Close','減少數量':'Decrease quantity','增加數量':'Increase quantity','加入購物車':'Add to cart',
'購物車':'Cart','補充說明':'Additional notes','例如希望的交付方式、想確認的細節':'For example, preferred delivery method or questions',
'複製購物清單，貼到官方 LINE 與我確認。購物車尚未成立訂單。':'Copy your cart list and send it to me on official LINE. Your cart is not a confirmed order yet.',
'小計：':'Subtotal: ','前往自助結帳':'Proceed to checkout','商品件數超過單筆訂單上限，請先減少數量再結帳。':'Too many items for one order. Lower the quantity before checking out.','需登入會員，付款方式在下一步選擇。':'Sign-in required. Choose how to pay in the next step.','付款方式在下一步選擇。':'Choose how to pay in the next step.','想先問問題？用 LINE 詢問':'Questions first? Ask on LINE','需 LINE 確認，不能自助結帳':'Needs LINE confirmation; not available for checkout','複製購物清單':'Copy cart list','可長按全選並複製':'Press and hold to select and copy','全選文字':'Select all','前往官方 LINE ↗':'Open official LINE ↗','清空購物車':'Clear cart',
'孵蛋':'Egg hatching','色違':'Shiny','背景':'Background','傳說':'Legendary','裝扮':'Costume','超極巨化/極巨化':'Gigantamax / Dynamax','皮卡丘':'Pikachu','水墨色背系列':'Ink background series','三隊伍隊長色背系列':'Team leader background series','最近新庫存':'Recent arrivals','即將推出商品（待活動開始）':'Coming soon','LV.1 一等色':'Lv.1 Shiny','XXL/XXS 特殊尺寸':'XXL/XXS size','大師球':'Master Ball','神獸/傳說/究極異獸':'Legendary / Mythical / Ultra Beasts',
'可供貨':'Available','庫存偏低':'Low stock','已售罄':'Sold out','供貨待確認':'Availability to confirm','即將推出':'Coming soon','庫存待確認':'Stock to confirm',
'請洽詢':'Ask for price','背景示意圖':'Sample image','更多分類':'More categories','收合分類':'Fewer categories','也可以把關鍵字用空格分開搜尋，例如「櫻花 四季鹿」。':'Tip: separate words with a space, e.g. “cherry Deerling”.','商品圖片整理中':'Image coming soon','全部':'All','沒有符合的商品':'No matching products','商品陸續整理中':'More products coming soon','試試其他名稱或分類。':'Try another name or category.','新商品會陸續上架，歡迎稍後回來查看。':'New products will be added. Please check back soon.','透過官方 LINE 詢問':'Ask on official LINE','查看商品':'View product','查看另一張商品圖片':'View another product image','移除':'Remove','已售罄，請確認能否補貨':'Sold out — please ask about restocking','購物車目前是空的，請先回賣場加入商品。':'Your cart is empty. Add items in the store first.','公開價格小計：':'Listed-price subtotal: ','（不含詢價商品）':' (excludes unpriced items)','確定清空購物車？':'Clear your cart?','已複製，可以貼到官方 LINE。':'Copied. You can paste it into LINE.','請在文字框長按全選後複製。':'Press and hold in the text box to select and copy.','商品資料暫時無法載入，請稍後重試。':'Products could not be loaded. Please try again.','重新載入':'Retry',
'小火龍1/200\\n皮卡丘、傑尼龜、妙蛙種子1/150\\n四隻各一套500':'Charmander: NT$200 each\nPikachu, Squirtle or Bulbasaur: NT$150 each\nOne of each (4 total): NT$500'
};
export const t=(text,lang=getLocale())=>tr(text,labels[text]??text,lang);
export const productName=(p,lang=getLocale())=>lang==='zh'?p.name:(p.name_en?.trim()||p.name);
export const productDescription=(p,lang=getLocale())=>lang==='zh'?p.description:(p.description_en||labels[p.description]||labels[String(p.description??'').replaceAll('\n','\\n')]||p.description);

export function bindStaticTranslations(root=document,{pageTitle='商品目錄'}={}){
 const texts=[],attrs=[];
 const walker=document.createTreeWalker(root.body,NodeFilter.SHOW_TEXT);
 const translatable=key=>Object.hasOwn(labels,key)||translatedLabel(key,'ja')!==undefined;
 while(walker.nextNode()){
  const node=walker.currentNode,key=node.textContent.trim();
  if(translatable(key)&&!['STYLE','SCRIPT'].includes(node.parentElement.tagName))texts.push([node,node.textContent,key]);
 }
 root.querySelectorAll('[placeholder],[aria-label],[data-contact-label]').forEach(node=>{
  for(const attr of ['placeholder','aria-label','data-contact-label']){
   const value=node.getAttribute(attr);
   if(translatable(value))attrs.push([node,attr,value]);
  }
 });
 return ()=>{
  root.documentElement.lang=localeTag();
  root.title='Wu Jacky Pokémon GO'+(getLocale()==='zh'?'｜':' | ')+t(pageTitle);
  for(const [node,original,key] of texts)node.textContent=original.replace(key,()=>t(key));
  for(const [node,attr,value] of attrs)node.setAttribute(attr,t(value));
 };
}
