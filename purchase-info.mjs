// 「買了會收到什麼」：商品詳情與購物車共用。只寫現行條款與購買須知已寫明的內容：
// 內容＝條款第 1 條（套組帳號數用商品說明的 📦 行）；交付＝第 12、15 條；時間＝第 10、11 條；會員＝購買須知「購買流程 ②」。
// 時間的數字從結帳設定的條款即時讀，不另存一份；讀不到或條款改寫就不寫數字，請客人看購買須知。
import {accountNote} from './checkout-service.mjs';
import {isBundle} from './bundle-info.mjs';
export function deliveryHours(config){
 const terms=String(config?.terms_zh||''),deliver=/本店確認收款起，預計於\s*(\d+)\s*[～~–-]\s*(\d+)\s*小時內交貨/.exec(terms),check=/收到付款回報後，本店會於\s*(\d+)\s*小時內核對/.exec(terms);
 return deliver&&check?{min:Number(deliver[1]),max:Number(deliver[2]),check:Number(check[1])}:null;
}
// 每列：{key, label:[中,英], text:[中,英,變數]}。p 為 null 時是購物車（多項商品）。buyable：現在能不能自助結帳。
export function purchaseRows(p,{config=null,signedIn=false,buyable=false}={}){
 const note=p&&isBundle(p)?accountNote(p):null;
 const rows=[{key:'contents',label:['內容','Contents'],text:!p||(isBundle(p)&&!note)?['Mini PTC 帳號及密碼；帳號數以商品說明為準。','Mini PTC account(s) with username and password; the item description shows how many.']:note?['每個帳號都附帳號及密碼。','Each account comes with its username and password.']:['每件 1 個 Mini PTC 帳號（含帳號及密碼），內有商品名稱所列的寶可夢。','One Mini PTC account per item (username and password), containing the Pokémon named in the listing.'],...(note?{note:note.map(s=>s.replace(/^📦\s*/,''))}:{})},
  {key:'delivery',label:['交付','Delivery'],text:['預設透過 LINE 傳送整個帳號；想交換到自己的帳號，請先詢問。','The whole account is sent on LINE by default. Want it traded to your own account? Ask us first.']}];
 if(!buyable)return rows;
 const h=deliveryHours(config);
 rows.push({key:'time',label:['時間','Timing'],text:h?['確認收款後，預計 {min}～{max} 小時內交貨；付款核對另計，回報付款後 {check} 小時內完成。','Expected within {min}–{max} hours after we confirm payment. The payment check is separate: within {check} hours of your report.',h]:['付款核對與交貨時間請看購買須知。','See the buying guide for payment check and delivery times.']});
 if(!signedIn&&config?.allow_guest_checkout!==true)rows.push({key:'account',label:['結帳','Checkout'],text:['結帳前要先註冊或登入會員。','Sign up or sign in before checkout.']});
 return rows;
}
