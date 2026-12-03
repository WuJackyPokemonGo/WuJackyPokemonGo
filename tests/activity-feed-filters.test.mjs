import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
import {eventScope} from '../activity-feed-service.mjs';
const read=f=>readFileSync(new URL('../'+f,import.meta.url),'utf8');
test('event scope: global, a named region, or not announced yet',()=>{
 for(const r of ['全球','多地／全球活動'])assert.equal(eventScope({region_zh:r}),'global',r);
 for(const r of ['日本','墨西哥','印尼・雅加達','香港'])assert.equal(eventScope({region_zh:r}),'regional',r);
 for(const r of ['地區待公布','地區待詳細公告','',null,undefined])assert.equal(eventScope({region_zh:r}),'unknown',String(r));
 assert.equal(eventScope(null),'unknown');
});
test('feed filters: time row plus region/background row, wrapped instead of side-scrolling',()=>{
 const ui=read('activity-feed-ui.mjs'),css=read('site-refresh.css');
 for(const label of ["tr('全球','Global')","tr('限定地區','Regional')","tr('有背景','Has background')"])assert.ok(ui.includes(label),label);
 assert.ok(!ui.includes("'未公布'"),'no filter for events without a background');
 assert.match(css,/\.ev-tabs\{display:flex;gap:6px;flex-wrap:wrap/,'chips wrap');assert.doesNotMatch(css,/\.ev-tabs\{[^}]*overflow-x/,'no horizontal scroll');
 assert.ok(css.includes('body.landing-page #homeEvents .ev-filters{display:none}')||/body\.landing-page #homeEvents [^{]*\.ev-filters\{display:none\}/.test(css),'home keeps the compact list');
 assert.ok(ui.includes("scope:s.scope"),'scope remembered for the session');
});
test('map page and opening the feed are counted separately',()=>{
 const bg=read('backgrounds.mjs');assert.ok(bg.includes("if(MAP_PAGE)track('map_page_view')"));assert.ok(bg.includes("onOpen:()=>track('activity_feed_open')"));
 const sql=read('supabase/production/analytics.sql');assert.equal((sql.match(/'map_page_view','activity_feed_open'/g)||[]).length,3,'allowed in the event list and both wrappers');
});
