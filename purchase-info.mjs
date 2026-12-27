// 「買了會收到什麼」：商品詳情與購物車共用。只寫現行條款與購買須知已寫明的內容：
// 內容＝條款第 1 條（套組帳號數用商品說明的 📦 行）；交付＝第 12、15 條；會員＝購買須知「購買流程 ②」。
// 商品詳情另有三行（12/26）：保固＝第 13 條；風險＝第 2 條；圖片與隨機條件＝第 4、3 條。條款改了要一起核對。
// 不寫交貨時間（12/14 定案），只放一行連到購買須知。
import {accountNote} from './checkout-service.mjs';
import {isBundle} from './bundle-info.mjs';
// 每列：{key, label:[中,英], text:[中,英], links:[{hash, text:[中,英]}]}。links 連到購買須知的段落。p 為 null 時是購物車（多項商品）。buyable：現在能不能自助結帳。
export function purchaseRows(p,{config=null,signedIn=false,buyable=false}={}){
 const note=p&&isBundle(p)?accountNote(p):null;
 const rows=[{key:'contents',label:['內容','Contents'],text:!p||(isBundle(p)&&!note)?['Mini PTC 帳號及密碼；帳號數以商品說明為準。','Mini PTC account(s) with username and password; the item description shows how many.']:note?['每個帳號都附帳號及密碼。','Each account comes with its username and password.']:['每件 1 個 Mini PTC 帳號（含帳號及密碼），內有商品名稱所列的寶可夢。','One Mini PTC account per item (username and password), containing the Pokémon named in the listing.'],...(note?{note:note.map(s=>s.replace(/^📦\s*/,''))}:{})},
  {key:'delivery',label:['交付','Delivery'],text:['預設透過 LINE 傳送整個帳號；想交換到自己的帳號，請先詢問。','The whole account is sent on LINE by default. Want the Pokémon traded to your own account? Ask us first.']}];
 if(p)rows.push({key:'warranty',label:['保固','Warranty'],text:['每個帳號送出後起算 7 天店家保固。','7-day shop warranty per account, from when we send it.'],links:[{hash:'#after-sales',text:['保固內容','Details']},{hash:'#faq-change-login',text:['可以改密碼嗎？','Password change?']}]},
  {key:'risk',label:['風險','Risk'],text:['官方規範禁止買賣帳號，帳號可能受限或停權。','Official rules prohibit buying and selling accounts; an account may be restricted or banned.'],links:[{hash:'#risk',text:['風險說明','More']}]},
  {key:'random',label:['圖片','Photos'],text:['圖片僅供參考；沒寫明的 IV、體型、等級等條件為隨機。','For reference only. IV, size, level, etc. are random unless stated.']});
 if(buyable&&!signedIn&&config?.allow_guest_checkout!==true)rows.push({key:'account',label:['結帳','Checkout'],text:['結帳前要先註冊或登入會員。','Sign up or sign in before checkout.']});
 return rows;
}
