// 圖片延遲載入：loading='lazy' 與 referrerPolicy 要在設定 src 之前（之後才設，瀏覽器可能已開始下載並帶出 referrer）。12/16
import test from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';
const read=f=>readFile(new URL('../'+f,import.meta.url),'utf8');
test('商品卡片、背景圖鑑、地圖：lazy 與 no-referrer 都在 src 之前',async()=>{
 for(const f of ['storefront.mjs','backgrounds.mjs','backgrounds-map.mjs']){const s=await read(f);
  for(const m of s.matchAll(/img\.src=[^;]+;([^}]{0,200})/g)){
   assert.doesNotMatch(m[1].split(/img\.onerror|\.append\(|=>/)[0],/img\.loading=|img\.referrerPolicy=/,`${f}: ${m[0].slice(0,80)}`);
  }
 }
 assert.match(await read('backgrounds-map.mjs'),/img\.loading='lazy';img\.referrerPolicy='no-referrer';img\.alt='';img\.src=url;pic\.append\(img\)/);
 assert.match(await read('backgrounds.mjs'),/img\.loading='lazy';img\.referrerPolicy='no-referrer';img\.alt=title\(row\);img\.src=url;/);
 assert.match(await read('storefront.mjs'),/img\.loading='lazy';img\.decoding='async';img\.alt=[^;]+;img\.className='cover';img\.src=url;/);
});
