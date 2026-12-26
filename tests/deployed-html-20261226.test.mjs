// 部署當下已經打開舊頁面的客人，會拿到舊 HTML 配新程式（?v= 只是查詢字串，擋不住）。
// 舊 HTML 沒有的元素，程式要先確認存在再用，否則整頁停擺。實際畫面另跑 scripts/old-html-check.cjs。
import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync,existsSync} from 'node:fs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8'),{pages}=JSON.parse(read('tests/fixtures/deployed-ids.json'));
const ENTRY={'index.html':'landing.mjs','shop.html':'storefront.mjs','checkout.html':'checkout.mjs','account.html':'account.mjs','backgrounds.html':'backgrounds.mjs','map.html':'backgrounds.mjs','guide.html':'guide.mjs','admin.html':'cloud-admin.mjs'};
const deps=(f,seen=new Set())=>{if(seen.has(f)||!existsSync(new URL('../'+f,import.meta.url)))return seen;seen.add(f);for(const m of read(f).matchAll(/(?:from\s*|import\s*\(?\s*)['"]\.\/([\w-]+\.mjs)['"]/g))deps(m[1],seen);return seen};
const strip=s=>s.replace(/^\s*\/\/.*$/gm,'');
// 沒有保護的用法：$('x').y、$('x')[…]，或存進變數後沒有先判斷就用
export function unguarded(code,id){
 const q=id.replace(/[-]/g,'\\-'),get=`(?:\\$|(?:doc|document)\\.getElementById)\\(['"\`]${q}['"\`]\\)`,out=[];
 for(const m of code.matchAll(new RegExp(get+'(?=[.\\[])','g'))){const before=code.slice(Math.max(0,m.index-120),m.index);if(!new RegExp(get+'&&(?:!?[^;]*)$').test(before)&&!new RegExp('if\\('+get+'\\)[^;}]*$').test(before))out.push(code.slice(m.index,m.index+50))}
 for(const m of code.matchAll(new RegExp('([\\w$]+)='+get+'(?![.?&\\w])','g'))){const v=m[1].replace('$','\\$'),after=code.slice(m.index,m.index+500);if(!new RegExp(`(?:if\\(!?${v}[)&|]|!${v}\\b|\\b${v}\\?\\.|\\b${v}&&|\\b${v}\\?\\?)`).test(after))out.push(after.slice(0,50))}
 return out}
test('舊 HTML 沒有的元素，新程式都先確認存在再用',()=>{
 const bad=[];
 for(const [page,entry] of Object.entries(ENTRY)){const old=new Set(pages[page]);assert.ok(old.size,page);
  const added=[...new Set([...read(page).matchAll(/\bid="([\w-]+)"/g)].map(m=>m[1]))].filter(id=>!old.has(id));
  for(const f of deps(entry))for(const id of added)for(const hit of unguarded(strip(read(f)),id))bad.push(`${page} ← ${f}：${hit}`)}
 assert.deepEqual([...new Set(bad)],[]);
});
test('檢查方法本身抓得到沒有保護的寫法',()=>{
 for(const c of ["$('x').hidden=true","const b=$('x');b.hidden=true","const b=$('x');b.hidden=y;if(b.hidden)return","document.getElementById('x').onclick=f"])assert.equal(unguarded(c,'x').length,1,c);
 for(const c of ["$('x')?.focus()","const b=$('x');if(b)b.hidden=true","const b=$('x');if(!b)return;b.hidden=true","$('x')&&go($('x'))","if($('x'))$('x').hidden=true"])assert.deepEqual(unguarded(c,'x'),[],c);
});
