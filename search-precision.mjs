// Precision constraints for the buyer catalog only. The general text matcher remains unchanged
// (the atlas and Claude's Champions / no-results / URL-sync work use it too).
import {matchesSearchText,normalizeSearchText} from './search-text.mjs';
import {allLocalPokemonNames} from './pokemon-names.mjs';
import {SEARCH_SPECIES_NAMES} from './search-species-names.mjs';

const validDex=n=>Number.isInteger(n)&&n>=1&&n<=1025;
const escapeRE=s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
const asciiBoundary=s=>/[a-z0-9]/u.test(s[0]??'')?'(?<![a-z0-9])':'';
const speciesNames=dex=>{
 const names=[...(SEARCH_SPECIES_NAMES[dex]??[]),...allLocalPokemonNames(dex)];
 // The official Chinese name uses the Roman numeral Ⅱ (Porygon2); accept the
 // common Arabic form as a single species token, never as dex #2.
 return [...names,...names.filter(name=>name.includes('Ⅱ')).map(name=>name.replace(/Ⅱ/gu,'2'))];
};
// Lazily construct the lookup only for catalog search. Other entry points
// import storefront-service for unrelated helpers and must not carry the names table.
let speciesIndexCache;
function speciesIndex(){
 if(speciesIndexCache)return speciesIndexCache;
 // Longest species first: Mewtwo must not be parsed as Mew + "two".
 const lexicon=SEARCH_SPECIES_NAMES.flatMap((row,dex)=>row?speciesNames(dex).map(name=>[normalizeSearchText(name),dex]):[])
  .sort((a,b)=>b[0].length-a[0].length);
 const byName=new Map(lexicon);
 const patterns=lexicon.map(([name,dex])=>({dex,name,re:new RegExp(asciiBoundary(name)+escapeRE(name)+(/[a-z0-9]$/u.test(name)?'(?![a-z0-9])':''),'gu')}));
 speciesIndexCache={byName,patterns,numeric:lexicon.map(([name])=>name).filter(name=>/\d/u.test(name))};
 return speciesIndexCache;
}
function takeSpecies(text){
 const ids=new Set();
 for(const {dex,name,re} of speciesIndex().patterns){
  if(!text.includes(name))continue;
  text=text.replace(re,()=>{ids.add(dex);return ' '});
 }
 return {ids:[...ids],rest:text.trim()};
}

// Parse full phrases (including negatives) before the generic matcher can split Han text
// or combine separate fields. Latin phrases use boundaries so Male is not part of Female.
// 日文的オス、メス要單獨成詞：ラティオス（拉帝歐斯）名字裡的オス不是性別。
const rules=[
 ['ball','nonmaster',/(?<![a-z0-9])(?:non[\s-]*master\s*balls?|not\s+(?:a\s+)?master\s*balls?)(?![a-z0-9])|非大[師师]球(?:種|种)?|非マスターボール/gu],
 ['ball','random',/(?<![a-z0-9])random\s*balls?(?:\s*types?)?(?![a-z0-9])|[隨随][機机]球(?:種|种)?|ランダム(?:な)?ボール/gu],
 ['ball','master',/(?<![a-z0-9])master\s*balls?(?![a-z0-9])|大[師师]球(?:種|种)?|マスターボール/gu],
 ['ball','premier',/(?<![a-z0-9])premier\s*balls?(?![a-z0-9])|[紀纪]念球(?:種|种)?|白球|プレミアボール/gu],
 ['ball','safari',/(?<![a-z0-9])safari\s*balls?(?![a-z0-9])|狩[獵猎]球|サファリボール/gu],
 ['ball','poke',/(?<![a-z0-9])(?:poke\s*balls?|red\s*balls?)(?![a-z0-9])|[紅红]球|精[靈灵]球|モンスターボール/gu],
 ['ball','great',/(?<![a-z0-9])great\s*balls?(?![a-z0-9])|超[級级]球|スーパーボール/gu],
 ['ball','ultra',/(?<![a-z0-9])ultra\s*balls?(?![a-z0-9])|高[級级]球|ハイパーボール/gu],
 ['ball','beast',/(?<![a-z0-9])beast\s*balls?(?![a-z0-9])|究[極极]球|ウルトラボール/gu],
 ['size','xxl',/(?<![a-z0-9])xxl(?![a-z0-9])/gu],
 ['size','xxs',/(?<![a-z0-9])xxs(?![a-z0-9])/gu],
 ['size','xl',/(?<![a-z0-9])xl(?![a-z0-9])/gu],
 ['size','xs',/(?<![a-z0-9])xs(?![a-z0-9])/gu],
 ['gender','female',/(?<![a-z0-9])female(?![a-z0-9])|雌性|(?<![ァ-ヶー])メス(?![ァ-ヶー])|♀|(?<![\p{Script=Han}a-z0-9])母(?![\p{Script=Han}a-z0-9])/gu],
 ['gender','male',/(?<![a-z0-9])male(?![a-z0-9])|雄性|(?<![ァ-ヶー])オス(?![ァ-ヶー])|♂|(?<![\p{Script=Han}a-z0-9])公(?![\p{Script=Han}a-z0-9])/gu],
];
function takeSpecs(text){
 const found=[];
 for(const [category,value,re] of rules)text=text.replace(re,()=>{found.push([category,value]);return ' '});
 return {found,rest:text};
}
const mergeSpecs=(...lists)=>[...new Map(lists.flat().map(item=>[item.join(':'),item])).values()];
const ballSpecific=v=>!['nonmaster','random','master'].includes(v);
function resolveSpecs(found){
 const out={};
 for(const category of ['ball','size','gender']){
  const v=[...new Set(found.filter(item=>item[0]===category).map(item=>item[1]))];
  if(v.length===1)out[category]=v[0];
  // An explicit non-Master label agrees with a known, specific other ball.
  else if(category==='ball'&&v.length===2&&v.includes('nonmaster')&&v.some(ballSpecific))out.ball=v.find(ballSpecific);
 }
 return out;
}
function specFits(actual,[category,value]){
 if(category==='ball'&&value==='nonmaster')return actual.ball==='nonmaster'||(!!actual.ball&&ballSpecific(actual.ball));
 return actual[category]===value;
}
function insideSpeciesName(text,offset,token){
 for(const name of speciesIndex().numeric){
  let at=text.indexOf(name);
  while(at>=0){if(at<=offset&&offset+token.length<=at+name.length)return true;at=text.indexOf(name,at+1)}
 }
 return false;
}
function cleanYearContext(text,offset,token){
 // Keep explicitly contextual numerical text (e.g. "Lv. 15", "2026" in an activity,
 // "3 隻"). A standalone number in the supported dex range remains a dex constraint.
 const before=text.slice(0,offset),after=text.slice(offset+token.length);
 return /(?:lv\.?|level|nt\$|\$|ntd)\s*$/iu.test(before)||/^\s*(?:隻|件|帳|款|組|年|月|日|元|%|匹|種|周年|마리|종|주년|pokemon\s+set)/iu.test(after);
}
// 簡體查詢會輪流比對原文和繁體寫法，所以記住最近三個。
const compiledCache=new Map();
function compileQuery(term){
 if(compiledCache.has(term))return compiledCache.get(term);
 // Keep compact Latin combinations such as BagonMasterBall when a recognized
 // species is immediately before/after a complete specification.
 let text=term;
 for(const {name} of speciesIndex().patterns){
  if(!/^[a-z]/.test(name))continue;
  if(text.startsWith(name)&&text.length>name.length){
   const suffix=text.slice(name.length);
   if(takeSpecs(suffix).found.length){text=name+' '+suffix;break}
  }
  if(text.endsWith(name)&&text.length>name.length){
   const prefix=text.slice(0,-name.length);
   if(takeSpecs(prefix).found.length){text=prefix+' '+name;break}
  }
 }
 const sku=[],dex=[];
 let invalid=false;
 text=text.replace(/(?<![a-z0-9])wj[\s\-–—_]*(\d{1,4})(?![a-z0-9])/gu,(_m,n)=>{sku.push(n);return ' '});
 text=text.replace(/(?<![a-z0-9])#(\d+)(?![a-z0-9])/gu,(_m,n)=>{if(validDex(Number(n)))dex.push(Number(n));else invalid=true;return ' '});
 const pureNumber=/^\d+$/u.test(term);
 text=text.replace(/(?<![a-z0-9#])[0-9]+(?![a-z0-9])/gu,(m,off,src)=>{
  const n=Number(m);
  if(cleanYearContext(src,off,m)||insideSpeciesName(src,off,m))return m;
  if(validDex(n)){dex.push(n);return ' '}
  // Keep a year in ordinary compound activity searches, not as a standalone dex.
  if(pureNumber){invalid=true;return ' '}
  return m;
 });
 let sameAccount=false;
 text=text.replace(/同一個帳號|同一個账号|同帳|同帐|(?<![a-z0-9])same\s*account(?![a-z0-9])|同一アカウント/gu,()=>{sameAccount=true;return ' '});
 const first=takeSpecs(text);
 const species=takeSpecies(first.rest);
 // Chinese attached gender e.g. 伊布母 is recognizable after its species is removed.
 const second=takeSpecs(species.rest);
 const found=mergeSpecs(first.found,second.found);
 const precise=!!(found.length||dex.length||sku.length||sameAccount||invalid);
 const compiled={term,sku,dex:[...new Set(dex)],species:species.ids,rest:second.rest.trim(),found,sameAccount,precise,invalid,pureNumber};
 if(compiledCache.size>2)compiledCache.delete(compiledCache.keys().next().value);
 compiledCache.set(term,compiled);
 return compiled;
}

function declaredDex(p){
 const explicit=Array.isArray(p.dex_numbers)&&p.dex_numbers.length>0;
 const raw=[p.dex,...(p.dex_numbers??[])];
 // Older rows may carry exact numeric species aliases instead of dex_numbers.
 if(!explicit)raw.push(...(p.aliases??[]).map(normalizeSearchText).filter(a=>/^#?\d+$/u.test(a)).map(a=>a.replace('#','')));
 return [...new Set(raw.filter(n=>n!==null&&n!==''&&n!==undefined).map(Number).filter(validDex))];
}
function memberRows(p){
 // Only the explicit line-per-member format: never infer a member/spec from prose,
 // delivery notes or a mention of a bonus item. Preserve duplicate-species rows.
 const rows=[];
 for(const raw of String(p.description??'').split(/\r?\n/u)){
  const match=raw.match(/^\s*[・•·]\s*(.+?)\s*[×xX]\s*([1-9]\d*)\s*$/u);
  if(!match)continue;
  const namePart=match[1].replace(/[（(].*$/u,'').trim().replace(/^(?:(?:異色|色違|超極巨化|極巨化|shiny\s+|dynamax\s+|gigantamax\s+)\s*)+/iu,'').trim();
  const id=speciesIndex().byName.get(normalizeSearchText(namePart));
  rows.push({dex:id??null,text:match[1],names:[namePart,...(id?speciesNames(id):[])],spec:resolveSpecs(explicitSpecs([match[1]]))});
 }
 return rows;
}
// Exclude prospective/conditional wording from specification evidence. Explicit
// titles and individual member descriptions are stronger than broad category tags.
const uncertain=/[?？]|不保證|不一定|不確定|未確認|待確認|未確定|未定|未指定|(?:球種|球型|球種為|球)未知|不指定|不含|不是|沒有|無(?=大師球|紀念球|紅球|白球)|可能|可指定|可選|若需|如需|如有需求|詢問|請先|ではない|不明|not guaranteed|not specified|not confirmed|may be|could be|\b(?:ask|choose|optional|unknown|unspecified|possible|no(?=\s+\w+\s*balls?\b)|unconfirmed|undecided|tbd)\b/iu;
function explicitSpecs(fields){
 return mergeSpecs(...fields.filter(Boolean).map(field=>String(field).split(/[。；;!\n]/u)
   .filter(part=>!uncertain.test(part)).flatMap(part=>takeSpecs(normalizeSearchText(part)).found)));
}
function exactAliasEvidence(p){
 // A declared non-Master or random-ball alias is meaningful. Do not let fuzzy
 // aliases or a shared XXL/XXS tag create a guaranteed size or a named ball.
 return (p.aliases??[]).map(normalizeSearchText).flatMap(a=>{
  const x=takeSpecs(a);
  return x.found.length===1&&!x.rest.trim()&&['nonmaster','random'].includes(x.found[0][1])?x.found:[];
 });
}
function singleSpecs(p,ids){
 const firstLines=String(p.description??'').split(/\r?\n/u).filter(Boolean);
 // Only a line which explicitly begins with the relevant species / Shiny species.
 const leading=ids.flatMap(speciesNames).map(normalizeSearchText);
 const descriptionEvidence=firstLines.filter(line=>{
  const n=normalizeSearchText(line).replace(/^(?:異色|色違|shiny\s+|dynamax\s+|gigantamax\s+|超極巨化|極巨化)/u,'').trim()
   .replace(/^(?:female|male)\s+/u,'');
  return leading.some(name=>name&&n.startsWith(name));
 });
 return resolveSpecs(mergeSpecs(explicitSpecs([p.name,p.name_en,...descriptionEvidence]),exactAliasEvidence(p)));
}
function wholeSetSpecs(p){
 // Only whole-bundle declarations: a final "(Master Ball Set)" or
 // "(大師球)" on a title identifying a set, or "六隻皆為大師球".
 const common=[];
 for(const value of [p.name,p.name_en]){
  const text=normalizeSearchText(value);
  const m=text.match(/\(([^()]*)\)\s*$/u);
  if(m&&/套組|組合包|各一|\b(?:set|bundle)\b/u.test(text)){
   const suffix=takeSpecs(m[1]);
   // Only simple whole-set suffixes, never a named member's ball or a question.
   const countAndSetOnly=/^(?:[\s\d一二三四五六七八九十兩隻只款]|套組|組合包|set|bundle|species|pokemon)*$/u;
   if(suffix.found.length===1&&suffix.found[0][0]==='ball'&&countAndSetOnly.test(suffix.rest))common.push(...suffix.found);
  }
 }
 for(const line of String(p.description??'').split(/[。；;!\n]/u)){
  // Select only the actual "all" clause; e.g. the following gender caveat
  // must not erase a confirmed whole-set ball declaration.
  const match=line.match(/(?:[隻只]皆為|[隻只]均為|全(?:部|數)(?:均|皆)?為|\ball\b[^,，]{0,20}?(?:are|in|have|with)\s+)([^,，。；;]+)/iu);
  if(match)common.push(...explicitSpecs([match[1]]).filter(([category])=>category==='ball'));
 }
 // WJ-0351 style set explicitly declared "random ball types" in aliases.
 // This is not a claim that any specified ball is present.
 common.push(...exactAliasEvidence(p));
 return resolveSpecs(common);
}
function candidates(p,rows,ids){
 if(rows.length)return rows;
 const inferred=ids.length?ids:takeSpecies(normalizeSearchText([p.name,p.name_en].filter(Boolean).join(' '))).ids;
 const bundle=inferred.length>1||/套組|組合包|各一|\b(?:bundle|set)\b|每隻寶可夢各\s*1\s*個帳號/iu.test([p.name,p.name_en,p.description].join(' '));
 const spec=bundle?wholeSetSpecs(p):singleSpecs(p,inferred);
 return (inferred.length?inferred:[null]).map(dex=>({dex,names:dex?speciesNames(dex):[],text:'',spec}));
}
function matchGeneral(fields,text){
 if(!text.trim())return true;
 if(matchesSearchText(fields,text))return true;
 // Explicit Japanese/Korean cherry-blossom equivalents keep the existing
 // bilingual activity search without rewriting the shared synonyms table.
 const translated=text.replace(/桜|벚꽃/gu,'櫻花');
 return translated!==text&&matchesSearchText(fields,translated);
}
const sameAccountEvidence=p=>/同一個帳號|同一個账号|(?:^|[（(\s])同帳(?:$|[）)\s])|same\s*account/iu.test([p.name,p.name_en,p.description].join(' '));
function memberShared(p){
 // Avoid broadcasting product-wide member tags/aliases to every member
 // of a mixed bundle. Product type, exact SKU and explicit all-shiny note are shared.
 const fields=[p.sku,'套組 組合包 Bundle Set'];
 if(sameAccountEvidence(p))fields.push('同帳 同一個帳號 Same account');
 if(/全色違|全異色|all shiny/i.test(p.description??''))fields.push('全色違 異色 Shiny');
 return fields;
}
export function matchesPreciseProductSearch(p,term,legacyFields){
 if(!term)return true;
 const q=compileQuery(term),rows=memberRows(p),ids=declaredDex(p);
 const matchedIds=[...new Set([...ids,...rows.map(r=>r.dex).filter(validDex)])];
 // Preserve legacy numeric SKUs, and precise standalone dex. No numeric alias
 // or substring can turn an event year into a species ID.
 if(q.pureNumber)return matchedIds.includes(Number(term))||normalizeSearchText(p.sku)===term;
 if(q.invalid)return false;
 if(q.sku.length){
  const sku=normalizeSearchText(p.sku).match(/^wj-(\d+)$/u)?.[1]??'';
  if(!q.sku.every(n=>n.length===4?sku===n:sku.startsWith(n)))return false;
 }
 if(q.sameAccount&&!sameAccountEvidence(p))return false;
 if(!q.precise&&!rows.length)return matchGeneral(legacyFields,term);
 // Without a specification, allow ordinary bundle browsing across its
 // member list; a single named member plus extra words must match its row.
 if(rows.length&&!q.precise&&(q.species.length!==1||!q.rest.trim())){
  return matchGeneral([...legacyFields,...memberShared(p),...rows.flatMap(r=>[r.text,...r.names])],term);
 }
 const requested=[...new Set([...q.dex,...q.species])];
 if(requested.length>1)return false;
 return candidates(p,rows,ids).some(candidate=>{
  if(requested.length&&candidate.dex!==requested[0])return false;
  if(!q.found.every(constraint=>specFits(candidate.spec,constraint)))return false;
  return matchGeneral(rows.length?[...memberShared(p),candidate.text,...candidate.names]:[...legacyFields,...candidate.names],q.rest);
 });
}
