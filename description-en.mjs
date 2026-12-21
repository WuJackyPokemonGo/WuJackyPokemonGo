// 第十階段 V4 P1-3：英文（及其他非中文）商品詳情。商品只有中文說明時，逐行翻譯固定句型；
// 看不懂的行原樣保留（不猜、不加承諾）。說明有 description_en 或整段固定翻譯時照用。
import {productDescription} from './storefront-locale.mjs';
import {SEARCH_SPECIES_NAMES} from './search-species-names.mjs';
import {accountNote} from './checkout-service.mjs';
const ZH_NUM={一:1,二:2,兩:2,三:3,四:4,五:5,六:6,七:7,八:8,九:9,十:10};
const num=s=>/^\d+$/.test(s)?Number(s):ZH_NUM[s]??NaN;
let zhToEn=null;
function species(name){if(!zhToEn){zhToEn=new Map();SEARCH_SPECIES_NAMES.forEach(row=>{if(row&&row[0]&&row[1])zhToEn.set(row[0],row[1])})}return zhToEn.get(String(name).trim())??null}
const GENDER_ALL='Gender cannot be chosen for this item. If you need a specific gender, please ask us first.';
const genderOne=en=>`Gender cannot be chosen for ${en}. If you need a specific gender, please ask us first.`;
// 一句（以「。」或行尾結束）裡的固定子句；回 null 表示這句看不懂，整行保留中文。
function clause(c){
 c=c.trim();if(!c)return '';
 if(/^(本商品)?暫不接受指定性別$/.test(c))return GENDER_ALL.split('.')[0]+'.';
 if(/^如有需求請先洽詢$/.test(c))return 'If you need a specific gender, please ask us first.';
 let m=/^其中(.+?)暫不接受指定性別$/.exec(c);if(m){const en=species(m[1]);return en?`Gender cannot be chosen for ${en}.`:null}
 m=/^套組含(異色)?(.+)各一隻$/.exec(c);if(m){const names=m[2].split('、').map(species);if(names.some(x=>!x))return null;return `The set includes one each of ${m[1]?'shiny ':''}${names.join(', ')}.`}
 m=/^([一二兩三四五六七八九十\d]+)隻皆為大師球$/.exec(c);if(m&&!Number.isNaN(num(m[1])))return `All ${num(m[1])} are in Master Balls.`;
 m=/^✨\s*全色違$/.exec(c);if(m)return '✨ All shiny';
 m=/^共\s*(\d+)\s*隻$/.exec(c);if(m)return `${m[1]} Pokémon in total`;
 return null}
// bilingual=true：說明裡另有英文行（例如「異色拉帝亞斯，冠軍背景，大師球。」下一行就是英文），
// 這時看不懂的中文句子交給那行英文，只補翻英文行沒有的固定句（例如指定性別）。
export function translateDescriptionLine(line,p,{bilingual=false}={}){
 const t=line.trim();if(!t||!/[\u4e00-\u9fff]/.test(t))return line;
 const all=/^✨\s*全色違，共\s*(\d+)\s*隻$/.exec(t);if(all)return `✨ All shiny, ${all[1]} Pokémon in total`;
 if(t.startsWith('📦')){const note=accountNote({...p,description:t});return note?note[1]:line}
 // 「本商品暫不接受指定性別，如有需求請先洽詢」這類整句
 if(/暫不接受指定性別，如有需求請先洽詢。?$/.test(t)&&/^本商品/.test(t))return GENDER_ALL;
 const sentences=t.split(/(?<=。)/).map(s=>s.replace(/。$/,''));const out=[];
 for(const s of sentences){const parts=s.split('，');const en=[];
  for(let i=0;i<parts.length;i++){
   // 「…暫不接受指定性別」＋「如有需求請先洽詢」併成一句
   if(i+1<parts.length&&/暫不接受指定性別$/.test(parts[i])&&/^如有需求請先洽詢$/.test(parts[i+1].trim())){const m=/^其中(.+?)暫不接受指定性別$/.exec(parts[i].trim());const sp=m?species(m[1]):null;if(m&&!sp)return line;en.push(m?genderOne(sp):GENDER_ALL);i++;continue}
   const r=clause(parts[i]);if(r===null){if(bilingual){en.length=0;en.push(null);break}return line}if(r)en.push(r)}
  if(en[0]===null){// 這句看不懂：只留同句裡的指定性別說明（英文行沒有這句）
   const g=/(?:^|，)(本商品)?暫不接受指定性別，如有需求請先洽詢$/.test(s)?GENDER_ALL:null;if(g)out.push(g);continue}
  out.push(en.join(' ').replace(/\s+/g,' ').trim())}
 return out.filter(Boolean).join(' ')}
export function localizedDescription(p,lang){const base=productDescription(p,lang);if(lang==='zh'||!p||base!==p.description)return base;
 const lines=String(p.description??'').split('\n'),bilingual=lines.some(l=>l.trim()&&!/[\u4e00-\u9fff]/.test(l)&&/[A-Za-z]{3}/.test(l));
 return lines.map(l=>translateDescriptionLine(l,p,{bilingual})).filter((l,i,a)=>!(l===''&&lines[i].trim()!=='')).join('\n')}
