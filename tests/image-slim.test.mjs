import test from 'node:test';import assert from 'node:assert/strict';import {spawnSync} from 'node:child_process';import {fileURLToPath} from 'node:url';
// Runs the Python unit tests of scripts/image-slim.py (needs python3 with Pillow, as the image workflows do).
const py=spawnSync('python3',['-c','import PIL'],{encoding:'utf8'});
test('image-slim.py: light copies, plan, backup before delete, production guard',{skip:py.status!==0&&'python3 with Pillow not available'},()=>{
 const r=spawnSync('python3',['-m','unittest','-q',fileURLToPath(new URL('./image_slim_test.py',import.meta.url))],{encoding:'utf8',timeout:120000});
 assert.equal(r.status,0,r.stderr+r.stdout);
});
test('storefront: the light copy first; if it fails, the Supabase light thumbnail; nothing for website images',async()=>{
 const {imageURL,imageFallbackURL,PUBLIC_STORAGE}=await import('../storefront-service.mjs');const {OPTIMIZED_THUMBNAILS}=await import('../thumbnail-manifest.mjs');
 const [path,light]=Object.entries(OPTIMIZED_THUMBNAILS).find(([k])=>/-thumb\.(webp|png)$/.test(k));
 assert.equal(imageURL(path),light);assert.equal(imageFallbackURL(path),PUBLIC_STORAGE+path);
 const fresh='50000000-0000-4000-8000-000000000001/7e570000-0000-4000-8000-000000000001-thumb.webp';
 assert.equal(imageURL(fresh),PUBLIC_STORAGE+fresh,'not synced yet: Supabase directly');assert.equal(imageFallbackURL(fresh),'','no second try of the same address');
 assert.equal(imageFallbackURL('assets/products/a.webp'),'');
});
