import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
import {collectActivityEvents,activityState,activityWindows,activityTimeLines,visitorTimeLine,eventCountdown,buildActivityFeed,eventBackgroundState,eventScope} from '../activity-feed-service.mjs';
const data=JSON.parse(readFileSync(new URL('../data/backgrounds.json',import.meta.url))),events=collectActivityEvents(data),get=id=>{const r=events.filter(e=>e.event_id===id);assert.equal(r.length,1,id);return r[0]};
const at=s=>Date.parse(s);
test('January events use the main-event hours only, in Taiwan and elsewhere',()=>{
 for(const [id,day] of [['season-25-2027-01-02','02'],['season-25-2027-01-09','09'],['season-25-2027-01-16','16'],['gmax-inteleon-returns-2027','17']]){const e=get(id),s=e.activity.schedule;
  assert.equal(s.start,`2027-01-${day}T14:00`);assert.equal(s.end,`2027-01-${day}T17:00`);assert.equal(s.rolling_local,true);
  assert.equal(activityState(e,at(`2027-01-${day}T05:59Z`)).status,'upcoming');assert.equal(activityState(e,at(`2027-01-${day}T06:00Z`)).status,'in_progress');assert.equal(activityState(e,at(`2027-01-${day}T09:00Z`)).status,'ended')}
});
test('extended bonuses and remote-limit windows are written separately from the main event',()=>{
 for(const id of ['season-25-2027-01-02','season-25-2027-01-16']){const a=get(id).activity;assert.match(a.conditions_zh.split('\n\n')[1],/延長到當地 21:00/);assert.match(a.conditions_en.split('\n\n')[1],/Extended until 21:00/)}
 assert.match(get('season-25-2027-01-09').activity.conditions_zh,/台灣 1\/9 08:00 至 1\/10 12:00（PST 1\/8 16:00 至 1\/9 20:00）/);
 assert.match(get('gmax-inteleon-returns-2027').activity.conditions_zh,/台灣 1\/17 08:00–17:00（PST 1\/16 16:00 至 1\/17 01:00）/);
 assert.equal(at('2027-01-08T16:00-08:00'),at('2027-01-09T08:00+08:00'));assert.equal(at('2027-01-09T20:00-08:00'),at('2027-01-10T12:00+08:00'));assert.equal(at('2027-01-17T01:00-08:00'),at('2027-01-17T17:00+08:00'));
});
test('separate windows render as their own paragraph',()=>{assert.match(readFileSync(new URL('../site-refresh.css',import.meta.url),'utf8'),/\.ev-fact p\{white-space:pre-line\}/)});
test('January 23 stays unconfirmed after the official page dropped its Toxtricity line',()=>{const e=get('season-25-2027-01-23'),m='https://pokemongo.com/en/news/event-manila-30th-anniversary-2027';
 assert.equal(e.activity.schedule.date_only,true);assert.equal(e.activity.schedule.start,undefined);assert.equal(e.pokemon,undefined);
 for(const t of [e.name_zh,e.activity.conditions_zh,e.activity.eligible_zh])assert.doesNotMatch(t,/顫弦蠑螈|14:00/);for(const t of [e.activity.conditions_en,e.activity.eligible_en])assert.doesNotMatch(t,/Toxtricity|14:00/);
 assert.match(e.activity.uncertainty_zh,/LeekDuck.*已刪除.*待確認/);assert.ok(!e.official_sources.includes(m));assert.ok(e.official_sources.every(u=>u.startsWith('https://pokemongo.com/')));
 const b=data.records.find(r=>r.background_id==='BG-0194');assert.ok(b.official_sources.includes(m));assert.equal(b.release_state,'released');assert.doesNotMatch(b.activity.conditions_zh+b.activity.conditions_en,/顫弦蠑螈|Toxtricity/);
 assert.equal(b.activity.schedule.start,'2027-01-23T10:00');assert.equal(b.activity.schedule.end,'2027-01-24T22:00');
});
test('makeup event does not promise a local session outside GMT+8 to GMT+14',()=>{const e=get('gmax-inteleon-returns-2027'),now=at('2027-01-16T00:00Z');
 assert.equal(eventScope(e),'regional');
 for(const z of ['America/New_York','Europe/London','Asia/Bangkok']){assert.match(visitorTimeLine(e,z,'zh'),/不在本場開放的時區/);assert.equal(eventCountdown(e,now,z),null)}
 for(const z of ['Asia/Taipei','Asia/Tokyo','Pacific/Auckland','Pacific/Kiritimati']){assert.match(visitorTimeLine(e,z,'zh'),/14:00 開始/);assert.equal(eventCountdown(e,now,z).target,'start')}
 assert.doesNotMatch(activityTimeLines(e,'zh').taiwan,/海外/);
 assert.match(visitorTimeLine(get('season-25-2027-01-02'),'America/New_York','zh'),/14:00 開始/,'worldwide events are unchanged');
});
test('GO Tour: three separate events with their own zones and sessions',()=>{
 const k=activityWindows(get('go-tour-alola-kaohsiung-2027')),l=activityWindows(get('go-tour-alola-los-angeles-2027')),g=get('go-tour-alola-global-2027');
 assert.deepEqual(k.map(w=>w.taiwan),['19','20','21'].map(d=>`2027/02/${d} 09:00 → 2027/02/${d} 17:00`));
 assert.equal(l.length,3);assert.equal(l[0].taiwan,'2027/02/20 01:00 → 2027/02/20 09:00');
 assert.equal(g.activity.schedule.start,'2027-02-27T10:00');assert.equal(g.activity.schedule.end,'2027-02-28T18:00');
 for(const id of ['go-tour-alola-kaohsiung-2027','go-tour-alola-los-angeles-2027'])assert.equal(get(id).activity.background_type,'unannounced');
});
test('announced backgrounds without artwork stay unlinked, and nothing is tied to products',()=>{const feed=buildActivityFeed(data);
 for(const id of ['season-25-2027-01-02','season-25-2027-01-16','go-tour-alola-global-2027']){const e=feed.events.find(x=>x.event_id===id);assert.equal(e.activity.background_type,'special');assert.equal(e.activity.artwork_status,'pending');assert.deepEqual(e.background_ids,[]);assert.equal(eventBackgroundState(e,feed),'unlinked')}
 const added=events.filter(e=>e.checked_on>='2026-12-23');assert.equal(added.length,10);
 for(const e of added){assert.equal(e.activity.checked_on,e.checked_on);assert.ok(e.official_sources.length&&e.activity.sources.length);for(const f of ['conditions','eligible'])assert.ok(e.activity[f+'_zh']&&e.activity[f+'_en']);assert.equal(e.related_product_ids,undefined)}
});
test('no finished event is still shown as upcoming',()=>{const now=at('2026-12-23T01:00Z');
 for(const e of events)if(e.end_date&&e.end_date<'2026-12-22')assert.equal(activityState(e,now).status,'ended',e.event_id);
});
