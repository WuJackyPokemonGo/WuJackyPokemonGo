// 結帳、會員、購買須知：把壓縮後的樣式直接放進 HTML，手機第一次畫面少等一次連線。
// 樣式只改 checkout.css、guide.css；npm run build 會更新 HTML 裡的 <style data-from>，測試會核對兩邊一致。
import {readFileSync,writeFileSync} from 'node:fs';
import {transformSync} from 'esbuild';
export const INLINE_CSS={'checkout.html':'checkout.css','checkout-review.html':'checkout.css','account.html':'checkout.css','guide.html':'guide.css'};
const root=new URL('../',import.meta.url),read=f=>readFileSync(new URL(f,root),'utf8');
export const pageCss=file=>{const css=transformSync(read(file),{loader:'css',minify:true}).code.trim();if(/<\/style|url\(/i.test(css))throw Error(`${file}: cannot be inlined`);return css};
export function inlinePageCss(html,file,css){
 const re=new RegExp(`<style data-from="${file.replace('.','\\.')}">[^<]*</style>`,'g');
 if((html.match(re)||[]).length!==1)throw Error(`<style data-from="${file}"> must appear once`);
 return html.replace(re,()=>`<style data-from="${file}">${css}</style>`);
}
if(import.meta.url===`file://${process.argv[1]}`){
 for(const [page,file] of Object.entries(INLINE_CSS)){const before=read(page),after=inlinePageCss(before,file,pageCss(file));if(after!==before)writeFileSync(new URL(page,root),after)}
 console.log('page styles inlined');
}
