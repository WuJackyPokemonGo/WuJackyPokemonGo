import test from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';
import {taipeiYesterday,buildReport,discordMessage,main,validWebhook,FREE_LIMITS,LOGS_SQL,SIZE_SQL} from '../scripts/supabase-usage-report.mjs';
const MB=1024**2;
const TOKEN='sbp_fc_test_token_never_printed',HOOK='https://discord.com/api/webhooks/123456/abc-DEF_9';
// Stand-in for the Management API, the public catalogue and Discord.
function fake({sizes={},logs={},status={},catalog=30000}={}){
 const calls=[];const fetcher=async(url,init={})=>{calls.push({url:String(url),init});const u=new URL(url);
  if(u.hostname==='api.supabase.com'){const ref=u.pathname.split('/')[3];if(status[ref])return new Response('{}',{status:status[ref]});
   if(u.pathname.endsWith('/database/query/read-only'))return Response.json([sizes[ref]||{db_bytes:50*MB,storage_bytes:100*MB,avg_public_file_bytes:40000}]);
   if(u.pathname.endsWith('/analytics/endpoints/logs'))return Response.json({result:[logs[ref]||{function_calls:100,function_bytes:10000,storage_out_bytes:5*MB,catalog_calls:300,other_api_calls:200,public_file_requests:10}]});}
  if(u.pathname.endsWith('/rpc/storefront_catalog'))return new Response(new Uint8Array(catalog));
  if(u.hostname==='discord.com')return new Response(null,{status:204});
  return new Response('not found',{status:404})};
 return {fetcher,calls};
}
const NOW=new Date('2026-12-02T01:00:00Z'); // 09:00 Taipei on 12/02 → reports 12/01

test('yesterday in Taipei as a UTC window; December has 31 days',()=>{
 assert.deepEqual(taipeiYesterday(NOW),{label:'2026-12-01',start:'2026-11-30T16:00:00.000Z',end:'2026-12-01T16:00:00.000Z',daysInMonth:31});
 assert.equal(taipeiYesterday(new Date('2026-12-31T20:00:00Z')).label,'2026-12-31','04:00 Taipei on 1/1 reports 12/31');
});
test('percentages use the Free plan quotas; 80% and above is a warning',()=>{
 const day={label:'2026-12-01',daysInMonth:30};
 const r=buildReport({day,projects:[{ref:'a',name:'正式',db_bytes:400*MB,storage_bytes:200*MB,function_calls:1000,function_bytes:0,storage_out_bytes:0,catalog_calls:0,other_api_calls:0,public_file_requests:0},{ref:'b',name:'測試',db_bytes:10*MB,storage_bytes:0}]});
 const by=Object.fromEntries(r.items.map(i=>[i.key,i]));
 assert.equal(by['db:a'].percent,80);assert.equal(by['db:a'].warn,true,'exactly 80% warns');assert.equal(by['db:b'].warn,false);
 assert.equal(by.storage.percent,19.5);assert.equal(by.functions.used,30000,'yesterday × days in month');assert.equal(by.functions.percent,6);
 assert.deepEqual(r.warnings.map(w=>w.key),['db:a']);
 const msg=discordMessage(r);assert.match(msg,/⚠️ 有 1 項超過 80%/);assert.match(msg,/⚠️ 資料庫大小（正式）：80%（400.0 MB／500 MB）/);assert.match(msg,/正式數字以 Organization → Usage 頁為準/);
 assert.equal(FREE_LIMITS.egress_bytes,5*1024**3);
});
test('egress estimate: function bytes + storage bytes sent + catalogue calls × page size + other calls',()=>{
 const r=buildReport({day:{label:'d',daysInMonth:30},projects:[{ref:'a',name:'正式',function_bytes:1*MB,storage_out_bytes:4*MB,catalog_calls:100,catalog_bytes:50*1024,other_api_calls:512,public_file_requests:0}]});
 const e=r.items.find(i=>i.key==='egress');const daily=1*MB+4*MB+100*50*1024+512*2048;assert.equal(e.used,daily*30);assert.equal(e.estimate,true);
});
test('a full run reads both projects, sends to Discord, and never prints or sends the token',async()=>{
 const {fetcher,calls}=fake();const out=[];
 const res=await main({env:{SUPABASE_USAGE_TOKEN:TOKEN,DISCORD_USAGE_WEBHOOK:HOOK},fetcher,now:NOW,log:s=>out.push(s)});
 assert.equal(res.sent,true);
 const api=calls.filter(c=>c.url.startsWith('https://api.supabase.com/'));
 assert.deepEqual(api.map(c=>new URL(c.url).pathname),['/v1/projects/wlrwlqchlxehlvkyesnj/database/query/read-only','/v1/projects/wlrwlqchlxehlvkyesnj/analytics/endpoints/logs','/v1/projects/qhebuuydevjgpjhqeoxm/database/query/read-only','/v1/projects/qhebuuydevjgpjhqeoxm/analytics/endpoints/logs']);
 assert.equal(JSON.parse(api[0].init.body).query,SIZE_SQL);
 const logsUrl=new URL(api[1].url);assert.equal(logsUrl.searchParams.get('sql'),LOGS_SQL);assert.equal(logsUrl.searchParams.get('iso_timestamp_start'),'2026-11-30T16:00:00.000Z');assert.equal(logsUrl.searchParams.get('iso_timestamp_end'),'2026-12-01T16:00:00.000Z');
 for(const c of calls){const auth=c.init.headers?.Authorization||'';if(auth)assert.ok(c.url.startsWith('https://api.supabase.com/'),'token only goes to the Management API: '+c.url)}
 const discord=calls.find(c=>c.url===HOOK);const body=JSON.parse(discord.init.body);assert.deepEqual(body.allowed_mentions,{parse:[]});assert.match(body.content,/Wu Jacky Supabase 每日額度\*\*｜2026-12-01/);
 assert.ok(!out.join('\n').includes(TOKEN)&&!body.content.includes(TOKEN)&&!out.join('\n').includes(HOOK),'no secret in output');
 assert.ok(!calls.some(c=>/api\.supabase\.com/.test(c.url)&&(c.init.method||'GET')!=='GET'&&!c.url.endsWith('/read-only')),'only read-only calls');
});
test('no webhook or USAGE_DRY_RUN=1: prints the report and sends nothing',async()=>{
 for(const env of [{SUPABASE_USAGE_TOKEN:TOKEN},{SUPABASE_USAGE_TOKEN:TOKEN,DISCORD_USAGE_WEBHOOK:HOOK,USAGE_DRY_RUN:'1'}]){
  const {fetcher,calls}=fake();const out=[];const res=await main({env,fetcher,now:NOW,log:s=>out.push(s)});
  assert.equal(res.sent,false);assert.equal(calls.some(c=>c.url.includes('discord')),false);assert.match(out.at(-1),/未送出 Discord/);
 }
});
test('missing token or an unreachable project still produces a message that says what is missing',async()=>{
 let {fetcher}=fake();let res=await main({env:{DISCORD_USAGE_WEBHOOK:HOOK},fetcher,now:NOW,log:()=>{}});assert.match(res.content,/尚未設定 SUPABASE_USAGE_TOKEN/);
 ({fetcher}=fake({status:{qhebuuydevjgpjhqeoxm:403}}));res=await main({env:{SUPABASE_USAGE_TOKEN:TOKEN},fetcher,now:NOW,log:()=>{}});
 assert.match(res.content,/❔ 測試：讀不到資料庫／儲存大小（403）/);assert.match(res.content,/❔ 測試：讀不到昨日記錄（403）/);assert.match(res.content,/資料庫大小（正式）：10%/);
});
test('only real Discord webhook URLs are accepted',()=>{
 assert.equal(validWebhook(HOOK),true);for(const bad of ['','http://discord.com/api/webhooks/1/a','https://evil.example/api/webhooks/1/a','https://discord.com/api/webhooks/x/a','https://discord.com/api/webhooks/1/a?wait=true'])assert.equal(validWebhook(bad),false,bad);
});
test('workflow runs daily at 09:00 Taipei, read-only, with the two secrets by name',async()=>{
 const y=await readFile(new URL('../.github/workflows/supabase-usage-report.yml',import.meta.url),'utf8');
 assert.match(y,/cron: '0 1 \* \* \*'/);assert.match(y,/contents: read/);assert.match(y,/secrets\.SUPABASE_USAGE_TOKEN/);assert.match(y,/secrets\.DISCORD_USAGE_WEBHOOK/);assert.doesNotMatch(y,/discord\.com\/api\/webhooks\/\d/);
});
