// Derive the compact event feed used by the home page from data/backgrounds.json.
// The atlas builds the same model in the browser, so both pages share one source and one status logic.
import {readFileSync,writeFileSync} from 'node:fs';
import {buildActivityFeed} from '../activity-feed-service.mjs';
const root=new URL('../',import.meta.url);
const data=JSON.parse(readFileSync(new URL('data/backgrounds.json',root),'utf8'));
writeFileSync(new URL('data/activity-feed.json',root),JSON.stringify(buildActivityFeed(data))+'\n');
console.log('activity feed: '+data.records.length+' records → data/activity-feed.json');
// 商品頁只要「哪個背景配哪些商品」，不用下載整份圖鑑。
const FIELDS=['background_id','name_zh','name_en','image_source','related_product_ids'],linked=data.records.map(r=>Object.fromEntries(FIELDS.filter(k=>r[k]!=null&&r[k].length).map(k=>[k,r[k]])));
writeFileSync(new URL('data/product-backgrounds.json',root),JSON.stringify({redirects:data.redirects??{},records:linked})+'\n');
console.log('product backgrounds: '+linked.length+' records → data/product-backgrounds.json');
