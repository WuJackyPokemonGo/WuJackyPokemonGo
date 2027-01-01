import {SUPABASE_URL,SUPABASE_PUBLISHABLE_KEY} from './site-config.mjs';
import {bundleDelivery} from './bundle-info.mjs';
export const CHECKOUT_ENDPOINT=SUPABASE_URL+'/functions/v1/self-checkout';
// Taiwan methods can be used for self checkout once the owner fills in their details.
export const TAIWAN_METHODS=[['bank','轉帳／匯款','Bank transfer (TWD)'],['cardless','無卡存款','Cardless deposit'],['cardless2','無卡存款','Cardless deposit'],['p8591','8591 台灣區','8591 (Taiwan)'],['linepay','LINE Pay','LINE Pay']];
// Listed so buyers know they exist, but they always go to a person on official LINE.
// 海外付款依幣種分組（Jacky 12/06）：都要先聯繫，不能自助下單；eBay、USDT、加密貨幣已不收。
export const CURRENCY_GROUPS=[
 ['hkd','🇭🇰 港幣（HKD）','🇭🇰 Hong Kong dollar (HKD)',[['alipay_hk','Alipay（香港）','Alipay (HK)'],['payme','PayMe','PayMe'],['fps','轉數快（FPS）','FPS']]],
 ['cny','🇨🇳 人民幣（CNY）','🇨🇳 Chinese yuan (CNY)',[['alipay_cn','支付寶','Alipay (China)'],['wechat','微信支付','WeChat Pay']]],
 ['myr','🇲🇾 令吉（MYR）','🇲🇾 Malaysian ringgit (MYR)',[['tng','TNG','Touch ’n Go']]],
 ['usd','🇺🇸 美元（USD）','🇺🇸 US dollar (USD)',[['paypal','PayPal','PayPal'],['wise','Wise','Wise'],['binance','Binance','Binance']]]];
export const OTHER_METHODS=CURRENCY_GROUPS.flatMap(([,,,methods])=>methods);
// 海外幣種直接送單（Jacky 12/07）：後台開啟後這些方式也會出現在 config.payment_methods，可以直接送出；沒開就照舊「請先聯繫」。
// 流程比照 8591：保留庫存，Wu Jacky 12 小時內透過 LINE 聯繫報價，按「已聯繫」後保留 24 小時；客人不用回報付款。
export const isOverseas=v=>OTHER_METHODS.some(m=>m[0]===v);
// B-PAY-ROUTE（12/17）：三種付款路線分開說，購買須知與最後確認共用同一份文字，避免兩邊說法不同。
// 只用已公開的規則（8591 與海外 12 小時內開賣場／報價、之後保留 24 小時）；站內付款的期限讀結帳設定（order-rules.mjs 的 routeLines）。
// 逾期入帳、重複付款、平台保管與撥款、退款方式等尚待 Jacky 決策，這裡不寫。
export const PAY_ROUTES={
 taiwan:{title:['新台幣・站內付款（轉帳、無卡存款、LINE Pay）','TWD · pay on this site (bank transfer, cardless deposit, LINE Pay)'],
  lines:[['在哪裡付：只依你的私人訂單頁顯示的收款資訊付款。','Where: only to the payment details on your private order page.'],
   ['期限：請在訂單頁顯示的付款期限內付清（以實際入帳時間為準），並在回報期限前回報付款。','Deadline: pay in full by the deadline shown on your order page (the time the money arrives counts) and report it by the report deadline.'],
   ['之後：Wu Jacky 核對收款後，透過官方 LINE 交付。','Then: once Wu Jacky confirms the payment, delivery is through official LINE.']]},
 p8591:{title:['8591（台灣區、香港區）','8591 (Taiwan or Hong Kong)'],
  lines:[['在哪裡付：Wu Jacky 會在 12 小時內於 8591 開立你的專屬賣場，請在該賣場完成購買；金額含 8591 手續費，以結帳頁與訂單頁顯示為準。','Where: Wu Jacky opens a private 8591 listing for you within 12 hours; buy there. The amount includes the 8591 fee, as shown at checkout and on your order page.'],
   ['期限：賣場開立後保留 24 小時。','Deadline: the listing is held for 24 hours after it opens.'],
   ['不需要在網站回報付款，也不要另外轉帳。','No payment report on this site is needed; do not pay any other way.']]},
 overseas:{title:['海外付款（港幣、人民幣、令吉、美元）','Overseas payment (HKD, CNY, MYR, USD)'],
  lines:[['在哪裡付：Wu Jacky 會在 12 小時內透過官方 LINE 報價並告知付款方式；網站上的新台幣金額只供參考。','Where: Wu Jacky sends a quote and how to pay on official LINE within 12 hours; the NT$ amount on the site is only a reference.'],
   ['期限：報價後保留 24 小時，逾時未付款會自動取消。','Deadline: the order is held for 24 hours after the quote; unpaid orders are cancelled automatically.'],
   ['付款截圖傳到官方 LINE，不需要在網站回報。','Send the payment screenshot on official LINE; no report on this site is needed.']]}};
export function payRoute(method){return method==='p8591'||method==='p8591_hk'?'p8591':isOverseas(method)?'overseas':['bank','cardless','cardless2','linepay'].includes(method)?'taiwan':null}
const CURRENCY_NAME={hkd:['港幣','HKD'],cny:['人民幣','CNY'],myr:['令吉','MYR'],usd:['美元','USD']};
export function overseasCurrency(v){const g=CURRENCY_GROUPS.find(([,,,list])=>list.some(m=>m[0]===v));return g?CURRENCY_NAME[g[0]]:['外幣','foreign currency']}
export function overseasPlaced(v){const [zh,en]=overseasCurrency(v);
 return [`已收到訂單！Wu Jacky 會在 12 小時內透過 LINE 聯繫你，告知${zh}的應付金額與付款方式。聯繫後保留 24 小時，逾時未付款會自動取消。`,
  `Order received! Wu Jacky will contact you on LINE within 12 hours with the amount to pay in ${en} and how to pay. After that the order is held for 24 hours; unpaid orders are cancelled automatically.`]}
// 按「已聯繫」後給客人的 LINE 報價訊息（中英），金額由 Jacky 填；沒填先留「＿＿」。until 為保留期限（ISO）。
const CURRENCY_CODE={hkd:'HKD',cny:'CNY',myr:'MYR',usd:'USD'};
export function overseasLineMessage(code,method,until,amount=''){
 const g=CURRENCY_GROUPS.find(([,,,list])=>list.some(m=>m[0]===method)),cur=g?CURRENCY_CODE[g[0]]:'',m=OTHER_METHODS.find(m=>m[0]===method)||[method,method,method];
 const a=String(amount??'').trim()||'＿＿',t=taipeiShort(until);
 return [`您好！訂單 ${code} 報價如下：\n應付金額：${cur} ${a}\n付款方式：${m[1]}\n請於 ${t}（台灣時間）前付款，付款後傳截圖給我，逾時訂單會自動取消。謝謝！`,
  `Hi! Here is the quote for order ${code}:\nAmount to pay: ${cur} ${a}\nPayment method: ${m[2]}\nPlease pay by ${t} (Taiwan time) and send me a screenshot. Unpaid orders are cancelled automatically after that. Thank you!`]}
export const OVERSEAS_REFERENCE=['頁面金額為新台幣參考價，實際以 Wu Jacky 報價為準。','Prices on this page are NT$ references; the amount Wu Jacky quotes is final.'];
// Status of an unpaid overseas order, or null when another status applies.
export function overseasStatus(o){
 if(!isOverseas(o?.payment_method)||!o.overseas||o.auto_cancelled||o.received>0||!['pending_review','awaiting_payment'].includes(o.status))return null;
 if(o.overseas.contacted_at&&o.hold_until){const t=taipeiShort(o.hold_until);return [`已聯繫・請依報價付款（保留至 ${t}）`,`Contacted · pay the quoted amount (held until ${t})`]}
 return ['待 Wu Jacky 聯繫報價（12 小時內，透過 LINE）','Waiting for Wu Jacky to contact you on LINE (within 12 hours)'];
}
// 8591 分台灣區、香港區（Jacky 12/06）：兩區會員編號可能同號，訂單一律記區別；流程、手續費相同。
// 畫面上香港區是港幣組裡的一個按鈕（p8591_hk），送到伺服器時仍是 payment_method 'p8591'＋p8591_region 'hk'。舊訂單沒有區別＝台灣區。
export const P8591_HK=['p8591_hk','8591 香港區','8591 (Hong Kong)'];
export const is8591Choice=v=>v==='p8591'||v==='p8591_hk';
export const p8591Region=o=>o?.p8591?.region==='hk'?'hk':'tw';
export const P8591_REGION_NAME={tw:['台灣區','Taiwan'],hk:['香港區','Hong Kong']};
export function orderMethodName(method,region='tw'){if(method==='p8591'||method==='p8591_hk'){const hk=method==='p8591_hk'||region==='hk';return hk?['8591 香港區','8591 (Hong Kong)']:['8591 台灣區','8591 (Taiwan)']}
 const m=TAIWAN_METHODS.find(m=>m[0]===method)||OTHER_METHODS.find(m=>m[0]===method);if(!m)return [method||'',method||''];
 // 海外方式帶幣種（12/07），跟後台、Discord 一致：港幣 PayMe／PayMe (HKD)。
 if(OTHER_METHODS.includes(m)){const [zh,en]=overseasCurrency(method);return [`${zh} ${m[1]}`,`${m[2]} (${en})`]}return [m[1],m[2]]}
// Error texts per language; never glued together as "中文 / English".
export const CHECKOUT_ERRORS={
 closed:['目前暫停自助下單，請先透過官方 LINE 洽購。','Self-service checkout is paused. Please contact us on official LINE.'],
 // 讀不到結帳設定或商品資料（不是店家關閉）：不要說「暫停」（Jacky 12/14）。
 load_failed:['結帳資料暫時載入失敗，請重新整理頁面再試；也可以透過官方 LINE 洽購。','Checkout could not load right now. Please refresh the page and try again, or contact us on official LINE.'],
 price_changed:['價格已更新，請重新整理後再確認。','Prices changed. Refresh and check your order again.'],
 terms_changed:['條款已更新，請重新閱讀並勾選同意。','The terms were updated. Please read and accept them again.'],
 not_found:['找不到訂單，請核對完整查詢碼。','Order not found. Check the full lookup code.'],
 captcha_failed:['驗證失敗，請重新驗證。','Verification failed. Please verify again.'],
 captcha_required:['請先完成驗證。','Please complete the verification first.'],
 rate_limited:['目前無法完成這個操作：可能有未付款或已回報、等待核對的訂單，或近期多次逾時沒有回報付款，或操作太頻繁。未付款的請先完成付款；已回報的請等本店核對。如果都不是，可能是和其他客人用了同一個網路（例如家人、公司或公共 Wi-Fi），請透過官方 LINE 聯繫我們。',"We can't complete this right now: there may be an order that is unpaid or whose reported payment we have not confirmed yet, several recent orders with no payment report in time, or too many attempts. If it is unpaid, please pay first; if you have reported it, please wait for us to confirm. If none of these apply, you may be sharing a network with another customer (for example family, work or public Wi-Fi); please contact us on official LINE."],
 conflict:['資料與上次送出的不同，請用原查詢碼確認訂單。','This differs from what you sent before. Check your original order with its lookup code.'],
 login_required:['請先登入或註冊會員再下單。','Please sign in or sign up before ordering.'],
 session_expired:['登入已過期，請重新登入。','Your session has expired. Please sign in again.'],
 // 會員下單前先確認登入還有效、而且是同一個帳號；不符合就不送出。
 signin_again:['登入已失效，這次沒有送出。請重新登入同一個帳號，再回到結帳頁確認。','Your sign-in has expired, so nothing was sent. Sign in to the same account again, then return to checkout.'],
 other_account:['這筆待確認的訂單是用另一個帳號送出的，這次沒有送出。請改用原本的帳號登入。','The order waiting for confirmation was placed from another account, so nothing was sent. Sign in to that account instead.'],
 // 舊紀錄查過了，那張訂單沒有成立，也不知道是誰送的：不替客人重送。
 not_placed:['剛才那張訂單沒有成立，這次也沒有重送。會員請先登入再下單；訪客請核對內容後再按一次「確認下單」。','That order was not placed, and nothing was sent again. If you are a member, sign in before ordering; otherwise check the details and place the order again.'],
 signin_unreachable:['暫時連不上登入服務，這次沒有送出，你也沒有被登出。請稍後再試。','We could not reach the sign-in service, so nothing was sent. You are still signed in; please try again shortly.'],
 member_missing:['找不到會員資料，請聯絡官方 LINE。','Member profile not found. Please contact official LINE.'],
 password_change_required:['請先到會員頁設定新密碼。','Please set a new password on your account page first.'],
 p8591_member:['8591 會員編號只能填數字（No. 後面的數字）。','The 8591 member number must be digits only (the number after "No.").'],
 p8591_no_report:['8591 訂單請直接在 8591 專屬賣場完成購買，不需要回報付款。','8591 orders are paid on your 8591 private listing; no payment report is needed.'],
 method_unavailable:['這個付款方式目前不開放自助下單，請改選其他方式或聯絡官方 LINE。','This payment method is not available for self checkout. Choose another or contact official LINE.'],
 report_time_future:['付款時間不能晚於現在，請填實際完成付款的時間（台灣時間）。','The payment time cannot be in the future. Enter when you actually paid (Taiwan time).'],
 report_time_before_order:['付款時間不能早於下單時間，請核對轉帳明細上的時間。','The payment time cannot be before the order. Check the time on your receipt.'],
 proof_required:['請附上 1–3 張付款截圖。無法上傳時請直接用 LINE 傳截圖給我們，並附上訂單編號。','Attach 1–3 payment screenshots. If you cannot upload, send the screenshots to us on LINE with your order number.'],
 proof_invalid:['這張圖無法使用。請改傳螢幕截圖，或 JPG、PNG、WebP，然後再選一次。無法上傳時請直接用 LINE 傳截圖給我們。','This image cannot be used. Upload a screenshot, or a JPG, PNG or WebP, then choose the file again. If you cannot upload, send the screenshots to us on LINE.'],
 proof_heic:['這是 HEIC 照片，這個瀏覽器讀不到。請改傳螢幕截圖，或先轉成 JPG 再選一次。無法上傳時請直接用 LINE 傳截圖給我們。','This is a HEIC photo this browser cannot read. Upload a screenshot, or convert it to JPG and choose the file again. If you cannot upload, send the screenshots to us on LINE.'],
 proof_too_large:['截圖太大。請改傳較小的圖或螢幕截圖，然後再選一次。無法上傳時請直接用 LINE 傳截圖給我們。','This image is too large. Upload a smaller image or a screenshot, then choose the file again. If you cannot upload, send the screenshots to us on LINE.'],
 proof_empty:['這個檔案是空的，或沒有取得照片權限。請重新截圖或再選一次。無法上傳時請直接用 LINE 傳截圖給我們。','This file is empty, or photo access was denied. Take the screenshot again or choose the photo again. If you cannot upload, send the screenshots to us on LINE.'],
 proof_picker:['沒有選到截圖。若相簿權限被拒，或這個瀏覽器打不開選檔，請改用 Safari 或 Chrome 再開一次。無法上傳時請直接用 LINE 傳截圖給我們，並附上訂單編號。','No screenshot was selected. If photo access was denied, or this browser cannot open the file picker, try again in Safari or Chrome. If you cannot upload, send the screenshots to us on LINE with your order number.'],
 check_order:['請檢查庫存、付款期限與填寫內容。','Check stock, the payment deadline and what you entered.'],
 connection:['連線結果未確認，請保留查詢碼並重試原訂單。','Connection interrupted. Keep your lookup code and retry the same order.'],
 unknown:['暫時無法確認結果，請稍後重試原操作。','Unable to confirm. Please retry the same action later.'],
 invalid_code:['查詢碼格式不正確。','Invalid lookup code.'],
 contact:['請填寫 LINE ID、LINE 名稱與 Email。','Please enter your LINE ID, LINE name and email.'],
 email:['Email 格式不正確。','The email address is not valid.'],
 terms:['請閱讀並勾選同意條款。','Please read and accept the terms.'],
 method:['請選擇台灣的付款方式。','Please choose a Taiwan payment method.'],
 cart:['請確認購物清單。','Please check your cart.'],
 items:['部分商品需先詢價或庫存不足。','Some items need a quote first or are out of stock.'],
 pending_unreadable:['待確認的下單紀錄無法讀取，請先核對訂單。','Unable to read the pending order. Check your order first.']
};
// 8591 and LINE Pay wording, Chinese and English (Jacky reviews the English).
export const P8591_PLACED=['已收到訂單！Wu Jacky 會在 12 小時內於 8591 開立您的專屬賣場，開立後保留 24 小時，請於期限內在 8591 完成購買。','Order received! Wu Jacky will open a private listing for you on 8591 within 12 hours. It will be held for 24 hours after it opens; please complete your purchase on 8591 before then.'];
// 付款回報要提供的東西（只有轉帳／匯款要帳號末五碼；無卡存款沒有帳號、LINE Pay 不是銀行帳號）。
const SLIP_TIME=['請填 ATM 交易明細表上的時間（台灣時間，24 小時制）。','Use the time on your ATM slip (Taiwan time, 24-hour clock).'];
export const REPORT_NEEDS={
 bank:{lastFive:true,time:['請填轉帳明細上的時間（台灣時間，24 小時制）。','Use the time on your transfer receipt (Taiwan time, 24-hour clock).'],proof:['請上傳轉帳完成畫面截圖。','Upload a screenshot of the completed transfer.']},
 cardless:{lastFive:false,time:SLIP_TIME,proof:['請上傳存款收據或 ATM 交易明細照片。','Upload a photo of the deposit receipt or ATM slip.']},
 cardless2:{lastFive:false,time:SLIP_TIME,proof:['請上傳存款收據或 ATM 交易明細照片。','Upload a photo of the deposit receipt or ATM slip.']},
 linepay:{lastFive:false,time:['請填 LINE Pay 付款完成的時間（台灣時間，24 小時制）。','Use the time the LINE Pay payment was completed (Taiwan time, 24-hour clock).'],proof:['請上傳 2 張：轉帳聊天室截圖、您的 LINE 個人檔案主頁截圖（核對用）。','Upload 2 screenshots: the chat showing the transfer, and your LINE profile page (for verification).']}};
export const P8591_MEMBER_PATTERN=/^[0-9]{1,12}$/;
// LINE Pay 說明（Jacky 12/07 指定順序與字樣）：LINE ID、應付金額、名稱，再提醒要上傳哪兩張截圖。
// 轉帳／無卡存款的步驟文字：銀行名稱＋代碼放在同一行第一步，客人一眼看到要轉哪家。
export const BANK_TEXT={
 bank:{where:b=>[`轉帳到${b||'以下'}帳戶`,`Transfer to this ${bankEnglish(b)||'bank'} account`],amount:['轉帳金額','Amount to transfer'],report:['付款後在下方回報','Then report below'],proof:[['上傳轉帳完成畫面截圖','A screenshot of the completed transfer'],['填寫您的付款帳號末五碼','The last 5 digits of your account']]},
 cardless:{where:b=>[`帶現金到${b||'指定銀行'}的 ATM 存款`,`Deposit cash at a ${bankEnglish(b)||'listed bank'} ATM`],amount:['存入金額','Amount to deposit'],report:['付款後在下方回報','Then report below'],proof:[['記得拿 ATM 交易明細表，拍照上傳','Take the ATM slip, then photograph and upload it']]}};
// 無卡存款的說明。只寫銀行官網查得到的：
// 中國信託（2026-12-29 查）service.ctbcbank.com/FAQ/Page01?kmid=13548：「無卡交易」→「中信帳號 無卡存款」→ 自行輸入帳號；只能存入中信帳號；每日 3 萬元。
// 國泰世華（2026-12-29 查）官網常見問題 ATM：不用插卡，輸入帳號；其他銀行的 ATM 存不進來；存入帳戶每日 3 萬元。按鈕文字沒查到，所以不寫。
const CARDLESS_LIMIT=30000,limited=b=>['中信','國泰'].includes(bankShort(b));
export const overCardlessLimit=(amount,b)=>limited(b)&&amount>CARDLESS_LIMIT;
export function cardlessGuide(b){const name=b||'這家銀行',en=bankEnglish(b)||'this bank',ctbc=bankShort(b)==='中信';
 return {how:ctbc?['不用插卡。在 ATM 按「無卡交易」→「中信帳號 無卡存款」，再輸入下面的帳號。','No card needed. On the ATM choose 「無卡交易」 → 「中信帳號 無卡存款」, then enter the account number below.']
   :['不用插卡。在 ATM 用現金存款功能，輸入下面的帳號。','No card needed. Use the cash deposit function on the ATM and enter the account number below.'],
  only:[`請找有存款功能的${name} ATM，不要用其他銀行的 ATM。`,`Find a ${en} ATM that accepts deposits; do not use another bank's ATM.`],
  help:[[`確認這台是${name}的 ATM，選的是無卡存款，不是轉帳或跨行存款。`,`Check that this is a ${en} ATM and that you chose cardless deposit, not a transfer or an interbank deposit.`],
   ['帳號一個數字一個數字核對後再輸入一次，數字中間不用空格。','Check the account number digit by digit and enter it again, without spaces.'],
   ['還是不行就先拿回現金，把錯誤畫面拍下來，在付款期限前聯絡官方 LINE。','If it still fails, take your cash back, photograph the error screen and contact official LINE before the payment deadline.'],
   [`現金被機器收走卻沒有完成：留著交易明細表，馬上聯絡${name}，也告訴官方 LINE。`,`If the machine kept your cash but did not finish: keep the slip, contact ${en} right away and tell our official LINE.`]]}}
export const CARDLESS_HELP=['ATM 顯示錯誤，或存不進去？','ATM shows an error or will not take the deposit?'];
// 金額提醒：一般 ATM 只收鈔票，有零頭就付不了剛好的金額；超過銀行每日上限也存不進去。回傳要先提醒的那一句，沒有就 null。
// placed：已經下單，付款方式不能在網頁上改，所以請客人先聯絡。
export function cardlessAmountWarning(amount,b,placed=false){if(!(amount>0))return null;const [z,e]=placed?['請先不要存款，聯絡官方 LINE 處理。','Do not deposit yet; contact official LINE first.']:['請改用其他付款方式，或先聯絡官方 LINE。','Choose another payment method or contact official LINE first.'];
 if(overCardlessLimit(amount,b))return [`這筆金額超過銀行無卡存款每天 3 萬元的上限。${z}`,`This is over the bank's NT$ 30,000 daily limit for cardless deposits. ${e}`];
 if(amount%100)return [`一般 ATM 只收鈔票，這筆金額有零頭，沒辦法剛好存進去。${z}`,`Most ATMs take banknotes only, so this exact amount cannot be deposited. ${e}`];
 return null}
// 購物餘額怎麼扣：和資料庫 private.credit_plan 同一個算法；真正的金額由伺服器算，這裡只拿來顯示和比對。
// 轉帳、LINE Pay、8591 至少留 1 元；海外不扣；無卡存款只扣到剛好整百且大於 0，扣不到就不扣，有零頭時要存到整百（deposit、extra）。
export function creditPlan(method,subtotal,balance){const before=Number(subtotal),have=Math.max(0,Number(balance)||0);if(!Number.isSafeInteger(before)||before<1)return null;
 const cash=['cardless','cardless2'].includes(method),odd=before%100;let used=0;
 if(cash){const top=Math.min(have,before-100);if(top>=odd)used=odd+Math.floor((top-odd)/100)*100}else if(!OTHER_METHODS.some(([id])=>id===method))used=Math.min(have,before-1);
 const payable=before-used;return {before,used,payable,...(cash&&payable%100?{deposit:payable+100-payable%100,extra:100-payable%100}:{})}}
const ntd=v=>'NT$'+Number(v).toLocaleString('en-US');// 定稿文字的金額寫法：NT$585，中間不空格
// 每一段是 [中文, 英文, 日文]。規則（Jacky 12/31 15:49）：差額預設轉成購物餘額；要退現金請客人聯絡官方 LINE。名稱（15:51）：購物餘額／Store credit。
// ROUND_UP_VERSION 會存進訂單的同意紀錄，要等於資料庫 credit_consent_texts 目前那一版；改了 note、agree、rule、other 就要換新版本，並在資料庫新增同樣的文字。
export const ROUND_UP_VERSION='2026-12-31';
const CASH_BACK=['如需退還現金，請透過 LINE 官方帳號 @WuJacky 聯繫。','If you would like it back in cash, contact us on official LINE @WuJacky.','現金での返金をご希望の場合は、公式LINE @WuJacky までご連絡ください。'];
export const ROUND_UP_TEXT={
 note:(total,u)=>[`商品應付 ${ntd(total)}，請在 ATM 存入 ${ntd(u.deposit)}。確認收款後，多存的 ${ntd(u.extra)} 會轉成購物餘額。`,`Your total is ${ntd(total)}. Please deposit ${ntd(u.deposit)} at the ATM. Once we confirm payment, the extra ${ntd(u.extra)} becomes store credit.`,`お支払い金額は ${ntd(total)} です。ATMで ${ntd(u.deposit)} を入金してください。入金確認後、差額の ${ntd(u.extra)} はストアクレジットになります。`],
 agree:u=>[`我同意將多存的 ${ntd(u.extra)} 轉成購物餘額。`,`I agree that the extra ${ntd(u.extra)} becomes store credit.`,`差額の ${ntd(u.extra)} をストアクレジットとして受け取ることに同意します。`],
 other:['若不同意，請改用其他付款方式。','If you don’t agree, please choose another payment method.','同意されない場合は、別のお支払い方法をお選びください。'],
 rule:['購物餘額沒有使用期限和最低消費，可以分次使用，在會員頁看得到。'+CASH_BACK[0],'Store credit has no expiry or minimum spend and can be used over several orders. You can see it on your member page. '+CASH_BACK[1],'ストアクレジットに有効期限や最低購入金額はなく、複数回に分けて利用できます。残高は会員ページで確認できます。'+CASH_BACK[2]],
 missing:['請先勾選同意，或改用其他付款方式。','Please tick the box to agree, or choose another payment method.','同意する場合はチェックを入れてください。同意されない場合は、別のお支払い方法をお選びください。'],
 confirm:u=>[`${nt(u.deposit)}（多存的 ${nt(u.deposit-u.payable)} 轉成購物餘額）`,`${nt(u.deposit)} (the extra ${nt(u.deposit-u.payable)} becomes store credit)`,`${nt(u.deposit)}（差額の ${nt(u.deposit-u.payable)} はストアクレジットになります）`],
 given:u=>[`多存的 ${ntd(u.extra)} 已加到購物餘額`,`The extra ${ntd(u.extra)} was added to your store credit`,`差額の ${ntd(u.extra)} をストアクレジットに加算しました`]};
export const CREDIT_TEXT={name:['購物餘額','Store credit','ストアクレジット'],
 kept:n=>[`購物餘額 ${ntd(n)} 這次沒有用到：無卡存款無法折抵到大於零的 NT$100 整數倍時，本次不使用餘額。未使用餘額保留至下次。`,`Your ${ntd(n)} store credit is not used this time: for cardless deposits, no credit is used when a positive multiple of NT$100 can’t be reached. Unused credit stays in your account.`,`今回は ${ntd(n)} のストアクレジットを使用していません。カードレス入金では、お支払額を0より大きい100台湾ドルの整数倍にできない場合、残高は使用しません。未使用分は次回以降に繰り越されます。`],
 unread:['購物餘額暫時讀不到，不是歸零。現在下單不會折抵；要使用餘額，請重新整理後再下單。','We could not load your store credit; it has not been reset. Orders placed now will not use it. To use it, refresh the page before ordering.','ストアクレジットを読み込めませんでした。残高がなくなったわけではありません。このまま注文すると充当されません。利用する場合は、ページを再読み込みしてから注文してください。'],
 how:['結帳時自動折抵，可以分次用，沒有使用期限和最低消費。每筆訂單至少須支付 NT$1。使用無卡存款時，在可用購物餘額範圍內，會自動折抵至最低可達且大於零的 NT$100 整數倍；若無法折抵至上述金額，本次不使用餘額，未使用餘額保留至下次。海外付款不自動折抵。店家補償的部分只能購物折抵；你多付的款項'+CASH_BACK[0],'Applied automatically at checkout. Use it over several orders; it has no expiry or minimum spend. At least NT$1 must remain payable per order. For cardless deposits, available store credit is applied to the greatest extent possible while leaving the lowest achievable positive multiple of NT$100 payable. If no such amount can be reached, no credit is used on this order. Unused credit stays in your account. Store credit is not automatically applied to overseas payments. Credit given by the shop is for purchases only. For money you overpaid: '+CASH_BACK[1],'購入時に自動で充当され、複数回に分けて利用できます。有効期限や最低購入金額はありません。各注文では最低NT$1のお支払いが必要です。カードレス入金の場合、利用可能なストアクレジットの範囲内で、お支払額が0より大きい、到達可能な最も低い100台湾ドルの整数倍になるまで最大限充当します。該当する金額まで充当できない場合、今回は残高を使用せず、未使用分は次回以降に繰り越されます。海外決済には自動適用しません。店舗による補償分は購入時の充当に限ります。お客様が多くお支払いになった分について、'+CASH_BACK[2]],
 balance:['目前餘額 ','Balance ','現在の残高 '],recent:['增減紀錄','Activity','増減履歴'],
 more:['看更早的紀錄','Show earlier activity','以前の履歴を表示'],moreFailed:['暫時讀不到更早的紀錄，請再按一次。','Earlier activity could not load. Please try again.','以前の履歴を読み込めませんでした。もう一度お試しください。'],
 failed:['暫時讀不到你的購物餘額，請按「重試」。餘額沒有歸零。','We could not load your store credit. It has not been reset. Please try again.','ストアクレジットを読み込めませんでした。残高がなくなったわけではありません。もう一度お試しください。'],retry:['重試','Try again','再試行']};
// 選付款方式時的提醒：下單後就開始算付款期限，先知道要去哪台 ATM。
export function cardlessChoice(b,hold){const [z,e]=hold||[];
 return [`要帶現金到${b||'指定銀行'}的 ATM 存款，不用插卡。${z?`下單後 ${z}內要付清，`:'下單後就開始計算付款期限，'}請確認來得及到 ATM 再送出訂單。`,`You need to deposit cash at a ${bankEnglish(b)||'listed bank'} ATM; no card needed. ${e?`Payment is due within ${e} of ordering, so`:'The payment deadline starts when you order, so'} make sure you can reach an ATM in time.`]}
// 轉帳、LINE Pay 付款沒成功時。
export const PAY_FAILED=['付款沒成功？先確認有沒有扣款，不要連續重付；有問題請在付款期限前聯絡官方 LINE。','Payment did not go through? Check whether you were charged before trying again, and contact official LINE before the payment deadline.'];
export const LINEPAY_TEXT={
 add:['加 LINE 好友','Add on LINE'],pay:['在聊天室用 LINE Pay 轉帳','Pay with LINE Pay in the chat'],proof:['上傳 2 張付款截圖','Upload 2 screenshots'],
 shots:[['轉帳聊天室截圖','The chat showing the transfer'],['您的 LINE 個人檔案主頁截圖（核對用）','Your LINE profile page (for verification)']],
 // 防詐騙（Jacky 12/14）：只依本頁顯示的收款 LINE ID 付款。
 fraud:['⚠️ 防詐騙：請只加本頁顯示的 LINE ID，並核對名稱相同再付款。任何人私訊提供其他 LINE Pay 帳號或要求改付款方式，都不要付款，請先向官方 LINE 確認。','⚠️ Avoid scams: add only the LINE ID shown on this page and check the name matches before paying. If anyone messages you another LINE Pay account or asks you to pay differently, do not pay; check with our official LINE first.'],
 warn:['📌 這個 LINE 只負責收款，不回覆訊息；訂單或其他問題，請找官方 LINE 🙏','📌 This LINE account only receives payments and does not reply to messages. For orders or anything else, please contact our official LINE 🙏']};
export function linepayNotice(lp){const name=lp?.linepay_name||'';return [`名稱：${name}`,`Name: ${name}`]}
// MM/DD HH:mm in Taiwan time, 24-hour clock.
export function taipeiShort(iso){const p=Object.fromEntries(new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Taipei',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(new Date(iso)).map(x=>[x.type,x.value]));return `${p.month}/${p.day} ${p.hour}:${p.minute}`}
const OPEN_STATES=['pending_review','awaiting_payment'];
// Status of an unpaid 8591 order, or null when another status applies.
export function p8591Status(o){
 if(o?.payment_method!=='p8591'||!o.p8591||o.auto_cancelled||o.received>0||!OPEN_STATES.includes(o.status))return null;
 if(o.p8591.store_until){const t=taipeiShort(o.p8591.store_until);return [`已開專屬賣場（保留至 ${t}）`,`8591 listing opened (held until ${t})`]}
 return ['待開賣場（12 小時內於 8591 開立）','Waiting for your 8591 listing (opened within 12 hours)'];
}
// 8591 listing price, as the official 8591 fee calculator gives it; the buyer pays the fee.
// P = max(S + minFee, floor(S / (1 - r))); fee = P - S. Integer basis points, same as the server.
export function p8591Amounts(subtotal,feePercent=6,minFee=6){const bp=Math.round(Number(feePercent)*100),min=Number(minFee);
 if(!Number.isSafeInteger(subtotal)||subtotal<1||bp<0||bp>=3000||!Number.isSafeInteger(min)||min<0)return null;
 const p=Math.max(subtotal+min,Math.floor(subtotal*10000/(10000-bp)));return {fee_percent:Number(feePercent),min_fee:min,subtotal,fee:p-subtotal,payable:p}}
const nt=v=>'NT$ '+Number(v).toLocaleString('en-US');
// Three lines: product subtotal, 8591 fee, amount to pay on 8591.
export function p8591AmountLines(a){if(!a||a.payable==null)return [[],[]];const pct=`${Number(a.fee_percent)}%`,min=nt(a.min_fee??6);
 return [[`商品小計：${nt(a.subtotal)}`,`8591 手續費（${pct}，最低 ${min}，由買家負擔）：${nt(a.fee)}`,`8591 應付金額：${nt(a.payable)}`],[`Product subtotal: ${nt(a.subtotal)}`,`8591 fee (${pct}, min. ${min}, paid by the buyer): ${nt(a.fee)}`,`Amount to pay on 8591: ${nt(a.payable)}`]]}
export function p8591PayableSentence(a){return [`8591 應付金額：${nt(a.payable)}（商品小計 ${nt(a.subtotal)}＋8591 手續費 ${nt(a.fee)}）`,`Amount to pay on 8591: ${nt(a.payable)} (product subtotal ${nt(a.subtotal)} + 8591 fee ${nt(a.fee)})`]}
// Active 8591 member numbers have 6-7 digits; anything else is allowed after the buyer confirms.
export function p8591DigitsWarning(member){const n=String(member??'').length;if(n>=6&&n<=7)return null;
 return [`這個編號是 ${n} 位數，一般 8591 會員編號是 6–7 位數，請確認是否正確`,`This number has ${n} digits. 8591 member numbers usually have 6–7 digits. Please double-check it.`]}
export const p8591DigitsUnusual=member=>!!member&&p8591DigitsWarning(member)!==null;
// LINE message the owner copies and sends after opening the 8591 listing.
export function p8591LineMessage(code,until,a,region='tw'){const t=taipeiShort(until),[rz,re]=P8591_REGION_NAME[region==='hk'?'hk':'tw'];
 return [`您好，您的訂單 ${code} 已在 8591 ${rz}開立專屬賣場，應付金額 ${nt(a.payable)}（商品小計 ${nt(a.subtotal)}＋8591 手續費 ${nt(a.fee)}），請於 ${t} 前完成購買，謝謝！`,`Hello, your order ${code} now has a private listing on 8591 (${re}). Amount to pay: ${nt(a.payable)} (product subtotal ${nt(a.subtotal)} + 8591 fee ${nt(a.fee)}). Please complete your purchase before ${t} (Taiwan time). Thank you!`]}
const REFUSED=['rate_limited','captcha_failed','captcha_required','member_missing','password_change_required'];
export class CheckoutError extends Error{constructor(code,status){super((CHECKOUT_ERRORS[code]||CHECKOUT_ERRORS.unknown)[0]);this.code=code;this.status=status}}
export const EMAIL_PATTERN=/^[^@\s]+@[^@\s]+\.[^@\s]+$/;
export function newLookupSecret(random=crypto){return [...random.getRandomValues(new Uint8Array(32))].map(v=>v.toString(16).padStart(2,'0')).join('')}
export function parseLookupCode(code){const [id,secret,...extra]=String(code).trim().split('.');if(extra.length||!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(id)||!/^[a-f0-9]{64}$/.test(secret))throw new CheckoutError('invalid_code');return {id,secret}}
// B-UNIT-GUARANTEE（12/17）：商品說明裡的帳號承諾（📦 那一行）原樣帶到結帳頁與最後確認，只搬既有文字，不新增承諾。
export const ACCOUNT_NOTES={
 '📦 每隻寶可夢各 1 個帳號':['📦 每隻寶可夢各 1 個帳號','📦 One account per Pokémon'],
 '📦 所有寶可夢均在同一個帳號內（共 1 個帳號）':['📦 所有寶可夢均在同一個帳號內（共 1 個帳號）','📦 All Pokémon are in one account (1 account in total)']};
export function accountNote(p){const line=String(p?.description||'').split('\n').map(s=>s.trim()).find(s=>s.startsWith('📦'));return line?bundleDelivery(p,line)||ACCOUNT_NOTES[line]||[line,line]:null}
export function itemState(p,qty){if(!p)return 'missing';if(!(Number.isSafeInteger(p.price)&&p.price>0))return 'inquiry';if(!['available','low_stock'].includes(p.status))return 'unavailable';if(!Number.isInteger(p.stock_quantity))return 'inquiry';if(p.stock_quantity<qty)return 'short';return 'ok'}
export function checkoutPayload(values,cart,products,config,requestId){
 const t=k=>String(values[k]??'').trim();
 const line_id=t('line_id'),line_name=t('line_name'),email=t('email'),fb_name=t('fb_name'),note=t('note');
 if(!line_name||!email||line_id.length>100||line_name.length>100||fb_name.length>100||note.length>2000)throw new CheckoutError('contact');
 if(email.length>254||!EMAIL_PATTERN.test(email))throw new CheckoutError('email');
 const hk=values.payment_method==='p8591_hk';if(hk)values={...values,payment_method:'p8591'};
 if(!(config.payment_methods||[]).includes(values.payment_method))throw new CheckoutError('method');
 const p8591_member=values.payment_method==='p8591'?String(values.p8591_member??'').trim():'';
 if(values.payment_method==='p8591'&&!P8591_MEMBER_PATTERN.test(p8591_member))throw new CheckoutError('p8591_member');
 if(!values.accepted_terms)throw new CheckoutError('terms');
 if(!Array.isArray(cart)||!cart.length||cart.length>20||new Set(cart.map(i=>i.id)).size!==cart.length)throw new CheckoutError('cart');
 const items=cart.map(i=>{const p=products.find(p=>p.id===i.id);if(!Number.isInteger(i.qty)||i.qty<1||i.qty>99||itemState(p,i.qty)!=='ok'||!Number.isSafeInteger(p.price)||p.price<=0)throw new CheckoutError('items');return {id:p.id,qty:i.qty,expected_price:p.price}});
 return {request_id:requestId,line_id,line_name,email,fb_name,note,payment_method:values.payment_method,accepted_terms:true,terms_version:config.terms_version,items,...(p8591_member?{p8591_member,p8591_region:hk?'hk':'tw'}:{})};
}
// 伺服器說成功，但內容要能顯示付款狀態才算數；缺欄位一律當成結果不明，不能拿來清掉待確認的訂單。
export function orderComplete(o,id){
 if(!o||typeof o!=='object'||typeof o.id!=='string'||o.id.toLowerCase()!==String(id).toLowerCase())return false;
 if(![o.code,o.status,o.payment_method].every(v=>typeof v==='string'&&v)||typeof o.payment_reported!=='boolean'||![o.total,o.received].every(Number.isFinite))return false;
 if(payInfoMode(o)!=='pay')return true;
 const p=o.payment;return !!p&&(o.payment_method==='linepay'?!!p.linepay_id:!!p.bank_account)}
// buyer：頁面上看到的下單身分；account：目前登入的帳號（憑證失效時是 null）；describe：下單當下的商品名稱等顯示資料。
export function createCheckoutService({session,local,fetcher=fetch,random=crypto,token=async()=>null,account=()=>null,buyer=account,describe=()=>[]}={}){
 const key='wj_checkout_pending_v1',codeKey='wj_checkout_code_v1',previousKey='wj_checkout_previous_code_v1';let pending=null;
 // B-PAY-CLOCK：最近一次伺服器回應的時間差（伺服器 − 裝置，毫秒）；伺服器沒給 server_time 時為 null。
 let serverClock=null;const noteServerTime=(result,sent)=>{const t=Date.parse(result?.server_time),got=Date.now();if(Number.isFinite(t))serverClock={offset:serverOffset(t,sent,got),at:got}};
 // Lookup codes used to persist in localStorage; they now live only as long as the tab.
 try{local?.removeItem('wj_checkout_last_code_v1')}catch{}
 try{pending=JSON.parse(session.getItem(key)||'null');if(pending){parseLookupCode(pending.payload.request_id+'.'+pending.secret);if(!Array.isArray(pending.payload.items))throw Error('invalid')}}catch{throw new CheckoutError('pending_unreadable')}
 // credential 有給就用它（下單時身分已經確認過），沒給才自己取。
 async function call(action,payload={},secret=null,captcha,credential,timeout=20000){let response;const sent=Date.now();const member=credential===undefined?await token():credential;try{response=await fetcher(CHECKOUT_ENDPOINT,{method:'POST',headers:{apikey:SUPABASE_PUBLISHABLE_KEY,'Content-Type':'application/json',...(member?{Authorization:'Bearer '+member}:{})},body:JSON.stringify({action,payload,secret,captcha}),signal:AbortSignal.timeout(timeout)})}catch{throw new CheckoutError('connection')}
  const result=await response.json().catch(()=>({error:'unknown'}));if(!response.ok||result.error)throw new CheckoutError(CHECKOUT_ERRORS[result.error]?result.error:'unknown',response.status);noteServerTime(result,sent);return result.data;
 }
 // Payment reports carry 1-3 screenshots as multipart form data; the server checks the files.
 async function callReport(payload,secret,files=[],credential){const form=new FormData();form.set('request',JSON.stringify({action:'report',payload,secret}));files.forEach((f,i)=>form.append('proof',f,`proof-${i+1}.${f.type==='image/png'?'png':f.type==='image/webp'?'webp':'jpg'}`));
  let response;const sent=Date.now();const member=credential??await token();try{response=await fetcher(CHECKOUT_ENDPOINT,{method:'POST',headers:{apikey:SUPABASE_PUBLISHABLE_KEY,...(member?{Authorization:'Bearer '+member}:{})},body:form,signal:AbortSignal.timeout(60000)})}catch{throw new CheckoutError('connection')}
  const result=await response.json().catch(()=>({error:'unknown'}));if(!response.ok||result.error)throw new CheckoutError(CHECKOUT_ERRORS[result.error]?result.error:'unknown',response.status);noteServerTime(result,sent);return result.data}
 // 訂單內容不完整就丟「結果不明」，由畫面重查，不當成成功也不當成失敗。
 const whole=(o,id)=>{if(!orderComplete(o,id))throw new CheckoutError('unknown');return o};
 const stored=k=>{try{return session.getItem(k)||''}catch{return ''}},store=(k,v)=>{try{v?session.setItem(k,v):session.removeItem(k)}catch{}};
 // 新訂單送出時先把上一張訂單的查詢碼收在旁邊：新訂單成立才丟掉，沒成立就放回來。
 function remember(id,secret){const code=id+'.'+secret,last=stored(codeKey);if(last&&last!==code)store(previousKey,last);store(codeKey,code)}
 function restoreCode(){store(codeKey,stored(previousKey));store(previousKey,'')}
 // 只清這張訂單的查詢碼（已確認訂單在會員帳號裡，或已查不到這張訂單）。
 function forgetCode(id){for(const k of [codeKey,previousKey])if(stored(k).startsWith(id+'.'))store(k,'')}
 // 待確認訂單和目前登入的帳號是否相符：'ok'、'signin'（要先登入原帳號）、'other'（登入的是別的帳號）。
 // 舊版存下的紀錄沒有 owner：有登入就用 Email 比對；沒登入照原本流程送，查詢碼會留著。
 function accessFor(order,who){const {owner}=order;if(owner===null)return 'ok';
  if(owner===undefined)return !who||String(who.email||'').toLowerCase()===String(order.payload.email||'').toLowerCase()?'ok':'other';
  return !who?'signin':who.id===owner?'ok':'other'}
 // 下單用的憑證：訪客單一律不帶會員憑證；會員單一定要是同一個帳號的有效憑證，否則不送出。
 async function credentialFor(order){if(order.owner===null)return null;let member;
  try{member=await token()}catch(e){throw new CheckoutError(e?.code==='session_expired'?'signin_again':'signin_unreachable')}
  const access=accessFor(order,member?account():null);if(access!=='ok')throw new CheckoutError(access==='signin'?'signin_again':'other_account');
  return member}
 // 會員看自己的訂單：沒有有效登入就不送（伺服器只認登入）；憑證被伺服器拒絕時，換一次新憑證再試。
 async function asMember(send){const used=await token();if(!used)throw new CheckoutError('session_expired');
  try{return await send(used)}catch(e){if(e?.code!=='session_expired')throw e;const fresh=await token(used);if(!fresh||fresh===used)throw e;return send(fresh)}}
 // 這張待確認的訂單有結果了：成立就清掉重試紀錄和上一張的查詢碼；沒有成立就放開購物車、把上一張的查詢碼放回來。
 function settle(placed){session.removeItem(key);pending=null;placed?store(previousKey,''):restoreCode()}
 // 用原本的識別碼和密鑰查這張待確認的訂單。
 async function findPending(member){const id=pending.payload.request_id;return whole(await call('lookup',{id},pending.secret,undefined,member),id)}
 // 舊版留下、沒有記下身分的紀錄：先查，查得到就用那張；確定沒有成立時，Email 對得上的會員才接著送，其他人不送。
 async function settleUnowned(){if(accessFor(pending,account())!=='ok')throw new CheckoutError('other_account');
  const member=await token().catch(()=>null);
  try{const made=await findPending(member);settle(true);return made}catch(e){if(e?.code!=='not_found')throw e}
  if(member&&account())return null;
  settle(false);throw new CheckoutError('not_placed')}
 return {call,forgetCode,get serverClock(){return serverClock},get pending(){return pending?structuredClone(pending):null},
  get pendingAccess(){return pending?accessFor(pending,account()):null},
  async create(payload,captcha){if(pending&&pending.owner===undefined){const made=await settleUnowned();if(made)return made}
   const first=!pending,order=pending??{payload:structuredClone(payload),secret:newLookupSecret(random),owner:buyer()?.id??null,view:describe(payload)};
   const member=await credentialFor(order);
   if(!pending){pending=order;session.setItem(key,JSON.stringify(pending));remember(payload.request_id,order.secret)}
   try{const result=await call('create',pending.payload,pending.secret,captcha,member);
     // 內容不完整：先查原訂單，查得到完整內容才算成立；查不到就保留原單等重試。
     const made=orderComplete(result,pending.payload.request_id)?result:await findPending(member).catch(()=>{throw new CheckoutError('unknown')});settle(true);return made}catch(e){
    // 內容對不上但訂單已經成立（例如送出後改了會員資料）：同一個識別碼查得到就用那張，不讓客人卡在重試。
    if(e.code==='conflict'){const made=await findPending(member).catch(()=>null);if(made){settle(true);return made}}
    // 重試時被說太頻繁：原訂單可能早就成立（未付款訂單也會觸發）。查得到就用那張；確定沒有才放開，另一個分頁不用一直等。
    if(e.code==='rate_limited'&&!first){let gone=false;const made=await findPending(member).catch(x=>{gone=x?.code==='not_found';return null});if(made){settle(true);return made}if(gone)settle(false);throw e}
    // 第一次送出就被明確拒絕，代表沒有訂單：放開購物車讓客人修改。之前有結果不明的，仍保留原訂單。
    if(first&&REFUSED.includes(e.code)||['check_order','price_changed','closed','terms_changed','method_unavailable','login_required','p8591_member'].includes(e.code))settle(false);throw e}},
  // 這個分頁最近一張已成立訂單的查詢碼；有待確認的新訂單時，是上一張的。
  get returnCode(){return stored(pending?previousKey:codeKey)},
  get lastCode(){try{return session.getItem(codeKey)||''}catch{return ''}},
  async lookup(code){const {id,secret}=parseLookupCode(code);return whole(await call('lookup',{id},secret),id)},
  async report(code,report,files){const {id,secret}=parseLookupCode(code);return whole(await callReport({id,report},secret,files),id)},
  async cancel(code){const {id,secret}=parseLookupCode(code);return whole(await call('cancel',{id},secret),id)},
  // Signed-in members reach their own orders by id; the server checks ownership.
  async myOrders({timeout}={}){const list=await call('my_orders',{},null,undefined,undefined,timeout);if(!Array.isArray(list))throw new CheckoutError('unknown');return list},
  async lookupMember(id){return whole(await asMember(t=>call('lookup',{id},null,undefined,t)),id)},
  async cancelMember(id){return whole(await asMember(t=>call('cancel',{id},null,undefined,t)),id)},
  async reportMember(id,report,files){return whole(await asMember(t=>callReport({id,report},null,files,t)),id)}
 };
}

// Short 8591 line shown while choosing the method: what the shop receives and the fee rule in plain words.
export function p8591BriefLine(subtotal,feePercent=6,minFee=6){if(!Number.isSafeInteger(subtotal)||subtotal<1)return null;const pct=`${Number(feePercent)}%`,min=nt(minFee);
 return [`實收 ${nt(subtotal)}（8591 手續費約 ${pct}，百元內 ${min}，由買家負擔）`,`Shop receives ${nt(subtotal)} (8591 fee about ${pct}, ${min} for amounts up to NT$ 100, paid by the buyer)`]}
// Live check beside the 8591 member number: ✅ for 6-7 digits, a hint otherwise, nothing while empty.
export function p8591MemberHint(member){const v=String(member??'').trim();if(!v)return null;if(!/^[0-9]+$/.test(v))return {ok:false,text:['只能填數字','Digits only']};
 const n=v.length;return n>=6&&n<=7?{ok:true,text:['✅ 格式正確','✅ Looks right']}:{ok:false,text:[`目前 ${n} 位數，一般是 6–7 位數`,`${n} digits now; usually 6–7`]}}

// Order progress for the buyer, eBay style: each step is done, current or still to come.
// Bank, cardless and LINE Pay: placed → payment reported → payment confirmed → delivered.
// 8591: placed → listing opened → paid on 8591 → delivered.
const CONFIRMED=['arrived_for_check','completed','paid_awaiting_purchase','ordered_from_supplier'];
// B-PAY-CLOCK（12/17）：開著的結帳頁也要跟著時間切換，不能停在下單當下的狀態。只管站內台幣方式
// （轉帳、無卡、LINE Pay 代收）：pay＝期限內可付款；report＝付款期限已過、仍在回報寬限內（勿再付、可回報）；
// closed＝寬限也過了（勿再付、不能回報，請聯絡 LINE）；server＝其他情況照伺服器給的狀態。8591 與海外單的時限規則待決策，不在這裡推算。
export const CLOCK_METHODS=['bank','cardless','cardless2','linepay'];
// Dot 第十階段 P0（12/18）：已回報付款、還沒核對完的轉帳／無卡／LINE Pay 單，不再顯示應付金額和收款帳號，
// 避免客人以為還沒付而重複付款。不管付款期限、回報期限過了沒，都以「已回報」優先。
export function reportedAwaitingCheck(o){return !!o&&!!o.payment_reported&&CLOCK_METHODS.includes(o.payment_method)&&(o.received||0)<(o.total||0)&&['pending_review','awaiting_payment'].includes(o.status)&&!o.auto_cancelled}
// Jacky V3（12/19）指定字樣。不寫核對時限（沒有批准的時效承諾）。
export const REPORTED_WAIT_TEXT=['已收到您的付款回報，正在等待人工核對，請勿再次付款。','We have received your payment report. It is waiting for manual review. Please do not pay again.'];
export const REPORTED_STATUS=['已回報付款・待人工核對','Payment reported · awaiting manual review'];
// 付款區要顯示哪一種內容：已回報優先，其次付款期限已過、已停止，最後才是收款資料（account 只有 pay 會顯示金額與帳號）。
// Only trust timestamp strings with an explicit timezone. Date.parse alone accepts numbers and normalizes invalid days.
export function validDeadline(value){
 if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(value)||!Number.isFinite(Date.parse(value)))return false;
 const day=value.slice(0,10);
 return new Date(day+'T00:00:00Z').toISOString().slice(0,10)===day;
}
export function payInfoMode(o){if(!o)return 'none';if(reportedAwaitingCheck(o))return 'reported';
 if(o.expired||o.auto_cancelled||['cancelled','completed','refunded','refund_pending'].includes(o.status)||o.received>=o.total)return 'stop';
 if(CLOCK_METHODS.includes(o.payment_method)){
  if(!['pending_review','awaiting_payment'].includes(o.status)||o.received>0||o.payment_reported)return 'stop';
  if(!validDeadline(o.hold_until))return 'unknown';
  // Orders without a grace period intentionally have no report deadline.
  if(o.report_until!=null||o.pay_closed){
   if(!validDeadline(o.report_until)||Date.parse(o.report_until)<Date.parse(o.hold_until))return 'unknown';
  }
 }
 if(o.pay_closed)return 'report_only';
 if(o.payment_method==='p8591')return 'p8591';if(isOverseas(o.payment_method))return 'overseas';return 'pay'}
export function payPhase(o,now=Date.now()){
 if(!o||!CLOCK_METHODS.includes(o.payment_method))return 'server';
 if(o.auto_cancelled||o.expired)return 'closed';
 if(o.payment_reported||(o.received||0)>0||!['pending_review','awaiting_payment'].includes(o.status))return 'server';
 const hold=Date.parse(o.hold_until),report=Date.parse(o.report_until);
 if(!validDeadline(o.hold_until))return 'server';
 if(now<hold&&!o.pay_closed)return 'pay';
 if(Number.isFinite(report)&&report>hold&&now<report)return 'report';
 return 'closed';
}
// 裝置時間校正（B-PAY-CLOCK 12/17 補測）：手機時間可能快或慢好幾分鐘。
// 1) 伺服器有回 server_time：offset＝伺服器時間 − 請求來回的中點。
// 2) 舊後端沒有 server_time：用伺服器算好的 pay_closed／expired 夾住，至少不和伺服器的判斷矛盾。
export function serverOffset(serverMs,sentMs,receivedMs){return Math.round(serverMs-(sentMs+receivedMs)/2)}
export function offsetFromFlags(o,deviceNow,offset=0){
 if(!o||!CLOCK_METHODS.includes(o.payment_method)||o.payment_reported||(o.received||0)>0||o.auto_cancelled||!['pending_review','awaiting_payment'].includes(o.status))return offset;
 const hold=Date.parse(o.hold_until);if(!validDeadline(o.hold_until))return offset;
 const r=Date.parse(o.report_until),report=Number.isFinite(r)&&r>hold?r:hold,t=deviceNow+offset;
 if(!o.pay_closed&&!o.expired&&t>=hold)return hold-1000-deviceNow;// 伺服器說還能付款，裝置卻已過期限：裝置太快
 if(o.pay_closed&&t<hold)return hold-deviceNow;// 伺服器說付款已截止，裝置還沒到：裝置太慢
 if(o.pay_closed&&t>=report)return report-1000-deviceNow;
 if(o.expired&&t<report)return report-deviceNow;
 return offset;
}
// 畫面用的訂單：依 payPhase 補上 pay_closed／expired，沿用既有的「勿再付款」畫面；原始訂單不改。
export function orderForPhase(o,phase){return phase==='report'&&!o.pay_closed?{...o,pay_closed:true}:phase==='closed'&&!o.expired&&!o.auto_cancelled?{...o,pay_closed:false,expired:true}:o}
export function orderAsShown(o,now=Date.now()){return orderForPhase(o,payPhase(o,now))}
// 時間不確定時（沒有伺服器時間），畫面只往前走：pay → report → closed，不會因為重抓資料又跳回可付款。
export const PHASE_RANK={server:0,pay:1,report:2,closed:3};
export function forwardPhase(next,shown){return next!=='server'&&shown&&PHASE_RANK[shown]>PHASE_RANK[next]?shown:next}
// 訂單進度（Jacky 12/22 採 A）：完成才寫「已…」並打勾，還沒完成一律寫「待…」；state 是 done／current／todo／stop。
// 逾期、取消、退款：只列出真的完成的步驟，最後一格寫停止原因，不留「待付款」這類字。
const STEP_TEXT={
 placed:['訂單成立','Placed','待成立','Not placed'],
 report:['已回報付款','Payment reported','待回報付款','Report pending'],
 confirm:['已確認收款','Payment confirmed','待確認收款','Confirm pending'],
 deliver:['已交貨','Delivered','待交貨','Delivery pending'],
 listing:['已開賣場','Listing opened','待開賣場','Listing pending'],
 pay:['已付款','Paid','待付款','Payment pending'],
 quote:['已聯繫報價','Contacted','待聯繫報價','Quote pending']};
function stopStep(o){
 const [zh,en]=o.auto_cancelled?['已自動取消','Cancelled automatically']:o.status==='cancelled'?['已取消','Cancelled']:o.status==='refunded'?['已退款','Refunded']:o.status==='refund_pending'?['退款處理中','Refund in progress']:['付款期限已過','Deadline passed'];
 return {zh,en,state:'stop'}}
export function orderSteps(o){if(!o)return null;
 const stopped=!!(o.auto_cancelled||o.expired&&!(o.received>0)||['cancelled','refunded','refund_pending'].includes(o.status));
 const paid=(o.received>0&&o.received>=o.total)||CONFIRMED.includes(o.status),delivered=o.status==='completed';
 const is8591=o.payment_method==='p8591',overseas=isOverseas(o.payment_method);
 const keys=overseas?['placed','quote','confirm','deliver']:is8591?['placed','listing','pay','deliver']:['placed','report','confirm','deliver'];
 const second=overseas?!!o.overseas?.contacted_at||paid:is8591?!!o.p8591?.store_until||paid:!!o.payment_reported||o.received>0||paid;
 const done=[true,second,paid,delivered];const cur=done.indexOf(false);
 const steps=keys.map((k,i)=>{const t=STEP_TEXT[k];let [zh,en]=done[i]?t:t.slice(2);
  // 店家直接核款、客人沒有按過回報：不寫「已回報付款」。
  if(k==='report'&&done[i]&&!o.payment_reported)[zh,en]=paid?['已付款','Paid']:['已收到部分款項','Partly paid'];
  return {zh,en,state:done[i]?'done':i===cur?'current':'todo'}});
 return {stopped,steps:stopped?[...steps.filter(x=>x.state==='done'),stopStep(o)]:steps}}

// Buyer-facing Taiwan methods: the second cardless bank only appears once configured, and when both cardless
// banks are open each button names its bank so the buyer (and the owner, when checking) know which account.
// 客人按鈕上的銀行簡稱（Jacky 12/08：無卡存款（中信）／無卡存款（國泰））；沒列到的就用全名。
export const BANK_SHORT={'中國信託':'中信','中國信託商業銀行':'中信','國泰世華':'國泰','國泰世華銀行':'國泰','台北富邦':'富邦','玉山銀行':'玉山','台新銀行':'台新','永豐銀行':'永豐','第一銀行':'一銀','合作金庫':'合庫','華南銀行':'華南','彰化銀行':'彰銀','兆豐銀行':'兆豐','中華郵政':'郵局'};
export const bankShort=name=>{const n=String(name||'').trim();return BANK_SHORT[n]||n};
const BANK_EN={'中信':'CTBC','國泰':'Cathay United','富邦':'Taipei Fubon','玉山':'E.SUN','台新':'Taishin','永豐':'SinoPac','一銀':'First Bank','合庫':'Taiwan Cooperative','華南':'Hua Nan','彰銀':'Chang Hwa','兆豐':'Mega','郵局':'Chunghwa Post'};
// 英文介面：銀行英文名加上招牌上的中文名，客人才認得出是哪一家。
export function bankEnglish(b){const en=BANK_EN[bankShort(b)];return en?`${en} (${b})`:b||''}
export function taiwanMethodCards(config){const open=config?.payment_methods||[],banks=config?.cardless_banks||{},both=open.includes('cardless')&&open.includes('cardless2');
 return TAIWAN_METHODS.filter(([v])=>v!=='cardless2'||open.includes(v)).map(([v,zh,en])=>{const bank=both&&(v==='cardless'||v==='cardless2')?bankShort(banks[v]):'';return {value:v,zh:bank?`${zh}（${bank}）`:zh,en:bank?`${en} (${BANK_EN[bank]||bank})`:en,available:open.includes(v)}})}

// Owner-facing status for a self-checkout order, as [label, tone]; tone picks the pill color.
// What the owner can do next: 'pay' (confirm payment / cancel), 'deliver' (complete), or null.
// 確認收款的實收金額（Jacky 12/07）：可直接打 345，也可打 350-5、350-3-2（只收加減）。回傳 {value,expr}；expr 只在有算式時給。
export function parseReceived(text){const t=String(text??'').replace(/[＋]/g,'+').replace(/[－−]/g,'-').replace(/\s+/g,'');
 if(!/^[0-9]{1,7}([+-][0-9]{1,7}){0,9}$/.test(t))return null;const nums=t.match(/[+-]?[0-9]+/g).map(Number),value=nums.reduce((a,b)=>a+b,0);
 return {value,expr:/[+-]/.test(t)?t:null}}
// 實收少於總額時，差額怎麼記、要不要提醒：5 元以上跳確認並在列表顯示標籤；不到 5 元照實記帳但不吵（Jacky 12/07）。
export const SETTLE_NOTICE_MIN=5;
export const SETTLE_KIND={fee:'手續費',discount:'折讓'};
export function settlementPill(st){if(!st||!(st.gap>=SETTLE_NOTICE_MIN))return '';return `實收 ${st.received}｜${SETTLE_KIND[st.kind]||'差額'} ${st.gap}`}
export function ownerStatus(s){if(!s)return {label:'',tone:'',next:null};
 const open=['pending_review','awaiting_payment'].includes(s.status)&&!(s.received>0);
 if(s.auto_cancelled)return {label:'逾時取消',tone:'gray',next:null};
 if(s.status==='completed')return {label:'已完成',tone:'green',next:null};
 if(s.status==='cancelled')return {label:'已取消',tone:'gray',next:null};
 if(['refund_pending','refunded'].includes(s.status))return {label:s.status==='refunded'?'已退款':'退款處理中',tone:'red',next:null};
 if(s.status==='arrived_for_check')return {label:'已付款・待交付',tone:'blue',next:'deliver'};
 if(open&&s.payment_method==='p8591')return {label:s.p8591?.store_until?`已開 8591 ${P8591_REGION_NAME[p8591Region(s)][0]}賣場・待付款`:`待開 8591 ${P8591_REGION_NAME[p8591Region(s)][0]}賣場`,tone:'yellow',next:'pay'};
 if(open&&isOverseas(s.payment_method))return {label:s.overseas?.contacted_at?`已聯繫・待付款（${overseasCurrency(s.payment_method)[0]}）`:`待聯繫報價（${overseasCurrency(s.payment_method)[0]}）`,tone:'yellow',next:'pay'};
 if(open&&s.payment_reported)return {label:'付款待確認',tone:'orange',next:'pay'};
 if(open)return {label:'待付款',tone:'yellow',next:'pay'};
 if(['awaiting_payment','paid_awaiting_purchase'].includes(s.status)&&s.received===s.total)return {label:'已收款・待確認交付',tone:'blue',next:'pay'};
 return {label:'收款待處理',tone:'orange',next:null}}

// Owner warnings for a payment report (from admin_checkout checks). Each line names the other orders when the receipt repeats.
export function paymentWarnings(checks){return (Array.isArray(checks)?checks:[]).map(c=>String(c?.message||'')+(Array.isArray(c?.orders)&&c.orders.length?`：${c.orders.join('、')}`:'')).filter(Boolean)}
const PLACED_PAY=['訂單已成立！','請依下方資訊在期限內付款，付款後按「前往回報付款」。','Order placed!','Please pay with the details below before the deadline, then tap “Report payment”.'];
export function doneMessage(justDone,o,mode){if(!justDone)return null;
 if(justDone==='reported')return ['已收到付款回報！','Wu Jacky 核對收款後就會安排交貨。','Payment report received!','Wu Jacky will arrange delivery after checking the payment.'];
 if(mode==='reported')return ['已收到付款回報',REPORTED_WAIT_TEXT[0],'Payment report received',REPORTED_WAIT_TEXT[1]];
 if(mode==='report_only')return ['訂單已成立','付款期限已過，請勿再付款。若已在期限內付清，請在下方回報付款。','Order placed','The payment deadline has passed. Please do not pay now. If you already paid in time, report it below.'];
 if(mode==='stop')return ['訂單狀態已更新','目前請勿再付款，請看下方最新狀態。','Order status updated','Please do not pay now; see the latest status below.'];
 if(isOverseas(o?.payment_method))return ['訂單已成立！','Wu Jacky 會在 12 小時內透過 LINE 聯繫你報價。','Order placed!','Wu Jacky will contact you on LINE with a quote within 12 hours.'];
 if(o?.payment_method==='p8591')return ['訂單已成立！','Wu Jacky 會在 12 小時內於 8591 開立你的專屬賣場。','Order placed!','Wu Jacky will open your 8591 listing within 12 hours.'];
 return mode==='pay'?PLACED_PAY:['訂單狀態已更新','請看下方最新狀態。','Order status updated','See the latest status below.']}
