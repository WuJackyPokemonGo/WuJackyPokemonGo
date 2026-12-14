import test from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';
import {taipeiYesterday,buildReport,discordMessage,main,validWebhook,FREE_LIMITS,LOGS_SQL,AVG_IMAGE_KB} from '../scripts/supabase-usage-report.mjs';
const TOKEN='sbp_fc_test_token_never_printed',HOOK='https://discord.com/api/webhooks/123456/abc-DEF_9',MB=1024**2;
// Stand-in for the Management API (logs, read-only SQL) and Discord. storage: bytes per project, or an HTTP status.
function fake({requests={wlrwlqchlxehlvkyesnj:80,qhebuuydevjgpjhqeoxm:20},status={uhwhhdtwtzmuodvltijw:400},storage={wlrwlqchlxehlvkyesnj:300*MB,qhebuuydevjgpjhqeoxm:7*MB},publicCount=10}={}){
 const calls=[];const fetcher=async(url,init={})=>{calls.push({url:String(url),init});const u=new URL(url);
  if(u.hostname==='api.supabase.com'){const ref=u.pathname.split('/')[3];if(status[ref])return new Response('{}',{status:status[ref]});
   if(u.pathname.endsWith('/analytics/endpoints/logs'))return Response.json({result:[{public_file_requests:requests[ref]??0}]});
   if(u.pathname.endsWith('/database/query/read-only')){const v=storage[ref];if(typeof v==='number'&&v<1000)return new Response('{}',{status:v});return Response.json([{bytes:String(v??0),public_count:publicCount,public_bytes:String(publicCount*389*1024)}])}}
  if(u.hostname==='discord.com')return new Response(null,{status:204});
  return new Response('not found',{status:404})};
 return {fetcher,calls};
}
const NOW=new Date('2026-12-02T01:00:00Z'); // 09:00 Taipei on 12/02 → reports 12/01 (December: 31 days)

test('yesterday in Taipei as a UTC window; December has 31 days',()=>{
 assert.deepEqual(taipeiYesterday(NOW),{label:'2026-12-01',start:'2026-11-30T16:00:00.000Z',end:'2026-12-01T16:00:00.000Z',daysInMonth:31});
 assert.equal(taipeiYesterday(new Date('2026-12-31T20:00:00Z')).label,'2026-12-31','04:00 Taipei on 1/1 reports 12/31');
});
test('three lines; image estimate = requests × average image size × days; ⚠️ only at 80% or more; no Storage line',()=>{
 assert.equal(AVG_IMAGE_KB,389);assert.equal(FREE_LIMITS.cached_egress_bytes,5*1024**3);assert.equal(FREE_LIMITS.storage_bytes,undefined);
 const day={label:'d',daysInMonth:30};
 const ok=buildReport({day,requests:100,lightAdded:3});assert.equal(ok.monthBytes,100*389*1024*30);
 assert.equal(discordMessage(ok),'✅ 用量正常\n圖片流量（估）：本月約 1.11 GB / 5 GB（22%）\n今天補輕量版：3 張');
 assert.equal(buildReport({day,requests:359}).warn,false);assert.equal(buildReport({day,requests:360}).warn,true);
 assert.equal(discordMessage(buildReport({day,requests:360,lightAdded:0})),'⚠️ 偏高：圖片流量\n圖片流量（估）：本月約 4.01 GB / 5 GB（80%） ⚠️\n今天補輕量版：0 張');
 assert.equal(discordMessage(buildReport({day,requests:null})),'❔ 用量未確認\n圖片流量（估）：讀不到\n今天補輕量版：未執行','unread usage is never reported as normal');
});
test('a full run sends three lines, reads only the logs endpoint, skips the paused project, and never prints or sends the token',async()=>{
 const {fetcher,calls}=fake();const out=[];
 const res=await main({env:{SUPABASE_USAGE_TOKEN:TOKEN,DISCORD_USAGE_WEBHOOK:HOOK,USAGE_LIGHT_ADDED:'2'},fetcher,now:NOW,log:s=>out.push(s)});
 assert.equal(res.sent,true);
 assert.equal(res.content,'✅ 用量正常\n圖片流量（估）：本月約 1.15 GB / 5 GB（23%）\n今天補輕量版：2 張','(80+20) × 389 KB × 31 days');
 const api=calls.filter(c=>c.url.startsWith('https://api.supabase.com/'));
 assert.deepEqual(api.map(c=>new URL(c.url).pathname),['wlrwlqchlxehlvkyesnj','qhebuuydevjgpjhqeoxm','uhwhhdtwtzmuodvltijw'].map(r=>`/v1/projects/${r}/analytics/endpoints/logs`),'no read-only SQL (no Database: Read)');
 const q=new URL(api[0].url).searchParams;assert.equal(q.get('sql'),LOGS_SQL);assert.equal(q.get('iso_timestamp_start'),'2026-11-30T16:00:00.000Z');assert.equal(q.get('iso_timestamp_end'),'2026-12-01T16:00:00.000Z');
 assert.ok(api.every(c=>(c.init.method||'GET')==='GET'),'read only');
 for(const c of calls){if(c.init.headers?.Authorization)assert.ok(c.url.startsWith('https://api.supabase.com/'),'token only goes to the Management API')}
 const body=JSON.parse(calls.find(c=>c.url===HOOK).init.body);assert.equal(body.content,res.content);assert.deepEqual(body.allowed_mentions,{parse:[]});
 assert.ok(!out.join('\n').includes(TOKEN)&&!out.join('\n').includes(HOOK),'no secret in output');
});
test('average image size can be changed with USAGE_AVG_IMAGE_KB',async()=>{
 const {fetcher}=fake();const res=await main({env:{SUPABASE_USAGE_TOKEN:TOKEN,USAGE_AVG_IMAGE_KB:'778'},fetcher,now:NOW,log:()=>{}});
 assert.match(res.content,/本月約 2\.30 GB \/ 5 GB（46%）/);assert.match(res.content,/今天補輕量版：未執行$/);
});
test('no webhook or USAGE_DRY_RUN=1: prints the report and sends nothing',async()=>{
 for(const env of [{SUPABASE_USAGE_TOKEN:TOKEN},{SUPABASE_USAGE_TOKEN:TOKEN,DISCORD_USAGE_WEBHOOK:HOOK,USAGE_DRY_RUN:'1'}]){
  const {fetcher,calls}=fake();const out=[];const res=await main({env,fetcher,now:NOW,log:s=>out.push(s)});
  assert.equal(res.sent,false);assert.equal(calls.some(c=>c.url.includes('discord')),false);assert.match(out.at(-1),/未送出 Discord/);
 }
});
test('missing token or an unreadable active project still sends three lines',async()=>{
 let {fetcher}=fake();let res=await main({env:{},fetcher,now:NOW,log:()=>{}});assert.equal(res.content.split('\n').length,3);assert.match(res.content,/圖片流量（估）：讀不到/);
 const logged=[];({fetcher}=fake({status:{qhebuuydevjgpjhqeoxm:403}}));res=await main({env:{SUPABASE_USAGE_TOKEN:TOKEN},fetcher,now:NOW,log:t=>logged.push(t)});
 assert.match(res.content,/圖片流量（估）：讀不到/);assert.ok(logged.includes('讀不到：測試：讀不到昨日記錄（403）'));
});
test('only real Discord webhook URLs are accepted',()=>{
 assert.equal(validWebhook(HOOK),true);for(const bad of ['','http://discord.com/api/webhooks/1/a','https://evil.example/api/webhooks/1/a','https://discord.com/api/webhooks/x/a','https://discord.com/api/webhooks/1/a?wait=true'])assert.equal(validWebhook(bad),false,bad);
});
test('workflow: daily 09:00 Taipei, light copies first then the report, secrets by name, no push trigger',async()=>{
 const y=await readFile(new URL('../.github/workflows/supabase-usage-report.yml',import.meta.url),'utf8');
 assert.doesNotMatch(y,/^\s*schedule:/m,'started daily by pg_cron, see supabase/review/usage-report-dispatch.sql');assert.match(y,/workflow_dispatch/);assert.ok((await readFile(new URL('../supabase/review/usage-report-dispatch.sql',import.meta.url),'utf8')).includes("cron.schedule('wu-jacky-usage-report','47 0 * * *'"));assert.match(y,/secrets\.SUPABASE_USAGE_TOKEN/);assert.match(y,/secrets\.DISCORD_USAGE_WEBHOOK/);assert.doesNotMatch(y,/discord\.com\/api\/webhooks\/\d/);
 assert.doesNotMatch(y,/^\s*push:/m,'the temporary push trigger is gone');
 assert.ok(y.indexOf('sync-thumbnails.py')>0&&y.indexOf('sync-thumbnails.py')<y.indexOf('supabase-usage-report.mjs'),'light copies are made before the report');
 assert.match(y,/USAGE_LIGHT_ADDED: \$\{\{ steps\.light\.outputs\.added \}\}/);
});
test('ENABLE_USAGE_LOG_QUERY: unset/true query Logs, false skips Logs entirely and says the estimate is paused (12/14 quota)',async()=>{
 const {logQuerySetting}=await import('../scripts/supabase-usage-report.mjs');
 for(const v of [undefined,'',' ','true','TRUE','1','on','yes'])assert.equal(logQuerySetting(v).enabled,true,String(v));
 for(const v of ['false','False','0','off','no','maybe'])assert.equal(logQuerySetting(v).enabled,false,v);
 assert.match(logQuerySetting('maybe').reason,/無法辨識/);
 // false: no Logs API call at all, Discord still sent, light copies still reported, never「用量正常」or 0.
 for(const flag of ['false','off','maybe']){
  const {fetcher,calls}=fake();const out=[];
  const res=await main({env:{SUPABASE_USAGE_TOKEN:TOKEN,DISCORD_USAGE_WEBHOOK:HOOK,USAGE_LIGHT_ADDED:'4',ENABLE_USAGE_LOG_QUERY:flag},fetcher,now:NOW,log:s=>out.push(s)});
  assert.equal(calls.filter(c=>c.url.startsWith('https://api.supabase.com/')).length,0,'no Logs API call');
  assert.equal(res.sent,true,'Discord still sent');
  assert.equal(res.content,'⏸️ 圖片流量暫停估算（Logs 查詢已關閉）\n圖片流量（估）：未查詢，不代表 0\n今天補輕量版：4 張');
  assert.doesNotMatch(res.content,/用量正常|0\.00 GB|（0%）/);
  assert.ok(out.some(s=>s.startsWith('略過 Logs 查詢')));
 }
 // unset and true behave exactly as before.
 for(const env of [{},{ENABLE_USAGE_LOG_QUERY:'true'}]){const {fetcher,calls}=fake();const res=await main({env:{SUPABASE_USAGE_TOKEN:TOKEN,...env},fetcher,now:NOW,log:()=>{}});assert.equal(calls.filter(c=>c.url.includes('/analytics/endpoints/logs')).length,3);assert.match(res.content,/^✅ 用量正常/)}
 const y=await readFile(new URL('../.github/workflows/supabase-usage-report.yml',import.meta.url),'utf8');
 assert.match(y,/ENABLE_USAGE_LOG_QUERY: \$\{\{ vars\.ENABLE_USAGE_LOG_QUERY \}\}/);
 assert.ok(y.indexOf('sync-thumbnails.py')>0,'light copies step kept');
});
