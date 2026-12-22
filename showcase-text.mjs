// 展示效果專用的九語文字。放在這裡而不是共用字典，結帳、會員、圖鑑和後台的打包檔就不會跟著變。
import {getLocale} from './storefront-locale.mjs';
const LANGS=['zh','en','ja','ko','vi','th','id','es','pt'];
const TEXT={
 menu:['選單','Menu','メニュー','메뉴','Menu','เมนู','Menu','Menú','Menu'],
 skip:['略過','Skip','スキップ','건너뛰기','Bỏ qua','ข้าม','Lewati','Saltar','Pular']
};
export const showcaseKeys=()=>Object.keys(TEXT);
export const say=(key,lang=getLocale())=>TEXT[key][Math.max(0,LANGS.indexOf(lang))];
// data-say 換文字，data-say-label 換 aria-label
export function applyShowcaseText(doc=document){
 for(const e of doc.querySelectorAll('[data-say]'))e.textContent=say(e.dataset.say);
 for(const e of doc.querySelectorAll('[data-say-label]'))e.setAttribute('aria-label',say(e.dataset.sayLabel));
}
