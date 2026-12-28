// 首頁打包：程式裡不帶翻譯字典，改成每種語言一個檔案（assets/i18n/<語言>.json），首頁只載目前語言。
// 字典原文仍在 storefront-translations.mjs 和 backgrounds-translations.mjs；其他頁面的打包方式不變。
import {existsSync,mkdirSync,readFileSync,writeFileSync} from 'node:fs';import {createHash} from 'node:crypto';import {fileURLToPath} from 'node:url';
import {additionalLocales,translatedLabel,singularLabel,rows,singular,backgroundLabels} from '../storefront-translations.mjs';
const root=new URL('../',import.meta.url);
const pick=(keys,find)=>Object.fromEntries(keys.map(k=>[k,find(k)]).filter(([,v])=>v!==undefined));
export const localeFile=l=>({labels:pick([...new Set([...Object.keys(rows),...Object.keys(backgroundLabels)])],k=>translatedLabel(k,l)),one:pick(Object.keys(singular),k=>singularLabel(k,l))});
export const localeFiles=()=>new Map(additionalLocales.map(l=>[`assets/i18n/${l}.json`,JSON.stringify(localeFile(l))]));
export const i18nVersion=(files=localeFiles())=>{const h=createHash('sha256');for(const text of files.values())h.update(text);return 'h'+h.digest('hex').slice(0,10)};
// index.html 裡提前下載字典的小段程式：網址和版本號要和首頁程式相同，瀏覽器才不會下載兩次。
const PRELOAD=/(assets\/i18n\/"\+l\+"\.json\?v=)[^"]+/;
export const stampPreload=(html,version)=>{if(!PRELOAD.test(html))throw Error('index.html 沒有提前下載字典的程式');return html.replace(PRELOAD,`$1${version}`)};
// 發布前檢查用：字典檔、首頁程式、首頁的提前下載是否同一版。
export function checkLocaleFiles(read,has=f=>existsSync(new URL(f,root))){const files=localeFiles(),version=i18nVersion(files),problems=[];
 for(const [f,text] of files)if(!has(f))problems.push(f+' 不存在，請重跑 npm run build');else if(read(f)!==text)problems.push(f+' 與翻譯內容不符，請重跑 npm run build');
 if(!read('assets/landing.bundle.js').includes(version))problems.push('首頁程式的字典版本不符，請重跑 npm run build');
 if(read('index.html').match(PRELOAD)?.[0].endsWith('='+version)!==true)problems.push('index.html 提前下載的字典版本不符，請重跑 npm run build');
 return problems}
export async function bundlePage(entry,outfile,version){const {build}=await import('esbuild');
 await build({entryPoints:[fileURLToPath(new URL(entry,root))],bundle:true,minify:true,format:'esm',target:'es2022',outfile,define:{__I18N_VERSION__:JSON.stringify(version)},
  plugins:[{name:'one-language',setup(b){b.onResolve({filter:/^\.\/storefront-translations\.mjs$/},()=>({path:fileURLToPath(new URL('storefront-translations-lazy.mjs',root))}))}}]})}
if(import.meta.url===`file://${process.argv[1]}`){const files=localeFiles(),version=i18nVersion(files);mkdirSync(new URL('assets/i18n/',root),{recursive:true});for(const [f,text] of files)writeFileSync(new URL(f,root),text);
 await bundlePage('landing.mjs',fileURLToPath(new URL('assets/landing.bundle.js',root)),version);
 const page=new URL('index.html',root),html=readFileSync(page,'utf8'),next=stampPreload(html,version);if(next!==html)writeFileSync(page,next);console.log('landing bundle built, dictionary',version)}
