// 語言分兩種記法：
// 「記住的語言」（localStorage）只有客人自己切換語言才會改；「這次造訪的語言」（sessionStorage，只在這個分頁）
// 跟著分享連結或 ?lang= 走，關掉分頁就沒有。瀏覽器擋住儲存時兩個都讀不到，改由站內連結帶語言。
export const LOCALE_KEY='wj_store_locale',VISIT_KEY='wj_visit_locale';
const use=(name,run)=>{try{return run(globalThis[name])??null}catch{return null}};
export const savedLocale=()=>use('localStorage',s=>s.getItem(LOCALE_KEY));
export const visitLocale=()=>use('sessionStorage',s=>s.getItem(VISIT_KEY));
export const saveLocale=l=>use('localStorage',s=>s.setItem(LOCALE_KEY,l));
export const saveVisitLocale=l=>use('sessionStorage',s=>s.setItem(VISIT_KEY,l));
// 點站內連結時，如果下一頁自己判斷不出這次的語言，就在連結補上 lang。儲存正常時只有另開新分頁需要。
const PAGE=/\/(?:index|shop|backgrounds|map|guide|checkout|account)\.html$/;
export function keepLinkLocale(current,resolve){
 if(typeof document==='undefined'||!document.addEventListener)return;
 const fix=e=>{const a=e.target?.closest?.('a[href]');if(!a||/^#/.test(a.getAttribute('href')))return;
  let u;try{u=new URL(a.href)}catch{return}
  if(u.origin!==new URL(location.href).origin||!PAGE.test(u.pathname)||u.searchParams.has('lang'))return;
  const next=resolve(a.target==='_blank'?null:visitLocale(),savedLocale());if(next===current())return;
  u.searchParams.set('lang',current());a.href=u.href};
 for(const type of ['click','auxclick','contextmenu'])document.addEventListener(type,fix,true);
}
