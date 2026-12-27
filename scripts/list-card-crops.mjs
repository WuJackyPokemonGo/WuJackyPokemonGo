// 列出商品快照裡「有圖片、但卡片沒有裁切設定」的商品（只讀，不改任何檔案）。用法：node scripts/list-card-crops.mjs
import {readFileSync} from 'node:fs';import {cropFor,cropKey,cropIds,setIds,setTilesFor} from '../card-crops.mjs';
const {products}=JSON.parse(readFileSync(new URL('../data/catalog-snapshot.json',import.meta.url),'utf8'));
const withImage=products.filter(p=>p.images?.[0]?.path),sets=withImage.filter(p=>setTilesFor(p.images[0].path)),missing=withImage.filter(p=>!cropFor(p.images[0].path)&&!setTilesFor(p.images[0].path));
for(const p of missing)console.log(p.sku,cropKey(p.images[0].path),p.name);
const used=new Set(withImage.map(p=>cropKey(p.images[0].path)));
console.log(`有圖 ${withImage.length}・已裁切 ${withImage.length-missing.length-sets.length}・套組拼貼 ${sets.length}・完整顯示 ${missing.length}・無圖 ${products.length-withImage.length}・已不使用的設定 ${[...cropIds(),...setIds()].filter(id=>!used.has(id)).length}`);
