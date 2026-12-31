import {searchVariants} from './search-simplified.mjs';

// Preserve compact searches such as "ShinyPikachu" and let separate words match across fields.
export function normalizeSearchText(value){
 return String(value??'').normalize('NFKD').replace(/(\p{Script=Latin})\p{M}+/gu,'$1').normalize('NFC').toLowerCase().trim();
}
export function matchesSearchText(fields,query){
 return searchVariants(String(query??'')).some(q=>matchesQuery(fields,q));
}
function matchesQuery(fields,query){
 // 「Pokémon Champions」是冠軍色背的活動名稱（背景圖鑑 BG-0288），整段當成 champions 搜尋。
 const words=normalizeSearchText(query).replace(/pokemon\s*champions(?![a-z])/gu,'champions').split(/\s+/u).filter(Boolean);
 const text=withRenamed(normalizeSearchText(fields.join(' ')).replace(/[\s\-–—_]/gu,''));
 return words.every(word=>{const w=word.replace(/[\-–—_]/gu,'');return [w,...(SYNONYMS[w]??[])].some(v=>wordMatches(v,text))});
}
// 改過名的背景（2026-12-31）：文字裡有任何一個名字，就當成新舊名字都有。商品、圖鑑先後改名都搜得到同一批。
const RENAMED=[['冠軍色背','championbackground','champions聯名色背','pokemonchampionscelebration2026background'],['遠古復甦','昔日殘影']];
const withRenamed=text=>RENAMED.reduce((all,names)=>names.some(n=>text.includes(n))?all+'\n'+names.filter(n=>!text.includes(n)).join('\n'):all,text);
// A run-together Chinese query such as 「櫻花四季鹿」 also matches when it splits into two parts
// that both appear, so it behaves like 「櫻花 四季鹿」.
function wordMatches(word,text){
 if(text.includes(word))return true;
 if(word.length<3||word.length>16||!/\p{Script=Han}/u.test(word))return false;
 for(let i=1;i<word.length;i++)if(text.includes(word.slice(0,i))&&text.includes(word.slice(i)))return true;
 return false;
}
// Everyday alternatives people type for the same event or city.
// 萬博／世博 point at the 2025 Osaka Expo names only, not any "Expo" (Space Expo is a different place).
// 12/14：日文「万博」、簡體「世博会」、韓文「엑스포／만국박람회」也只對應大阪萬博，不對應一般的 Expo。
const OSAKA_EXPO=['萬博','expo2025','osakaexpo'];
const OSAKA_EXPO_WORDS=['万博','大阪万博','関西万博','大阪関西万博','大阪・関西万博','世博会','世博會','大阪世博','大阪世博会','大阪世博會','关西世博','關西世博','世界博览会','엑스포','오사카엑스포','만국박람회','세계박람회'];
// 12/15：英文名稱用單數「Champion Background」，搜複數「Champions」原本只會命中「World Championships」。
// 只補單複數、活動名稱「Pokémon Champions」及「冠軍背卡／冠軍背景」對應到冠軍色背（2026-12-31 起叫 Champions 聯名色背），不改排序。
// 「聯名背卡」是泛稱，刻意不放進同義詞（Jacky 12/15）。
const CHAMPION_BACKGROUND=['championbackground','冠軍色背'];
// 遊戲官方中文叫「背卡」「特別背卡」，店裡寫「背景」「色背」（2026-12-31）。只對應整個詞，「聯名背卡」不受影響。
const CARD=['背景','色背'],SPECIAL_CARD=['特殊背景','色背','specialbackground'];
const SYNONYMS={'背卡':CARD,'特別背卡':SPECIAL_CARD,'bersinar':['shiny','色違'],'champions':CHAMPION_BACKGROUND,'冠軍背卡':CHAMPION_BACKGROUND,'冠軍背景':CHAMPION_BACKGROUND,'世博':['萬博','expo2025','osakaexpo'],'萬博':['世博','expo2025','osakaexpo'],'世界博覽會':OSAKA_EXPO,...Object.fromEntries(OSAKA_EXPO_WORDS.map(w=>[w,OSAKA_EXPO])),'오사카':['大阪','osaka'],'三藩市':['舊金山','sanfrancisco'],'舊金山':['三藩市','sanfrancisco'],'洛杉機':['洛杉磯','losangeles'],'首爾':['seoul','서울'],'漢城':['首爾','seoul']};
