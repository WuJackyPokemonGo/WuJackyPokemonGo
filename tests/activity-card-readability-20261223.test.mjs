import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
import {buildActivityFeed,eventCountdown} from '../activity-feed-service.mjs';
import {eventTimeText,sourceLabels,sameClockNow} from '../activity-time-text.mjs';
import {renderActivityFeed,toggle} from '../activity-feed-ui.mjs';
import {setLocale} from '../storefront-locale.mjs';
import {additionalLocales,translatedLabel} from '../storefront-translations.mjs';
const read=f=>readFileSync(new URL('../'+f,import.meta.url),'utf8');
const data=JSON.parse(read('data/backgrounds.json')),feed=buildActivityFeed(data),get=id=>feed.events.find(e=>e.event_id===id);
const text=(id,zone,locale='zh')=>eventTimeText(get(id),{zone,locale});
test('Taiwan visitors get one line for events in their own clock',()=>{
 assert.deepEqual(text('season-25-2027-01-02','Asia/Taipei'),{main:'1/2（六）14:00–17:00，各地當地時間',lines:[]});
 assert.deepEqual(text('go-tour-alola-kaohsiung-2027','Asia/Taipei'),{main:'2/19（五）–2/21（日）每日 09:00–17:00，台灣時間',lines:[]});
 assert.deepEqual(text('season-25-2027-01-23','Asia/Taipei'),{main:'1/23（六），時間待公布',lines:[]});
 assert.equal(text('new-years-2027','Asia/Taipei').main,'2026/12/29（二）10:00 – 2027/1/4（一）20:00，各地當地時間');
});
test('overseas visitors get exactly one extra line on local-time events',()=>{
 for(const zone of ['America/New_York','Asia/Tokyo']){const t=text('season-25-2027-01-02',zone);assert.equal(t.lines.length,1);assert.ok(t.lines[0].includes(zone)&&t.lines[0].includes('14:00'))}
 assert.match(text('gmax-inteleon-returns-2027','America/New_York').lines[0],/不在本場開放的時區/);assert.match(text('gmax-inteleon-returns-2027','Asia/Tokyo').lines[0],/也是當地 14:00 開始/);
});
test('cross-zone events keep the Taiwan conversion, checked against absolute time',()=>{
 const la=text('go-tour-alola-los-angeles-2027','Asia/Taipei');assert.equal(la.main,'2/19（五）–2/21（日）每日 09:00–17:00，當地時間');assert.deepEqual(la.lines,['台灣時間：2/20（六）–2/22（一）每日 01:00–09:00']);
 assert.equal(Date.parse('2027-02-19T09:00-08:00'),Date.parse('2027-02-20T01:00+08:00'));
 assert.equal(text('go-tour-alola-los-angeles-2027','America/New_York').lines[1],'你的時間（America/New_York）：2/19（五）–2/21（日）每日 12:00–20:00');
 assert.equal(text('go-tour-alola-kaohsiung-2027','America/New_York').lines[0],'你的時間（America/New_York）：2/18（四）–2/20（六）每日 20:00–隔日 04:00');
});
test('a daylight-saving change inside a daily event falls back to the full range',()=>{
 const e={region_en:'Los Angeles',activity:{schedule:{start:'2027-03-13T09:00',end:'2027-03-14T17:00',zone:'America/Los_Angeles',daily:{start:'09:00',end:'17:00'}}}};
 assert.equal(eventTimeText(e,{zone:'Asia/Taipei'}).lines[0],'台灣時間：3/14（日）01:00 – 3/15（一）08:00');
});
test('special schedules keep the detailed wording',()=>{for(const id of ['summer-splash-2026','dia-de-muertos-cubone-2026','duolingo-2026'])assert.equal(text(id,'Asia/Taipei'),null)});
test('source links are distinguishable on every event, in every language',()=>{
 for(const e of feed.events)for(const l of ['zh','en','ja']){const urls=[...new Set(e.activity.sources??e.official_sources)],labels=sourceLabels(urls,l);assert.equal(new Set(labels).size,urls.length,e.event_id)}
 assert.deepEqual(sourceLabels(['https://pokemongo.com/news/a','https://pokemongo.com/zh_Hant/news/a','https://pokemongo.com/news/b','https://leekduck.com/x']),['官方公告（英文） 1','官方公告（中文）','官方公告（英文） 2','leekduck.com']);
 assert.equal(sourceLabels(['https://notpokemongo.com/news/a'])[0],'notpokemongo.com','only the official host is called official');
});
test('new wording is translated in every site language with its placeholders',()=>{
 const src=read('activity-time-text.mjs')+read('activity-feed-ui.mjs');
 for(const key of [...read('activity-time-text.mjs').matchAll(/(?:say\(locale,|tr\()'([^']+)'/g)].map(m=>m[1]).concat('背景圖樣待公布','官方已確認有背景，圖樣還沒公布。','目前非開放時段')){assert.ok(src.includes(key));
  for(const l of additionalLocales){const v=translatedLabel(key,l);assert.ok(v,key+' '+l);assert.deepEqual((v.match(/\{\w+\}/g)??[]).sort(),(key.match(/\{\w+\}/g)??[]).sort(),key+' '+l)}}
});
function render(locale,now){
 class El{constructor(t){this.tag=t;this.children=[];this.dataset={};this.classList={add(){},toggle(){}}}append(...c){this.children.push(...c)}replaceChildren(...c){this.children=[...c]}setAttribute(k,v){this[k]=v}after(){}before(){}}
 const old=globalThis.document;globalThis.document={createElement:t=>new El(t)};
 try{setLocale(locale);const host=new El('div');renderActivityFeed(host,data,{now,force:true});const nodes=[];const walk=(n,f)=>{f(n);for(const c of n.children??[])walk(c,f)};
  const out={};walk(host,n=>{if(n.dataset?.eventId)out[n.dataset.eventId]=n});for(const id of Object.keys(out)){toggle('atlas',id,true,{scroll:false});const t=[];walk(out[id],n=>{if(n.textContent)t.push([n.tag,n.textContent,n.className])});out[id]=t}return out}finally{globalThis.document=old;setLocale('zh')}
}
test('open cards: one collapse control, no internal wording, no placeholder caption',()=>{
 for(const [l,collapse] of [['zh','收起'],['en','Collapse']]){const cards=render(l,Date.parse('2026-12-23T08:00Z'));assert.equal(Object.keys(cards).length,54);
  for(const [id,t] of Object.entries(cards)){assert.equal(t.filter(x=>x[1].startsWith(collapse)).length,1,id);const all=t.map(x=>x[1]).join('|');assert.doesNotMatch(all,/未連結圖鑑|尚未建立圖鑑關聯|not linked yet|No atlas entry|活動圖片待補|Event art pending/,id)}
  assert.ok(cards['season-25-2027-01-02'].some(x=>x[1]===(l==='zh'?'背景圖樣待公布':'Background art to be announced')))}
});
test('countdown is unchanged for Taiwan, New York and Tokyo',()=>{const now=Date.parse('2027-01-01T00:00Z'),e=get('season-25-2027-01-02');
 for(const [z,at] of [['Asia/Taipei','2027-01-02T14:00+08:00'],['America/New_York','2027-01-02T14:00-05:00'],['Asia/Tokyo','2027-01-02T14:00+09:00']])assert.equal(eventCountdown(e,now,z).ms,Date.parse(at)-now,z);
 assert.equal(sameClockNow('Asia/Taipei','Asia/Manila'),true);assert.equal(sameClockNow('Asia/Taipei','Asia/Tokyo'),false);
});
test('account and checkout small controls are at least 44px high',()=>{const css=read('checkout.css');
 assert.match(css,/\.pw-eye\{[^}]*width:44px;height:44px/);assert.match(css,/\.link-button\{[^}]*min-height:44px/);assert.match(css,/\.terms-fold summary\{[^}]*min-height:44px/)});
