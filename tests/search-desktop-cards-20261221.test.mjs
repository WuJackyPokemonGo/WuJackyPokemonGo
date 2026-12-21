// V4.3 Claude（Dot V4.3 P1）：桌機（≥1025 寬）搜尋結果也改橫式卡片，名稱和價格回到首屏。
// 只在搜尋狀態（body.catalog-searching）生效；一般瀏覽的直式大圖卡不變。
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const css=readFileSync(new URL('../site-refresh.css',import.meta.url),'utf8');
const block=query=>{
 const start=css.indexOf(`@media(${query}){`);
 assert.ok(start>=0,`missing @media(${query})`);
 let depth=0;
 for(let i=css.indexOf('{',start);i<css.length;i++){
  if(css[i]==='{')depth++;
  else if(css[i]==='}'&&--depth===0)return css.slice(start,i+1);
 }
 throw Error('unclosed block');
};
const rules=text=>text.split('\n').map(s=>s.trim()).filter(s=>s.startsWith('body.shop-page.catalog-searching #products'));

test('desktop search results use the same horizontal card rules as ≤1024',()=>{
 const tablet=rules(block('max-width:1024px')).filter(r=>!r.includes('#products.grid{'));
 const desktop=rules(block('min-width:1025px'));
 assert.ok(tablet.length>=7,'tablet rules found');
 for(const r of tablet)assert.ok(desktop.includes(r),'desktop block repeats: '+r);
});

test('desktop search grid only picks the number of columns',()=>{
 const grid=rules(block('min-width:1025px')).filter(r=>r.includes('#products.grid{'));
 assert.deepEqual(grid,['body.shop-page.catalog-searching #products.grid{grid-template-columns:repeat(auto-fill,minmax(400px,1fr))}']);
});

test('every desktop rule is scoped to the search state',()=>{
 const body=block('min-width:1025px').split('\n').slice(1,-1).map(s=>s.trim()).filter(Boolean);
 for(const line of body)assert.match(line,/^body\.shop-page\.catalog-searching #products/);
});
