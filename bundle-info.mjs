// 套組判斷與「每套交付」說明（第十階段 V3 P1-3）。
// 只依商品資料本身判斷：名稱寫明「套組／組合／一套／各一」或英文名寫 Set/Bundle，或名稱寫明 2 隻／款／種以上。
// 數量只取資料裡寫明的數字（名稱的「N隻」優先，其次「N款／N種」；組合包取說明裡「× n」加總），資料不足就不推算。
const ZH_NUM={一:1,二:2,兩:2,三:3,四:4,五:5,六:6,七:7,八:8,九:9,十:10};
function zhNumber(s){if(/^\d+$/.test(s))return Number(s);if(s.length===1)return ZH_NUM[s]??NaN;
 const m=/^([二三四五六七八九])?十([一二三四五六七八九])?$/.exec(s);if(!m)return NaN;return (m[1]?ZH_NUM[m[1]]:1)*10+(m[2]?ZH_NUM[m[2]]:0)}
function countBy(name,unit){const re=new RegExp('(\\d+|[一二兩三四五六七八九十]+)\\s*'+unit,'g');let best=NaN;for(const m of name.matchAll(re)){const n=zhNumber(m[1]);if(Number.isSafeInteger(n)&&n>=2&&!(n>=1900&&n<=2100))best=Number.isNaN(best)?n:Math.max(best,n)}return best}
export function bundleCount(p){const name=String(p?.name||'');
 const byHead=countBy(name,'隻');if(!Number.isNaN(byHead))return byHead;
 const byKind=Math.max(...['款','種','國','色'].map(u=>countBy(name,u)).map(n=>Number.isNaN(n)?-1:n));if(byKind>=2)return byKind;
 const items=[...String(p?.description||'').matchAll(/×\s*(\d+)/g)].map(m=>Number(m[1]));if(items.length&&/組合包|Bundle/i.test(name+' '+(p?.name_en||'')))return items.reduce((a,b)=>a+b,0);
 return null}
export function isBundle(p){if(!p)return false;const name=String(p.name||''),en=String(p.name_en||'');
 if(/套組|組合|一套|各一/.test(name)||/\b(Set|Bundle)\b/i.test(en))return true;
 const n=bundleCount(p);return Number.isSafeInteger(n)&&n>=2}
const ONE_EACH='📦 每隻寶可夢各 1 個帳號',SAME_ONE='📦 所有寶可夢均在同一個帳號內（共 1 個帳號）';
// 套組的交付說明：資料寫「每隻各 1 個帳號」→ 每套交付 N 個帳號；寫「同一個帳號內」→ 同一帳號內含 N 隻。沒有數量就回 null（沿用原說明）。
// V4.2：說明同時列「單區／單款」價格（例如 WJ-0009 單區 NT$100、四款一套 NT$300）時，一筆訂單是幾個帳號要看買哪一種，不自行推算，沿用原說明。
export function bundleDelivery(p,line){if(!isBundle(p))return null;if(/^單(區|款)[：:]/m.test(String(p.description||'')))return null;const n=bundleCount(p);if(!Number.isSafeInteger(n)||n<2)return null;
 if(line===ONE_EACH)return [`📦 每套交付 ${n} 個帳號（每隻寶可夢各 1 個帳號）`,`📦 Each set delivers ${n} accounts (one per Pokémon)`];
 if(line===SAME_ONE)return [`📦 每套 1 個帳號，同一帳號內含 ${n} 隻寶可夢`,`📦 Each set is 1 account holding all ${n} Pokémon`];
 return null}
