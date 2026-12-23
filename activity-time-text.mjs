// 活動時間的一行寫法：先用一行講清楚，只有真的不同時才多一行換算。
// 計算沿用 activity-feed-service.mjs；特殊時程（示例城市、各地截止、多個開始時刻）回傳 null，由畫面用完整寫法。
import {tr} from './storefront-locale.mjs';
import {zonedInstant,formatZoned,zoneOffset,eventTimeKind,offsetEligible} from './activity-feed-service.mjs';

const TAIPEI='Asia/Taipei';
const fill=(text,vars)=>Object.entries(vars).reduce((t,[k,v])=>t.split('{'+k+'}').join(String(v)),text);
const say=(locale,zh,en,vars={})=>fill(tr(zh,en,locale),vars);
const dayMs=day=>Date.parse(day+'T00:00Z');
// day = YYYY-MM-DD
export function dayText(day,locale='zh',year=false){
 const [y,m,d]=day.split('-').map(Number),date=new Date(dayMs(day));
 if(locale==='zh')return `${year?y+'/':''}${m}/${d}（${'日一二三四五六'[date.getUTCDay()]}）`;
 return new Intl.DateTimeFormat(locale,{timeZone:'UTC',weekday:'short',month:'short',day:'numeric',...(year?{year:'numeric',calendar:'gregory'}:{})}).format(date);
}
const local=(at,zone)=>{const [day,clock]=formatZoned(at,zone).split(' ');return {day:day.replaceAll('/','-'),clock}};
const wall=text=>({day:text.slice(0,10),clock:text.slice(11)});
const join=(day,clock,locale)=>locale==='zh'?day+clock:day+', '+clock;
function range(a,b,locale){
 if(a.day===b.day)return join(dayText(a.day,locale),a.clock+'–'+b.clock,locale);
 const year=a.day.slice(0,4)!==b.day.slice(0,4);
 return join(dayText(a.day,locale,year),a.clock,locale)+' – '+join(dayText(b.day,locale,year),b.clock,locale);
}
const days=(from,to,locale)=>from===to?dayText(from,locale):dayText(from,locale)+(locale==='zh'?'–':' – ')+dayText(to,locale);
function daily(first,last,close,locale){
 // first/last：第一天與最後一天的開始；close：第一天的結束。跨過午夜就標明隔日。
 const until=close.day===first.day?close.clock:say(locale,'隔日 {clock}','{clock} (+1 day)',{clock:close.clock});
 return say(locale,'{days}每日 {hours}','{days}, {hours} daily',{days:days(first.day,last.day,locale),hours:first.clock+'–'+until});
}
export function eventTimeText(event,{zone=TAIPEI,locale='zh'}={}){
 const s=event.activity.schedule,kind=eventTimeKind(event),eventZone=s.zone||TAIPEI;
 if(kind==='date')return {main:say(locale,'{days}，時間待公布','{days} · hours to be announced',{days:days(s.start_date,s.end_date||s.start_date,locale)}),lines:[]};
 if(!s.start||s.reference_local||s.end_local||s.alternative_starts?.length||(!s.end&&!s.open_ended))return null;
 const compact=!!(s.daily&&s.end&&s.start.slice(0,10)!==s.end.slice(0,10)&&s.start.slice(11)===s.daily.start&&s.end.slice(11)===s.daily.end);
 if(s.daily&&!compact&&s.end&&s.start.slice(0,10)!==s.end.slice(0,10))return null;
 const own=()=>{const a=wall(s.start);if(!s.end)return say(locale,'{start} 起，結束日未定','From {start} · no end date announced',{start:join(dayText(a.day,locale),a.clock,locale)});
  const b=wall(s.end);return compact?daily(a,b,{day:a.day,clock:b.clock},locale):range(a,b,locale)};
 if(kind==='rolling'){
  const lines=[],start=zonedInstant(s.start,zone);
  if(!offsetEligible(event,zone))lines.push(say(locale,'你所在地（{zone}）不在本場開放的時區','Your area ({zone}) is outside this event’s time zones',{zone}));
  else if(zoneOffset(start,zone)!=='UTC+08:00')lines.push(say(locale,'你所在地（{zone}）也是當地 {clock} 開始；上方狀態以台灣時間判斷','Also starts at {clock} local time in your area ({zone}); the status above follows Taiwan time',{zone,clock:s.start.slice(11)}));
  return {main:say(locale,'{time}，各地當地時間','{time} · local time in each region',{time:own()}),lines};
 }
 const start=zonedInstant(s.start,eventZone),end=s.end?zonedInstant(s.end,eventZone):null;
 const sameClock=(x,y)=>zoneOffset(start,x)===zoneOffset(start,y)&&(end==null||zoneOffset(end,x)===zoneOffset(end,y));
 const inZone=z=>{const a=local(start,z);if(end==null)return join(dayText(a.day,locale),a.clock,locale)+(locale==='zh'?' 起':' →');
  if(!compact)return range(a,local(end,z),locale);
  const lastStart=local(zonedInstant(s.end.slice(0,10)+'T'+s.daily.start,eventZone),z),close=local(zonedInstant(s.start.slice(0,10)+'T'+s.daily.end,eventZone),z);
  // 期間換過夏令時間，每天的換算時刻不同：改寫總起訖，細節看每日時段表。
  return lastStart.clock===a.clock&&local(end,z).clock===close.clock?daily(a,lastStart,close,locale):range(a,local(end,z),locale)};
 const likeTaiwan=sameClock(eventZone,TAIPEI),lines=[];
 const main=event.region_en==='Global'?say(locale,'{time}，全球同時（{offset}）','{time} · same moment worldwide ({offset})',{time:own(),offset:zoneOffset(start,eventZone)})
  :eventZone===TAIPEI?say(locale,'{time}，台灣時間','{time} · Taiwan time',{time:own()})
  :likeTaiwan?say(locale,'{time}，當地時間（和台灣相同）','{time} · event local time (same as Taiwan)',{time:own()})
  :say(locale,'{time}，當地時間','{time} · event local time',{time:own()});
 if(!likeTaiwan)lines.push(say(locale,'台灣時間：{time}','Taiwan time: {time}',{time:inZone(TAIPEI)}));
 if(!sameClock(zone,eventZone)&&!sameClock(zone,TAIPEI))lines.push(say(locale,'你的時間（{zone}）：{time}','Your time ({zone}): {time}',{zone,time:inZone(zone)}));
 return {main,lines};
}
// 訪客的時鐘和倒數的時鐘相同，就不必再說明「倒數到哪裡的時間」。
export const sameClockNow=(a,b,at=Date.now())=>zoneOffset(at,a)===zoneOffset(at,b);

// 來源連結：寫出是哪一種頁面、哪一種語言；仍然同名才加編號。
export function sourceLabels(urls,locale='zh'){
 const names=(()=>{try{return new Intl.DisplayNames([locale==='zh'?'zh-Hant':locale],{type:'language'})}catch{return null}})();
 const base=urls.map(url=>{const u=new URL(url),path=u.pathname.toLowerCase();
  if(!/(^|\.)pokemongo\.com$/.test(u.hostname))return u.hostname.replace(/^www\./,'');
  const code=path.match(/^\/([a-z]{2}(?:[-_][a-z]+)?)\//)?.[1]??'en',lang=code.startsWith('zh')?'zh':code.slice(0,2),rest=path.replace(/^\/[a-z]{2}(?:[-_][a-z]+)?\//,'/');
  const page=/\/ultra-night/.test(rest)?tr('究極之夜官方頁','Official Ultra Night page',locale):/\/gameplay/.test(rest)?tr('官方玩法頁','Official gameplay page',locale):/^\/(gotour|gowildarea)/.test(rest)?tr('官方活動頁','Official event page',locale):/save-the-date|^\/seasons\//.test(rest)?tr('官方季節預告','Official season preview',locale):tr('官方公告','Official announcement',locale);
  const name=names?.of(lang);return page+(name?(locale==='zh'?`（${name}）`:` (${name})`):'')});
 return base.map((text,i)=>base.filter(x=>x===text).length>1?text+' '+(base.slice(0,i).filter(x=>x===text).length+1):text);
}
