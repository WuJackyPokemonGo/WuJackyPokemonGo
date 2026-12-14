import test from 'node:test';
import assert from 'node:assert/strict';
import {catalogAssetPath} from '../catalog-assets.mjs';
import {imageURL} from '../storefront-service.mjs';
import {createCatalogService} from '../catalog-service.mjs';
test('first-party catalog assets render in storefront and admin without private Storage signing',async()=>{
 const path='assets/products/dark-skies-reference.jpeg';
 assert.equal(catalogAssetPath(path),path);assert.equal(imageURL(path),'assets/products/opt/dark-skies-reference.webp');
 const service=createCatalogService({storage:{from(){throw Error('must not sign public assets')}}});
 assert.equal(await service.signed(path),path);
});
test('public asset support rejects remote URLs, traversal, SVG and query injection',()=>{
 for(const path of ['https://evil.example/a.png','//evil.example/a.png','assets/products/../secret.png','assets/products/a.svg','assets/products/a.png?x=1','assets/products/%2e%2e/a.png','assets/products/a.png#x'])assert.equal(catalogAssetPath(path),'',path);
});
test('optimized thumbnail copies exist, stay first-party and only replace their exact Storage path',async()=>{
 const {existsSync,statSync}=await import('node:fs');const {OPTIMIZED_THUMBNAILS}=await import('../thumbnail-manifest.mjs');
 const entries=Object.entries(OPTIMIZED_THUMBNAILS);assert.ok(entries.length>=69);
 for(const [from,to] of entries){assert.match(to,/^assets\/products\/opt\/[a-z0-9-]+\.webp$/);const file=new URL('../'+to,import.meta.url);assert.ok(existsSync(file),to);assert.ok(statSync(file).size<160*1024,to);assert.equal(imageURL(from),to)}
 const replaced='d131d983-5a56-4590-89b0-167335cde607/00000000-0000-4000-8000-000000000000-thumb.png';assert.match(imageURL(replaced),/storefront-thumbnails\/d131d983/);
});
test('uploader keeps shrinking PNG-only thumbnails toward the light target',async()=>{
 const {createThumbnail,THUMBNAIL_TARGET_BYTES}=await import('../image-upload.mjs');const sizes=[];
 const canvas={width:0,height:0,getContext:()=>({drawImage(){}})};
 const blob=await createThumbnail({naturalWidth:1800,naturalHeight:1800},{createCanvas:()=>canvas,encode:async c=>{sizes.push(c.width);return {size:c.width*c.width}}});
 // Starts at 800 px (one light copy per image) and shrinks; PNG-only browsers (Safari) stop at the 480 px edge and accept up to 2 MB.
 assert.deepEqual(sizes.slice(0,2),[800,640]);assert.ok(sizes.at(-1)<=480);assert.ok(blob.size<=2*1024*1024);assert.equal(THUMBNAIL_TARGET_BYTES,100*1024);
});
test('common alternative names find the same products (世博／萬博, 三藩市／舊金山)',async()=>{
 const {matchesSearchText}=await import('../search-text.mjs');
 assert.equal(matchesSearchText(['皮卡丘-2025大阪萬博'],'世博'),true);assert.equal(matchesSearchText(['Expo 2025 Osaka'],'萬博'),true);
 assert.equal(matchesSearchText(['寶可夢世界錦標賽 舊金山'],'三藩市'),true);assert.equal(matchesSearchText(['皮卡丘'],'世博'),false);
 assert.equal(matchesSearchText(['Osaka Expo'],'萬博'),true);assert.equal(matchesSearchText(['Space Expo','ESA'],'萬博'),false);assert.equal(matchesSearchText(['Netherlands Space Expo'],'世博'),false);
 assert.equal(matchesSearchText(['四季鹿（春季）-汝矣島櫻花節'],'櫻花四季鹿'),true);
});
test('Japanese, simplified Chinese and Korean words for the Osaka Expo find only Osaka Expo items',async()=>{
 const {matchesSearchText}=await import('../search-text.mjs');
 const set=['皮卡丘、小火龍、傑尼龜、妙蛙種子-2025大阪萬博（4隻套組）','Pikachu / Charmander / Squirtle / Bulbasaur - EXPO 2025 Osaka'];
 const space=['皮卡丘-荷蘭太空博覽會','Space Expo','ESA'];
 for(const q of ['万博','大阪万博','大阪・関西万博','関西万博','世博会','世博會','大阪世博','关西世博','世界博览会','엑스포','오사카 엑스포','오사카엑스포','만국박람회','엑스포 2025']){
  assert.equal(matchesSearchText(set,q),true,q);assert.equal(matchesSearchText(space,q),false,q);
 }
 assert.equal(matchesSearchText(['2025大阪萬博 - 大阪'],'万博'),true);assert.equal(matchesSearchText(['大阪 2'],'오사카'),true);
});
