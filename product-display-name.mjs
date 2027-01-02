// 商品在畫面上的名稱。日文、韓文用當地名稱（product-local-names.mjs），其他語言和以前一樣。
// 對照表不小、只有日文和韓文用得到，所以首頁和圖鑑切到這兩種語言才載入；沒載到就維持英文名。
import {getLocale,productName} from './storefront-locale.mjs';
let localName=null,localHint=null,loading=null;
export const useLocalNames=(name,hint=null)=>{localName=name;localHint=hint};
const local=(p,lang)=>lang==='ja'||lang==='ko'?localName?.(p.name_en,lang)||'':'';
// 紀念球：中文用官方「紀念球」。其他語言畫面若仍是英文名，把 Premier Ball 換成該語言官方球名。
export const PREMIER_BALL={ja:'プレミアボール',ko:'프리미어볼',vi:'Bóng Premier',th:'พรีเมียร์บอล',id:'Bola Premier',es:'Honor Ball',pt:'Bola Presenteada'};
export function withPremierBall(name,lang=getLocale()){const ball=PREMIER_BALL[lang];return ball&&name?String(name).replace(/Premier Balls?/g,ball):name}
// 偶像、硬搖滾皮卡丘：有官方裝扮名的語言用官方名。泰文查不到官方裝扮名，維持英文。
export const COSTUME_DISPLAY={
 'Pikachu (Pop Star)':{vi:'Pikachu Ngôi Sao Nhạc Pop',id:'Pikachu Idola',es:'Pikachu Superstar',pt:'Pikachu Pop Star'},
 'Pikachu (Rock Star)':{vi:'Pikachu Ngôi Sao Nhạc Rock',id:'Pikachu Bintang Rock',es:'Pikachu Roquera',pt:'Pikachu Rock Star'},
};
// 世界錦標賽 2026 皮卡丘：官網有的語言換成官方裝扮名，背景後半維持英文。越南文官網沒有這個活動頁，維持英文。
export const WORLDS_2026_COSTUME={
 en:'Pikachu (World Championships 2026) - San Francisco Background',
 th:'พิคาชู WCS 2026 - San Francisco Background',
 id:'Pikachu World Championship 2026 - San Francisco Background',
 es:'Pikachu con disfraz del Mundial 2026 - San Francisco Background',
 pt:'Pikachu do Campeonato Mundial 2026 - San Francisco Background',
};
export function withCostumeName(name,lang=getLocale()){
 if(name===WORLDS_2026_COSTUME.en&&WORLDS_2026_COSTUME[lang])return WORLDS_2026_COSTUME[lang];
 return COSTUME_DISPLAY[name]?.[lang]||name;
}
export const displayName=(p,lang=getLocale())=>local(p,lang)||withCostumeName(withPremierBall(productName(p,lang),lang),lang);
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
