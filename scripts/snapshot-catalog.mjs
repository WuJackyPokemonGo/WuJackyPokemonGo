// Writes data/catalog-snapshot.json: the same public data the storefront RPC returns, so the shop can
// still show products if Supabase is unavailable. Keeps the previous snapshot when the RPC fails, but then
// exits with an error so the GitHub Actions run turns red instead of looking fine.
import {readFileSync,writeFileSync} from 'node:fs';
import {loadPublicCatalog} from '../storefront-service.mjs';
import {nextSnapshot} from './catalog-snapshot-core.mjs';
try{
 const products=await loadPublicCatalog();
 if(!products.length)throw Error('empty catalog');
 const file=new URL('../data/catalog-snapshot.json',import.meta.url);
 let previous=null;try{previous=JSON.parse(readFileSync(file,'utf8'))}catch{}
 const next=nextSnapshot(previous,products);
 if(!next)console.log('catalog snapshot unchanged (checked recently)');
 else{writeFileSync(file,JSON.stringify(next)+'\n');console.log(next.generated_at===next.checked_at?`catalog snapshot: ${products.length} products`:'catalog snapshot unchanged; checked_at refreshed')}
}catch(error){console.log(`::error::catalog snapshot could not be refreshed (previous one kept): ${error.message}`);process.exitCode=1}

// Cloud edits to the background atlas, published so the atlas keeps them if Supabase is unavailable.
import {loadBackgroundOverrides} from '../backgrounds-admin-service.mjs';
try{
 const overrides=await loadBackgroundOverrides();
 const file=new URL('../data/background-overrides-snapshot.json',import.meta.url);
 let previous=null;try{previous=JSON.parse(readFileSync(file,'utf8'))}catch{}
 if(previous&&JSON.stringify(previous.overrides)===JSON.stringify(overrides))console.log('background overrides snapshot unchanged');
 else{writeFileSync(file,JSON.stringify({generated_at:new Date().toISOString(),overrides})+'\n');console.log(`background overrides snapshot: ${Object.keys(overrides).length} records`)}
}catch(error){console.log(`::error::background overrides snapshot could not be refreshed (previous one kept): ${error.message}`);process.exitCode=1}
