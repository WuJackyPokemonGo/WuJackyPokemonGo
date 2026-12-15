import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync}from'node:fs';
const read=f=>readFileSync(new URL('../'+f,import.meta.url),'utf8');
test('desktop atlas sidebar heading no longer repeats the 更多篩選 toggle (12/14)',async()=>{
 for(const f of ['backgrounds.html','map.html']){const h=read(f);assert.equal((h.match(/>更多篩選</g)||[]).length,1,f);assert.match(h,/<h2 class="filter-heading" data-zh="篩選條件" data-en="Filters">篩選條件<\/h2>/,f)}
 const {setLocale,tr}=await import('../storefront-locale.mjs');
 for(const l of ['ja','ko','vi','th','id','es','pt']){setLocale(l);const out=tr('篩選條件','Filters');assert.ok(out&&out!=='篩選條件'&&out!=='Filters',l+':'+out)}
 setLocale('zh');
});
