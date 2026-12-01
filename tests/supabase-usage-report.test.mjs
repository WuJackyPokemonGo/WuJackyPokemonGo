import test from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';
import {taipeiYesterday,buildReport,discordMessage,main,validWebhook,FREE_LIMITS,LOGS_SQL,LAST_LINE} from '../scripts/supabase-usage-report.mjs';
const MB=1024**2;
const TOKEN='sbp_fc_test_token_never_printed',HOOK='https://discord.com/api/webhooks/123456/abc-DEF_9';
// Stand-in for the Management API, the public catalogue and Discord.
function fake({counts={},logs={},status={},catalog=30000,disk={wlrwlqchlxehlvkyesnj:120*MB,qhebuuydevjgpjhqeoxm:60*MB}}={}){
 const calls=[];const fetcher=async(url,init={})=>{calls.push({url:String(url),init});const u=new URL(url);
  if(u.hostname==='api.supabase.com'){const ref=u.pathname.split('/')[3];if(status[ref])return new Response('{}',{status:status[ref]});
   if(u.pathname.endsWith('/config/disk/util'))return Response.json({timestamp:'2026-12-02T00:59:00Z',metrics:{fs_size_bytes:8*1024*MB,fs_avail_bytes:7*1024*MB,fs_used_bytes:disk[ref]??30*MB}});
   if(u.pathname.endsWith('/analytics/endpoints/usage.api-counts'))return Response.json({result:counts[ref]||[{timestamp:'2026-12-01T00:00:00Z',total_rest_requests:300,total_auth_requests:5,total_storage_requests:40,total_realtime_requests:0},{timestamp:'2026-12-01T12:00:00Z',total_rest_requests:200,total_auth_requests:1,total_storage_requests:10,total_realtime_requests:0}]});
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
test('percentages use the Free plan quotas; 80% and above is a warning; database disk per project; storage line last',()=>{
 const day={label:'2026-12-01',daysInMonth:30};
 const r=buildReport({day,projects:[{ref:'a',name:'正式',function_calls:14000,function_bytes:0,storage_out_bytes:0,catalog_calls:0,other_api_calls:0,public_file_requests:3,total_rest_requests:500,total_auth_requests:6,total_storage_requests:50,total_realtime_requests:0},{ref:'b',name:'測試',function_calls:0,total_rest_requests:10,disk_used_bytes:450*MB}]});
 const by=Object.fromEntries(r.items.map(i=>[i.key,i]));
 assert.deepEqual(Object.keys(by),['db:b','functions','egress'],'database only where disk usage was read');
 assert.equal(by['db:b'].percent,90);assert.equal(by['db:b'].warn,true);assert.match(by['db:b'].label,/資料庫磁碟用量（接近資料庫大小，測試）/);
 assert.equal(by.functions.used,420000);assert.equal(by.functions.percent,84);assert.equal(by.functions.warn,true,'84% warns');
 assert.deepEqual(r.warnings.map(w=>w.key),['db:b','functions']);
 const msg=discordMessage(r);assert.match(msg,/⚠️ 有 2 項超過 80%/);assert.match(msg,/⚠️ 資料庫磁碟用量（接近資料庫大小，測試）：90%（450.0 MB／500 MB）/);assert.match(msg,/⚠️ Edge Function 呼叫（推估本月）：84%（昨日 14,000 次 → 本月約 420,000／500,000 次）/);
 assert.match(msg,/API 請求（近 24 小時，Usage analytics）：REST 510｜Auth 6｜Storage 50｜Realtime 0/,'both projects added up');
 assert.equal(msg.split('\n').at(-1),'儲存空間請每週看 Usage 頁');assert.equal(LAST_LINE,'儲存空間請每週看 Usage 頁');assert.doesNotMatch(msg,/讀不到/);
 assert.equal(discordMessage({...r,info:['x'.repeat(3000)]}).split('\n').at(-1),LAST_LINE,'kept even when the message is cut');
 assert.equal(FREE_LIMITS.egress_bytes,5*1024**3);
});
test('egress estimate: function bytes + storage bytes sent + catalogue calls × page size + other calls',()=>{
 const r=buildReport({day:{label:'d',daysInMonth:30},projects:[{ref:'a',name:'正式',function_bytes:1*MB,storage_out_bytes:4*MB,catalog_calls:100,catalog_bytes:50*1024,other_api_calls:512,public_file_requests:0}]});
 const e=r.items.find(i=>i.key==='egress');const daily=1*MB+4*MB+100*50*1024+512*2048;assert.equal(e.used,daily*30);assert.equal(e.estimate,true);
});
test('a full run reads the projects, shows the paused one as paused, sends to Discord, and never prints or sends the token',async()=>{
 const {fetcher,calls}=fake({status:{uhwhhdtwtzmuodvltijw:400}});const out=[];
 const res=await main({env:{SUPABASE_USAGE_TOKEN:TOKEN,DISCORD_USAGE_WEBHOOK:HOOK},fetcher,now:NOW,log:s=>out.push(s)});
 assert.equal(res.sent,true);
 const api=calls.filter(c=>c.url.startsWith('https://api.supabase.com/'));
 const P=r=>[`/v1/projects/${r}/config/disk/util`,`/v1/projects/${r}/analytics/endpoints/usage.api-counts`,`/v1/projects/${r}/analytics/endpoints/logs`];
 assert.deepEqual(api.map(c=>new URL(c.url).pathname),[...P('wlrwlqchlxehlvkyesnj'),...P('qhebuuydevjgpjhqeoxm'),...P('uhwhhdtwtzmuodvltijw')]);
 assert.equal(new URL(api[1].url).searchParams.get('interval'),'1day');
 assert.match(res.content,/・ 資料庫磁碟用量（接近資料庫大小，正式）：24%（120.0 MB／500 MB）/);assert.match(res.content,/・ 資料庫磁碟用量（接近資料庫大小，測試）：12%（60.0 MB／500 MB）/);
 assert.match(res.content,/・ 舊專案：已暫停/);assert.doesNotMatch(res.content,/❔/,'the paused project is not a failure');assert.match(res.content,/✅ 全部低於 80%/);
 assert.equal(res.content.split('\n').at(-1),'儲存空間請每週看 Usage 頁');
 assert.ok(api.every(c=>(c.init.method||'GET')==='GET'),'only GET requests: Logs and Usage analytics read endpoints');
 assert.match(JSON.parse(calls.find(c=>c.url===HOOK).init.body).content,/REST 1,000｜Auth 12｜Storage 100/,'two projects × two buckets summed');
 const logsUrl=new URL(api[2].url);assert.equal(logsUrl.searchParams.get('sql'),LOGS_SQL);assert.equal(logsUrl.searchParams.get('iso_timestamp_start'),'2026-11-30T16:00:00.000Z');assert.equal(logsUrl.searchParams.get('iso_timestamp_end'),'2026-12-01T16:00:00.000Z');
 for(const c of calls){const auth=c.init.headers?.Authorization||'';if(auth)assert.ok(c.url.startsWith('https://api.supabase.com/'),'token only goes to the Management API: '+c.url)}
 const discord=calls.find(c=>c.url===HOOK);const body=JSON.parse(discord.init.body);assert.deepEqual(body.allowed_mentions,{parse:[]});assert.match(body.content,/Wu Jacky Supabase 每日額度\*\*｜2026-12-01/);
 assert.ok(!out.join('\n').includes(TOKEN)&&!body.content.includes(TOKEN)&&!out.join('\n').includes(HOOK),'no secret in output');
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
 assert.match(res.content,/❔ 測試：讀不到資料庫磁碟用量（GET \/v1\/projects\/\{ref\}\/config\/disk\/util，403；需 Disk Config：Read）/);assert.match(res.content,/❔ 測試：讀不到 API 請求次數（usage.api-counts，403）/);assert.match(res.content,/❔ 測試：讀不到昨日記錄（403）/);assert.match(res.content,/Edge Function 呼叫（推估本月）/);
});
test('only real Discord webhook URLs are accepted',()=>{
 assert.equal(validWebhook(HOOK),true);for(const bad of ['','http://discord.com/api/webhooks/1/a','https://evil.example/api/webhooks/1/a','https://discord.com/api/webhooks/x/a','https://discord.com/api/webhooks/1/a?wait=true'])assert.equal(validWebhook(bad),false,bad);
});
test('workflow runs daily at 09:00 Taipei, read-only, with the two secrets by name',async()=>{
 const y=await readFile(new URL('../.github/workflows/supabase-usage-report.yml',import.meta.url),'utf8');
 assert.match(y,/cron: '0 1 \* \* \*'/);assert.match(y,/contents: read/);assert.match(y,/secrets\.SUPABASE_USAGE_TOKEN/);assert.match(y,/secrets\.DISCORD_USAGE_WEBHOOK/);assert.doesNotMatch(y,/discord\.com\/api\/webhooks\/\d/);
});
