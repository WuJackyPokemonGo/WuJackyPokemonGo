import test from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';
import {taipeiYesterday,buildReport,discordMessage,main,validWebhook,FREE_LIMITS,LOGS_SQL,AVG_IMAGE_KB} from '../scripts/supabase-usage-report.mjs';
const TOKEN='sbp_fc_test_token_never_printed',HOOK='https://discord.com/api/webhooks/123456/abc-DEF_9';
// Stand-in for the Management API logs endpoint and Discord.
function fake({requests={wlrwlqchlxehlvkyesnj:80,qhebuuydevjgpjhqeoxm:20},status={uhwhhdtwtzmuodvltijw:400}}={}){
 const calls=[];const fetcher=async(url,init={})=>{calls.push({url:String(url),init});const u=new URL(url);
  if(u.hostname==='api.supabase.com'){const ref=u.pathname.split('/')[3];if(status[ref])return new Response('{}',{status:status[ref]});
   if(u.pathname.endsWith('/analytics/endpoints/logs'))return Response.json({result:[{public_file_requests:requests[ref]??0}]});}
  if(u.hostname==='discord.com')return new Response(null,{status:204});
  return new Response('not found',{status:404})};
 return {fetcher,calls};
}
const NOW=new Date('2026-12-02T01:00:00Z'); // 09:00 Taipei on 12/02 → reports 12/01 (December: 31 days)

test('yesterday in Taipei as a UTC window; December has 31 days',()=>{
 assert.deepEqual(taipeiYesterday(NOW),{label:'2026-12-01',start:'2026-11-30T16:00:00.000Z',end:'2026-12-01T16:00:00.000Z',daysInMonth:31});
 assert.equal(taipeiYesterday(new Date('2026-12-31T20:00:00Z')).label,'2026-12-31','04:00 Taipei on 1/1 reports 12/31');
});
test('estimate = requests × average image size × days in month; ⚠️ only at 80% or more',()=>{
 assert.equal(AVG_IMAGE_KB,389);assert.equal(FREE_LIMITS.cached_egress_bytes,5*1024**3);
 const day={label:'d',daysInMonth:30};
 const ok=buildReport({day,requests:100});assert.equal(ok.monthBytes,100*389*1024*30);
 assert.equal(discordMessage(ok),'✅ 圖片流量正常\n圖片流量（估）：本月約 1.11 GB / 5 GB（22%）');
 // 80% of 5 GB at 389 KB × 30 days ≈ 359.4 requests a day
 assert.equal(buildReport({day,requests:359}).warn,false);
 const high=buildReport({day,requests:360});assert.equal(high.warn,true);
 assert.equal(discordMessage(high),'⚠️ 圖片流量偏高\n圖片流量（估）：本月約 4.01 GB / 5 GB（80%）');
 assert.equal(discordMessage(buildReport({day,requests:null})).split('\n').length,2,'unreadable is still two lines');
});
test('a full run sends exactly two lines, skips the paused project, and never prints or sends the token',async()=>{
 const {fetcher,calls}=fake();const out=[];
 const res=await main({env:{SUPABASE_USAGE_TOKEN:TOKEN,DISCORD_USAGE_WEBHOOK:HOOK},fetcher,now:NOW,log:s=>out.push(s)});
 assert.equal(res.sent,true);
 assert.equal(res.content,'✅ 圖片流量正常\n圖片流量（估）：本月約 1.15 GB / 5 GB（23%）','(80+20) × 389 KB × 31 days');
 const api=calls.filter(c=>c.url.startsWith('https://api.supabase.com/'));
 assert.deepEqual(api.map(c=>new URL(c.url).pathname),['wlrwlqchlxehlvkyesnj','qhebuuydevjgpjhqeoxm','uhwhhdtwtzmuodvltijw'].map(r=>`/v1/projects/${r}/analytics/endpoints/logs`));
 const q=new URL(api[0].url).searchParams;assert.equal(q.get('sql'),LOGS_SQL);assert.equal(q.get('iso_timestamp_start'),'2026-11-30T16:00:00.000Z');assert.equal(q.get('iso_timestamp_end'),'2026-12-01T16:00:00.000Z');
 assert.ok(api.every(c=>(c.init.method||'GET')==='GET'),'read only');
 for(const c of calls){if(c.init.headers?.Authorization)assert.ok(c.url.startsWith('https://api.supabase.com/'),'token only goes to the Management API')}
 const body=JSON.parse(calls.find(c=>c.url===HOOK).init.body);assert.equal(body.content,res.content);assert.deepEqual(body.allowed_mentions,{parse:[]});
 assert.ok(!out.join('\n').includes(TOKEN)&&!out.join('\n').includes(HOOK),'no secret in output');
});
test('average image size can be changed with USAGE_AVG_IMAGE_KB',async()=>{
 const {fetcher}=fake();const res=await main({env:{SUPABASE_USAGE_TOKEN:TOKEN,USAGE_AVG_IMAGE_KB:'778'},fetcher,now:NOW,log:()=>{}});
 assert.match(res.content,/本月約 2\.30 GB \/ 5 GB（46%）/);
});
test('no webhook or USAGE_DRY_RUN=1: prints the report and sends nothing',async()=>{
 for(const env of [{SUPABASE_USAGE_TOKEN:TOKEN},{SUPABASE_USAGE_TOKEN:TOKEN,DISCORD_USAGE_WEBHOOK:HOOK,USAGE_DRY_RUN:'1'}]){
  const {fetcher,calls}=fake();const out=[];const res=await main({env,fetcher,now:NOW,log:s=>out.push(s)});
  assert.equal(res.sent,false);assert.equal(calls.some(c=>c.url.includes('discord')),false);assert.match(out.at(-1),/未送出 Discord/);
 }
});
test('missing token or an unreadable active project: two lines saying unreadable, details only in the run log',async()=>{
 let {fetcher}=fake();let res=await main({env:{},fetcher,now:NOW,log:()=>{}});assert.equal(res.content,'❔ 圖片流量讀不到\n圖片流量（估）：讀不到（原因見 GitHub 執行紀錄）');
 const logged=[];({fetcher}=fake({status:{qhebuuydevjgpjhqeoxm:403}}));res=await main({env:{SUPABASE_USAGE_TOKEN:TOKEN},fetcher,now:NOW,log:t=>logged.push(t)});
 assert.match(res.content,/^❔ 圖片流量讀不到\n/);assert.ok(logged.includes('讀不到：測試：讀不到昨日記錄（403）'));
});
test('only real Discord webhook URLs are accepted',()=>{
 assert.equal(validWebhook(HOOK),true);for(const bad of ['','http://discord.com/api/webhooks/1/a','https://evil.example/api/webhooks/1/a','https://discord.com/api/webhooks/x/a','https://discord.com/api/webhooks/1/a?wait=true'])assert.equal(validWebhook(bad),false,bad);
});
test('workflow runs daily at 09:00 Taipei, read-only, with the two secrets by name, and no push trigger',async()=>{
 const y=await readFile(new URL('../.github/workflows/supabase-usage-report.yml',import.meta.url),'utf8');
 assert.match(y,/cron: '0 1 \* \* \*'/);assert.match(y,/contents: read/);assert.match(y,/secrets\.SUPABASE_USAGE_TOKEN/);assert.match(y,/secrets\.DISCORD_USAGE_WEBHOOK/);assert.doesNotMatch(y,/discord\.com\/api\/webhooks\/\d/);
 assert.doesNotMatch(y,/^\s*push:/m,'the temporary push trigger is gone');
});
