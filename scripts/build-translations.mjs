// 把 storefront-translations.mjs 拆成每種語言一個檔案，給首頁和商店用。網址帶內容雜湊，改了翻譯不會讀到舊的。
import {mkdirSync,writeFileSync} from 'node:fs';import {createHash} from 'node:crypto';
import {additionalLocales,translationKeys,singularKeys,translatedLabel,singularLabel} from '../storefront-translations.mjs';
const pick=(keys,read)=>Object.fromEntries(keys.map(k=>[k,read(k)]).filter(([,v])=>v!==undefined));
export const localeFile=l=>JSON.stringify({labels:pick(translationKeys(),k=>translatedLabel(k,l)),one:pick(singularKeys(),k=>singularLabel(k,l))})+'\n';
export const translationFiles=()=>Object.fromEntries(additionalLocales.map(l=>[l,`i18n/${l}.json?v=h${createHash('sha256').update(localeFile(l)).digest('hex').slice(0,10)}`]));
export const filesModule=()=>`// 由 scripts/build-translations.mjs 產生，不要手動改。網址相對於 assets/。\nexport const TRANSLATION_FILES=${JSON.stringify(translationFiles())};\nexport const additionalLocales=Object.keys(TRANSLATION_FILES);\n`;
if(import.meta.url===`file://${process.argv[1]}`){const dir=new URL('../assets/i18n/',import.meta.url);mkdirSync(dir,{recursive:true});for(const l of additionalLocales)writeFileSync(new URL(l+'.json',dir),localeFile(l));writeFileSync(new URL('../translation-files.mjs',import.meta.url),filesModule());console.log('translations:',additionalLocales.length)}
