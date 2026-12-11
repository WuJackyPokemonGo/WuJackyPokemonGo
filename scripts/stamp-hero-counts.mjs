// Writes the current product and background counts into index.html (#heroCounts), from the same files the page
// reads: data/catalog-snapshot.json (products) and data/activity-feed.json (background_count).
// Runs in `npm run build` and in the catalog snapshot refresh, so the deploy check's "generated files are up to date"
// stays green. Only rewrites index.html when the badge actually changes (products move in steps of 50).
import {readFileSync,writeFileSync} from 'node:fs';
import {heroCountText} from '../hero-counts.mjs';
const root=new URL('../',import.meta.url),read=f=>readFileSync(new URL(f,root),'utf8');
export function stampHeroCounts(html,{products,backgrounds}){
 const re=/<p id="heroCounts" class="hero-badge"[^>]*>[^<]*<\/p>/;
 if(!re.test(html))throw Error('index.html: #heroCounts badge not found');
 const text=heroCountText({products,backgrounds});if(!text)throw Error('hero counts missing');
 return html.replace(re,`<p id="heroCounts" class="hero-badge" data-products="${products}" data-backgrounds="${backgrounds}">${text}</p>`);
}
if(import.meta.url===`file://${process.argv[1]}`){
 const products=JSON.parse(read('data/catalog-snapshot.json')).products?.length;
 const backgrounds=JSON.parse(read('data/activity-feed.json')).background_count;
 if(!Number.isInteger(products)||!Number.isInteger(backgrounds))throw Error('cannot read counts');
 const before=read('index.html'),after=stampHeroCounts(before,{products,backgrounds});
 if(after!==before)writeFileSync(new URL('index.html',root),after);
 console.log('hero counts:',products,'products,',backgrounds,'backgrounds',after===before?'(unchanged)':'(updated)');
}
