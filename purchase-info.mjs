// 「買了會收到什麼」：商品詳情與購物車共用。只寫現行條款與購買須知已寫明的內容：
// 內容＝條款第 1 條（套組帳號數用商品說明的 📦 行）；交付＝第 12、15 條；會員＝購買須知「購買流程 ②」。
// 不寫交貨時間（12/14 定案），只放一行連到購買須知。
import {accountNote} from './checkout-service.mjs';
import {isBundle} from './bundle-info.mjs';
// 每列：{key, label:[中,英], text:[中,英]}。p 為 null 時是購物車（多項商品）。buyable：現在能不能自助結帳。
export function purchaseRows(p,{config=null,signedIn=false,buyable=false}={}){
 const note=p&&isBundle(p)?accountNote(p):null;
 const rows=[{key:'contents',label:['內容','Contents'],text:!p||(isBundle(p)&&!note)?['Mini PTC 帳號及密碼；帳號數以商品說明為準。','Mini PTC account(s) with username and password; the item description shows how many.']:note?['每個帳號都附帳號及密碼。','Each account comes with its username and password.']:['每件 1 個 Mini PTC 帳號（含帳號及密碼），內有商品名稱所列的寶可夢。','One Mini PTC account per item (username and password), containing the Pokémon named in the listing.'],...(note?{note:note.map(s=>s.replace(/^📦\s*/,''))}:{})},
  {key:'delivery',label:['交付','Delivery'],text:['預設透過 LINE 傳送整個帳號；想交換到自己的帳號，請先詢問。','The whole account is sent on LINE by default. Want it traded to your own account? Ask us first.']}];
 if(buyable&&!signedIn&&config?.allow_guest_checkout!==true)rows.push({key:'account',label:['結帳','Checkout'],text:['結帳前要先註冊或登入會員。','Sign up or sign in before checkout.']});
 return rows;
}
