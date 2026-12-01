import test from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';
import {taipeiYesterday,buildReport,discordMessage,main,validWebhook,FREE_LIMITS,LOGS_SQL,STORAGE_SQL,AVG_IMAGE_KB} from '../scripts/supabase-usage-report.mjs';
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
test('four lines; image estimate = requests × average image size × days; ⚠️ only at 80% or more and only on that item',()=>{
 assert.equal(AVG_IMAGE_KB,389);assert.equal(FREE_LIMITS.cached_egress_bytes,5*1024**3);assert.equal(FREE_LIMITS.storage_bytes,1024**3);
 const day={label:'d',daysInMonth:30};
 const ok=buildReport({day,requests:100,storageBytes:300*MB,lightAdded:3});assert.equal(ok.monthBytes,100*389*1024*30);
 assert.equal(discordMessage(ok),'✅ 用量正常\n圖片流量（估）：本月約 1.11 GB / 5 GB（22%）\nStorage：0.29 GB / 1 GB（29%）\n今天補輕量版：3 張');
 // 80% of 5 GB at 389 KB × 30 days ≈ 359.4 requests a day; 80% of 1 GB = 819.2 MB
 assert.equal(buildReport({day,requests:359}).warn,false);assert.equal(buildReport({day,requests:360}).warn,true);
 assert.equal(discordMessage(buildReport({day,requests:360,storageBytes:300*MB,lightAdded:0})),'⚠️ 偏高：圖片流量\n圖片流量（估）：本月約 4.01 GB / 5 GB（80%） ⚠️\nStorage：0.29 GB / 1 GB（29%）\n今天補輕量版：0 張');
 assert.equal(discordMessage(buildReport({day,requests:10,storageBytes:820*MB,lightAdded:0})).split('\n')[0],'⚠️ 偏高：Storage');
 assert.equal(discordMessage(buildReport({day,requests:400,storageBytes:900*MB,lightAdded:0})).split('\n')[0],'⚠️ 偏高：圖片流量、Storage');
 assert.equal(discordMessage(buildReport({day,requests:null})),'✅ 用量正常\n圖片流量（估）：讀不到\nStorage：讀不到（缺 Database：Read）\n今天補輕量版：未執行');
});
test('a full run sends four lines, sums the active projects, skips the paused one, and never prints or sends the token',async()=>{
 const {fetcher,calls}=fake();const out=[];
 const res=await main({env:{SUPABASE_USAGE_TOKEN:TOKEN,DISCORD_USAGE_WEBHOOK:HOOK,USAGE_LIGHT_ADDED:'2'},fetcher,now:NOW,log:s=>out.push(s)});
 assert.equal(res.sent,true);
 assert.equal(res.content,'✅ 用量正常\n圖片流量（估）：本月約 1.15 GB / 5 GB（23%）\nStorage：0.30 GB / 1 GB（30%）\n今天補輕量版：2 張','(80+20) × 389 KB × 31 days; 300 + 7 MB');
 const api=calls.filter(c=>c.url.startsWith('https://api.supabase.com/'));
 assert.deepEqual(api.map(c=>new URL(c.url).pathname),[
  '/v1/projects/wlrwlqchlxehlvkyesnj/analytics/endpoints/logs','/v1/projects/wlrwlqchlxehlvkyesnj/database/query/read-only',
  '/v1/projects/qhebuuydevjgpjhqeoxm/analytics/endpoints/logs','/v1/projects/qhebuuydevjgpjhqeoxm/database/query/read-only',
  '/v1/projects/uhwhhdtwtzmuodvltijw/analytics/endpoints/logs']);
 const q=new URL(api[0].url).searchParams;assert.equal(q.get('sql'),LOGS_SQL);assert.equal(q.get('iso_timestamp_start'),'2026-11-30T16:00:00.000Z');assert.equal(q.get('iso_timestamp_end'),'2026-12-01T16:00:00.000Z');
 assert.deepEqual(JSON.parse(api[1].init.body),{query:STORAGE_SQL});assert.match(STORAGE_SQL,/^select .* from storage\.objects$/,'a read-only select');
 for(const c of calls){if(c.init.headers?.Authorization)assert.ok(c.url.startsWith('https://api.supabase.com/'),'token only goes to the Management API')}
 const body=JSON.parse(calls.find(c=>c.url===HOOK).init.body);assert.equal(body.content,res.content);assert.deepEqual(body.allowed_mentions,{parse:[]});
 assert.ok(!out.join('\n').includes(TOKEN)&&!out.join('\n').includes(HOOK),'no secret in output');
});
test('without Database: Read the Storage line says which permission is missing; details only in the run log',async()=>{
 const logged=[];const {fetcher}=fake({storage:{wlrwlqchlxehlvkyesnj:403,qhebuuydevjgpjhqeoxm:403}});
 const res=await main({env:{SUPABASE_USAGE_TOKEN:TOKEN},fetcher,now:NOW,log:t=>logged.push(t)});
 assert.equal(res.content.split('\n')[2],'Storage：讀不到（缺 Database：Read）');assert.equal(res.content.split('\n').length,4);
 assert.ok(logged.some(t=>t.includes('讀不到 Storage 用量（POST /v1/projects/{ref}/database/query/read-only，403；需 Database：Read）')));
});
test('average image size comes from the real public thumbnails when Storage can be read',async()=>{
 const {fetcher}=fake({publicCount:0});let res=await main({env:{SUPABASE_USAGE_TOKEN:TOKEN},fetcher,now:NOW,log:()=>{}});assert.match(res.content,/本月約 1\.15 GB/,'no thumbnails: 389 KB');
 const light=fake();const orig=light.fetcher;const fetcher2=async(u,i)=>{const r=await orig(u,i);if(String(u).endsWith('/database/query/read-only')){const [row]=await r.json();return Response.json([{...row,public_count:10,public_bytes:String(10*97*1024)}])}return r};
 const logs=[];res=await main({env:{SUPABASE_USAGE_TOKEN:TOKEN},fetcher:fetcher2,now:NOW,log:t=>logs.push(t)});
 assert.match(res.content,/本月約 0\.29 GB \/ 5 GB（6%）/,'(80+20) × 97 KB × 31 days');assert.ok(logs.some(t=>t.includes('× 97 KB ×')));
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
test('missing token or an unreadable active project still sends four lines',async()=>{
 let {fetcher}=fake();let res=await main({env:{},fetcher,now:NOW,log:()=>{}});assert.equal(res.content.split('\n').length,4);assert.match(res.content,/圖片流量（估）：讀不到/);
 const logged=[];({fetcher}=fake({status:{qhebuuydevjgpjhqeoxm:403}}));res=await main({env:{SUPABASE_USAGE_TOKEN:TOKEN},fetcher,now:NOW,log:t=>logged.push(t)});
 assert.match(res.content,/圖片流量（估）：讀不到/);assert.ok(logged.includes('讀不到：測試：讀不到昨日記錄（403）'));
});
test('only real Discord webhook URLs are accepted',()=>{
 assert.equal(validWebhook(HOOK),true);for(const bad of ['','http://discord.com/api/webhooks/1/a','https://evil.example/api/webhooks/1/a','https://discord.com/api/webhooks/x/a','https://discord.com/api/webhooks/1/a?wait=true'])assert.equal(validWebhook(bad),false,bad);
});
test('workflow: daily 09:00 Taipei, light copies first then the report, secrets by name, no push trigger',async()=>{
 const y=await readFile(new URL('../.github/workflows/supabase-usage-report.yml',import.meta.url),'utf8');
 assert.match(y,/cron: '0 1 \* \* \*'/);assert.match(y,/secrets\.SUPABASE_USAGE_TOKEN/);assert.match(y,/secrets\.DISCORD_USAGE_WEBHOOK/);assert.doesNotMatch(y,/discord\.com\/api\/webhooks\/\d/);
 assert.doesNotMatch(y,/^\s*push:/m,'the temporary push trigger is gone');
 assert.ok(y.indexOf('sync-thumbnails.py')>0&&y.indexOf('sync-thumbnails.py')<y.indexOf('supabase-usage-report.mjs'),'light copies are made before the report');
 assert.match(y,/USAGE_LIGHT_ADDED: \$\{\{ steps\.light\.outputs\.added \}\}/);
});
