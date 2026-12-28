// 首頁和商店用的翻譯字典：中文、英文寫在程式裡，其他語言用到才下載（assets/i18n/<語言>.json）。
// 內容由 scripts/build-translations.mjs 從 storefront-translations.mjs 產生；打包時用 --conditions=split-locales 換成這一份（見 package.json 的 imports）。
import {TRANSLATION_FILES} from './translation-files.mjs';
export {additionalLocales} from './translation-files.mjs';
const loaded=new Map(),loading=new Map();
const labelIn=(part,key,locale)=>{const d=loaded.get(locale)?.[part];return d&&Object.hasOwn(d,key)?d[key]:undefined};
export const translatedLabel=(key,locale)=>labelIn('labels',key,locale);
export const singularLabel=(key,locale)=>labelIn('one',key,locale);
export const localeReady=locale=>!Object.hasOwn(TRANSLATION_FILES,locale)||loaded.has(locale);
// 回傳 true＝可以用了。讀不到、內容不完整或超過時間都回 false，下次再試，不會卡住頁面。
export function loadLocale(locale,{fetchImpl=globalThis.fetch,base=import.meta.url,wait=10000}={}){
 if(localeReady(locale))return Promise.resolve(true);
 if(!loading.has(locale)){const stop=new AbortController(),timer=setTimeout(()=>stop.abort(),wait);
  loading.set(locale,(async()=>{try{const r=await fetchImpl(new URL(TRANSLATION_FILES[locale],base).href,{signal:stop.signal});if(!r.ok)return false;const d=await r.json();if(!d?.labels||!d.one)return false;loaded.set(locale,d);return true}catch{return false}finally{clearTimeout(timer);loading.delete(locale)}})())}
 return loading.get(locale)}
