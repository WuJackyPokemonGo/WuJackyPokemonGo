// 商品圖標示和手機選單的九語文字。放在這裡而不是共用字典，結帳、會員、圖鑑和後台的打包檔就不會跟著變。
import {getLocale} from './storefront-locale.mjs';
import {MENU_TEXT} from './header-menu.mjs';
const LANGS=['zh','en','ja','ko','vi','th','id','es','pt'];
const TEXT={
 menu:MENU_TEXT,
 master:['大師球','Master Ball','マスターボール','마스터볼','Master Ball','มาสเตอร์บอล','Master Ball','Master Ball','Bola Mestra'],
 setOf:['{n} 隻一組','Set of {n}','{n}匹セット','{n}마리 세트','Bộ {n} con','ชุด {n} ตัว','Set isi {n}','Set de {n}','Kit com {n}'],
 set:['套組','Set','セット','세트','Trọn bộ','ชุดรวม','Set','Set','Kit']
};
export const showcaseKeys=()=>Object.keys(TEXT);
export const say=(key,lang=getLocale())=>TEXT[key]?.[Math.max(0,LANGS.indexOf(lang))];
// data-say 換文字，data-say-label 換 aria-label。改版前就開著的頁面可能還有已拿掉的文字：查不到就保持原樣。
export function applyShowcaseText(doc=document){
 for(const e of doc.querySelectorAll('[data-say]')){const text=say(e.dataset.say);if(text)e.textContent=text}
 for(const e of doc.querySelectorAll('[data-say-label]')){const text=say(e.dataset.sayLabel);if(text)e.setAttribute('aria-label',text)}
}
