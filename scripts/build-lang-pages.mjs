// 語言短網址：wujacky.com/ja → 首頁日文（?lang=ja）。保留其他參數（例如 src 來源追蹤）。
import {mkdirSync,writeFileSync} from 'node:fs';
export const LANGS=['zh','en','ja','ko','vi','th','id','es','pt'];
export function langPage(lang){
 if(!LANGS.includes(lang))throw Error('Unsupported language');
 return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,follow"><title>Wu Jacky Pokémon GO</title><link rel="canonical" href="https://wujacky.com/?lang=${lang}"><meta http-equiv="refresh" content="0;url=../?lang=${lang}"><script>const u=new URL('../',location.href);new URLSearchParams(location.search).forEach((v,k)=>{if(k!=='lang')u.searchParams.set(k,v)});u.searchParams.set('lang','${lang}');location.replace(u.href)</script></head><body><a href="../?lang=${lang}">Wu Jacky Pokémon GO</a></body></html>\n`;
}
if(import.meta.url===`file://${process.argv[1]}`){
 for(const lang of LANGS){const dir=new URL(`../${lang}/`,import.meta.url);mkdirSync(dir,{recursive:true});writeFileSync(new URL('index.html',dir),langPage(lang))}
 console.log('language pages:',LANGS.length);
}
