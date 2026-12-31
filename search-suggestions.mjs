import {normalizeSearchText} from './search-text.mjs';
import {searchMatch} from './storefront-service.mjs';

// 搜尋 0 件時顯示的可點選建議（GPT 12/15 提案，Claude 整合）。
// Jacky 日後只需維護這裡的建議清單；這裡只是「建議」，不是同義詞，
// 所以「聯名背卡」本身仍是 0 件，只建議、不直接列出（Jacky 12/15）。
const LEGO={zh:'樂高聯名',en:'LEGO'};
const CHAMPION={zh:'Champions 聯名色背',en:'Champions Celebration'};
const BACKGROUND={zh:'背景',en:'Background'};
const SHINY={zh:'色違',en:'Shiny'};
const RULES=[
 {queries:['聯名背卡','聯名背景','collaboration background'],suggestions:[LEGO,CHAMPION]},
];
const DEFAULT=[BACKGROUND,SHINY];
const key=s=>normalizeSearchText(s).replace(/\s+/gu,' ');

export function getSearchSuggestions(query,{products=[],resultCount=0,locale='zh'}={}){
 const q=key(query);
 if(!q||resultCount!==0||!products.length)return [];
 const rule=RULES.find(r=>r.queries.some(v=>key(v)===q));
 const terms=(rule?.suggestions??DEFAULT).map(s=>locale==='zh'?s.zh:s.en);
 // 不顯示原詞、重複詞，或在目前篩選條件下仍是 0 件的建議。
 return [...new Set(terms)].filter(term=>key(term)!==q&&products.some(p=>searchMatch(p,term)));
}

export function applySearchSuggestion(input,term){
 input.value=term;
 input.dispatchEvent(new Event('input',{bubbles:true}));
}
