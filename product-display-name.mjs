// 商品在畫面上的名稱。日文、韓文用當地名稱（product-local-names.mjs），其他語言和以前一樣。
// 對照表不小、只有日文和韓文用得到，所以首頁和圖鑑切到這兩種語言才載入；沒載到就維持英文名。
import {getLocale,productName} from './storefront-locale.mjs';
let localName=null,localHint=null,loading=null;
export const useLocalNames=(name,hint=null)=>{localName=name;localHint=hint};
const local=(p,lang)=>lang==='ja'||lang==='ko'?localName?.(p.name_en,lang)||'':'';
export const displayName=(p,lang=getLocale())=>local(p,lang)||productName(p,lang);
// 名稱換成當地語言時，下面用小字留英文原名。
export const originalName=(p,lang=getLocale())=>local(p,lang)?p.name_en.trim():'';
// 名稱下面的小字：[文字, 語言]。名稱維持英文時，改放當地的寶可夢名。
export function nameNote(p,lang=getLocale()){const en=originalName(p,lang);if(en)return [en,'en'];const hint=lang==='ja'||lang==='ko'?localHint?.(p.name_en,lang)||'':'';return [hint,lang]}
const fromPage=()=>import(new URL(document.querySelector('meta[name="product-names"]').content,document.baseURI).href);
// 回傳 true＝剛載入，畫面要重畫一次。失敗不影響頁面，下次切換語言再試。
export async function loadLocalNames(lang=getLocale(),load=fromPage){
 if(localName||(lang!=='ja'&&lang!=='ko'))return false;
 try{loading??=load();const m=await loading;if(localName)return false;useLocalNames(m.localProductName,m.localPokemonHint);return true}catch{loading=null;return false}
}
