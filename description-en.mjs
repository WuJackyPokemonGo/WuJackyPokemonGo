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
// V4.2：套組明細與固定說明行。詞彙取自本站既有英文商品名（紫黑＝Dark Skies、水墨背景＝GO Fest 2026 Global、國民信託＝National Trust 等）；
// 表裡沒有的詞整行保留中文，不猜。價格、數量、帳號數一律照原文數字，不推算。
const ATTR={'英國國民信託背景':'National Trust background','英國國民信託':'National Trust','紫黑背景':'Dark Skies background','倫敦背景':'London background','洛杉磯背景':'Los Angeles background',
 '庫爾塔裝扮':'Kurta costume','印度光之祭典背景':'India Festival of Lights background','水墨背景':'GO Fest 2026 Global background','藍隊背景':'Team Mystic background','蝴蝶結裝扮':'Bow costume','裝扮款':'costume',
 '紅球':'Poké Ball','精靈球（紅白）':'Poké Ball','公':'Male','母':'Female'};
const FORM={'超極巨化':'Gigantamax ','極巨化':'Dynamax '};
function itemLine(t){const m=/^・\s*(超極巨化|極巨化)?([^（×]+?)\s*(?:（(.+)）)?\s*×\s*(\d+)$/.exec(t);if(!m)return null;const sp=species(m[2]);if(!sp)return null;
 const attrs=m[3]?m[3].split('，').map(a=>a.trim()).map(a=>/[\u4e00-\u9fff]/.test(a)?ATTR[a]??null:a):[];if(attrs.some(a=>a===null))return null;
 return `・${m[1]?FORM[m[1]]:''}${sp}${attrs.length?' ('+attrs.join(', ')+')':''} × ${m[4]}`}
const FIXED_LINES={'圖為示意，球種非大師球':'Image for illustration only. Not in a Master Ball.','不含畫龍點睛':'Does not include Dragon Ascent.',
 '爆炸頭髮色對照：':'Afro colors by region:','馬來西亞・吉隆坡：藍綠色':'Kuala Lumpur, Malaysia: teal','台灣・台北：粉紅色':'Taipei, Taiwan: pink','新加坡：藍色':'Singapore: blue','菲律賓・馬尼拉：紅色':'Manila, Philippines: red',
 '以上為四款爆炸頭髮色，各款附對應地區背景。泰國曼谷橘色款另列為即將推出，不包含在本四色套組。':'These are the four afro colors; each comes with its matching location background. The orange Bangkok, Thailand version is listed separately as coming soon and is not included in this four-color set.'};
function fixedLine(t){if(FIXED_LINES[t])return FIXED_LINES[t];
 let m=/^單區[：:]\s*NT\$\s*(\d+)$/.exec(t);if(m)return `Single region: NT$ ${m[1]}`;
 m=/^([一二兩三四五六七八九十\d]+)款一套[：:]\s*NT\$\s*(\d+)$/.exec(t);if(m&&!Number.isNaN(num(m[1])))return `Set of ${num(m[1])}: NT$ ${m[2]}`;
 m=/^套組內容（(\d+)款）$/.exec(t);if(m)return `Set contents (${m[1]} versions)`;
 m=/^(\d+\.\s*)[^（]*[\u4e00-\u9fff][^（]*（([^（）\u4e00-\u9fff]+)）$/.exec(t);if(m)return m[1]+m[2];// 「1. 英國曼徹斯特（Manchester, United Kingdom）」→ 原文已附英文
 m=/^☄️\s*(.+?)另附隕石\s*(\d+)\s*顆$/.exec(t);if(m){const sp=species(m[1]);if(sp)return `☄️ ${sp} also comes with ${m[2]} Meteorite${m[2]==='1'?'':'s'}`}
 return itemLine(t)}
// bilingual=true：說明裡另有英文行（例如「異色拉帝亞斯，冠軍背景，大師球。」下一行就是英文），
// 這時看不懂的中文句子交給那行英文，只補翻英文行沒有的固定句（例如指定性別）。
export function translateDescriptionLine(line,p,{bilingual=false}={}){
 const t=line.trim();if(!t||!/[\u4e00-\u9fff]/.test(t))return line;
 const all=/^✨\s*全色違，共\s*(\d+)\s*隻$/.exec(t);if(all)return `✨ All shiny, ${all[1]} Pokémon in total`;
 if(t.startsWith('📦')){const note=accountNote(String(p?.description||'').includes(t)?p:{...p,description:t});return note?note[1]:line}
 const fixed=fixedLine(t);if(fixed)return fixed;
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
