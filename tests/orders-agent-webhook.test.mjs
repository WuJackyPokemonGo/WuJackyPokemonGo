import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {ordersAgentBody,ordersAgentType,readOrdersAgentConfig,fanOutOrdersAgent} from '../supabase/functions/_shared/orders-agent-webhook.mjs';
import {noticeText as repoNotice,runMaintenance as repoRun} from '../supabase/functions/store-maintenance/worker.mjs';
import {noticeText as prodNotice,runMaintenance as prodRun} from '../supabase/production/store-maintenance/worker.mjs';
import {main} from '../scripts/supabase-usage-report.mjs';

const DISCORD='https://discord.com/api/webhooks/1/x';
const AGENT_URL='https://hooks.example.test/orders-agent';
const SECRET='orders-agent-secret-never-logged';
const ENV={ORDERS_AGENT_WEBHOOK_URL:AGENT_URL,ORDERS_AGENT_WEBHOOK_SECRET:SECRET};
const CLOCK=()=>Date.parse('2027-01-02T04:40:00Z');

test('payload types and fields: available values kept, missing values null, Discord text unchanged',()=>{
 assert.equal(ordersAgentType({type:'checkout_report_waiting'}),'payment_pending');
 assert.equal(ordersAgentType({type:'checkout_payment_report'}),'payment_pending');
 assert.equal(ordersAgentType({type:'checkout_delivery_waiting'}),'delivery_pending');
 assert.equal(ordersAgentType({type:'daily'}),'daily_summary');
 assert.equal(ordersAgentType({type:'checkout_order'}),'new_order');
 assert.equal(ordersAgentType({type:'new_order'}),'new_order');
 assert.equal(ordersAgentType({type:'low_stock'}),'other');
 assert.equal(ordersAgentType({},{imageTraffic:true}),'image_traffic');
 const n={id:'4152',payload:{type:'checkout_report_waiting',code:'WJ-0101-TALQ',hours:3,method:'bank',total:350,sku:'WJ-0112'}};
 const body=ordersAgentBody({notification:n,text:'same as discord',sentAt:'2027-01-02T04:40:00.000Z'});
 assert.deepEqual(body,{type:'payment_pending',order_id:'WJ-0101-TALQ',sku:'WJ-0112',amount_due:350,reported_amount:null,payment_method:'bank',screenshot_url:null,hours_elapsed:3,notify_id:'4152',text:'same as discord',sent_at:'2027-01-02T04:40:00.000Z'});
 const report=ordersAgentBody({notification:{id:'9',payload:{type:'checkout_payment_report',code:'WJ-1',amount:340,total:350,method:'cardless'}},text:'t',sentAt:'2027-01-02T00:00:00.000Z'});
 assert.equal(report.amount_due,350);assert.equal(report.reported_amount,340);assert.equal(report.type,'payment_pending');
 const created=ordersAgentBody({notification:{id:'8',payload:{type:'checkout_order',code:'WJ-2',amount:160,total:160,method:'p8591',p8591_payable:372}},text:'t',sentAt:'2027-01-02T00:00:00.000Z'});
 assert.equal(created.type,'new_order');assert.equal(created.amount_due,372);assert.equal(created.reported_amount,null);
 const digest=ordersAgentBody({notification:{id:'7',payload:{type:'daily',day:'2027-01-01'}},text:'digest',sentAt:'2027-01-02T00:00:00.000Z'});
 assert.equal(digest.type,'daily_summary');assert.equal(digest.order_id,null);assert.equal(digest.hours_elapsed,null);
 const traffic=ordersAgentBody({notification:{payload:{}},text:'⏸️ 圖片流量暫停估算',sentAt:'2027-01-02T00:00:00.000Z',imageTraffic:true});
 assert.equal(traffic.type,'image_traffic');assert.equal(traffic.notify_id,null);assert.equal(traffic.text,'⏸️ 圖片流量暫停估算');
});

test('config stays off unless both URL and secret are set; header defaults to Authorization',()=>{
 assert.equal(readOrdersAgentConfig({}),null);
 assert.equal(readOrdersAgentConfig({ORDERS_AGENT_WEBHOOK_URL:AGENT_URL}),null);
 assert.equal(readOrdersAgentConfig({ORDERS_AGENT_WEBHOOK_SECRET:SECRET}),null);
 assert.equal(readOrdersAgentConfig({ORDERS_AGENT_WEBHOOK_URL:'http://hooks.example.test/x',ORDERS_AGENT_WEBHOOK_SECRET:SECRET}),null);
 const cfg=readOrdersAgentConfig(ENV);assert.equal(cfg.header,'Authorization');
 assert.equal(readOrdersAgentConfig({...ENV,ORDERS_AGENT_WEBHOOK_HEADER:'X-Orders-Agent'}).header,'X-Orders-Agent');
});

test('unset env posts nothing extra; configured webhook gets Bearer JSON and never logs the secret',async()=>{
 const calls=[],logs=[];
 const fetchImpl=async(url,init)=>{calls.push({url:String(url),init});return {ok:true,status:204}};
 assert.deepEqual(await fanOutOrdersAgent({env:{},notification:{id:'1',payload:{type:'daily'}},text:'hi',fetchImpl,log:s=>logs.push(s)}),{sent:false,skipped:true});
 assert.equal(calls.length,0);
 const res=await fanOutOrdersAgent({env:ENV,notification:{id:'4152',payload:{type:'checkout_delivery_waiting',code:'WJ-0101-RRV9',hours:15}},text:'Wu Jacky 待交付提醒',sentAt:'2027-01-02T04:40:00.000Z',fetchImpl,log:s=>logs.push(s)});
 assert.equal(res.sent,true);assert.equal(calls.length,1);assert.equal(calls[0].url,AGENT_URL);
 assert.equal(calls[0].init.headers.Authorization,'Bearer '+SECRET);
 const body=JSON.parse(calls[0].init.body);
 assert.equal(body.type,'delivery_pending');assert.equal(body.order_id,'WJ-0101-RRV9');assert.equal(body.hours_elapsed,15);assert.equal(body.notify_id,'4152');assert.equal(body.text,'Wu Jacky 待交付提醒');
 assert.ok(!JSON.stringify(logs).includes(SECRET)&&!JSON.stringify(logs).includes(AGENT_URL));
});

test('second-destination HTTP or network failure is swallowed and does not include secrets',async()=>{
 const logs=[];
 const http=await fanOutOrdersAgent({env:ENV,notification:{id:'1',payload:{}},text:'t',fetchImpl:async()=>({ok:false,status:503}),log:s=>logs.push(s)});
 assert.equal(http.sent,false);assert.equal(http.status,503);
 const net=await fanOutOrdersAgent({env:ENV,notification:{id:'1',payload:{}},text:'t',fetchImpl:async()=>{throw new Error('connect '+AGENT_URL+' '+SECRET)},log:s=>logs.push(s)});
 assert.equal(net.sent,false);assert.equal(net.error,true);
 assert.deepEqual(logs,['orders agent webhook http 503','orders agent webhook failed']);
 assert.ok(!logs.join('\n').includes(SECRET)&&!logs.join('\n').includes(AGENT_URL));
});

for(const [name,run,notice] of [['repo',repoRun,repoNotice],['production',prodRun,prodNotice]]){
 test('store-maintenance ('+name+'): Discord unchanged when agent env is unset',async()=>{
  const n={id:'41',payload:{type:'checkout_order',code:'WJ-1226-AB2C',amount:80,units:1,method:'bank',line_name:'買家'}},sent=[],status=[];
  const client={rpc:async(_,a)=>{if(a.p_action==='notification_result')status.push(a.p_payload.status);return {data:a.p_action==='claim'?{notifications:[n],webhook:DISCORD}:{}}}};
  const fetchImpl=async(url,o)=>{sent.push({url:String(url),body:JSON.parse(o.body)});return {ok:true,status:204}};
  await run({client,token:'t',fetchImpl,env:{},backupStore:{list:async()=>[],remove:async()=>({})},clock:CLOCK});
  assert.equal(sent.length,1);assert.equal(sent[0].url,DISCORD);assert.equal(sent[0].body.content,notice(n));assert.deepEqual(sent[0].body.allowed_mentions,{parse:[]});assert.deepEqual(status,['delivered']);
 });
 test('store-maintenance ('+name+'): optional webhook copies Discord text and cannot fail Discord',async()=>{
  const n={id:'4152',payload:{type:'checkout_report_waiting',code:'WJ-0101-TALQ',hours:3}},sent=[],status=[];
  const client={rpc:async(_,a)=>{if(a.p_action==='notification_result')status.push(a.p_payload.status);return {data:a.p_action==='claim'?{notifications:[n],webhook:DISCORD}:{}}}};
  const fetchImpl=async(url,o)=>{
   sent.push({url:String(url),headers:o.headers,body:JSON.parse(o.body)});
   if(String(url)===AGENT_URL)throw new Error('agent down');
   return {ok:true,status:204};
  };
  await run({client,token:'t',fetchImpl,env:ENV,backupStore:{list:async()=>[],remove:async()=>({})},clock:CLOCK});
  assert.equal(sent[0].url,DISCORD);assert.equal(sent[0].body.content,notice(n));
  assert.equal(sent[1].url,AGENT_URL);assert.equal(sent[1].headers.Authorization,'Bearer '+SECRET);
  assert.equal(sent[1].body.text,notice(n));assert.equal(sent[1].body.type,'payment_pending');assert.equal(sent[1].body.order_id,'WJ-0101-TALQ');assert.equal(sent[1].body.notify_id,'4152');assert.equal(sent[1].body.hours_elapsed,3);
  assert.equal(sent[1].body.sent_at,'2027-01-02T04:40:00.000Z');assert.deepEqual(status,['delivered']);
 });
}

test('usage report: Discord send stays required; agent webhook is extra and isolated',async()=>{
 const HOOK='https://discord.com/api/webhooks/123456/abc-DEF_9',TOKEN='sbp_fc_test_token_never_printed';
 const fake=()=>{const calls=[];const fetcher=async(url,init={})=>{calls.push({url:String(url),init});const u=new URL(url);
  if(u.hostname==='api.supabase.com')return Response.json({result:[{public_file_requests:10}]});
  if(u.hostname==='discord.com')return new Response(null,{status:204});
  if(String(url)===AGENT_URL)return new Response(null,{status:204});
  return new Response('not found',{status:404})};return {fetcher,calls}};
 const NOW=new Date('2026-12-02T01:00:00Z');
 let {fetcher,calls}=fake();
 let res=await main({env:{SUPABASE_USAGE_TOKEN:TOKEN,DISCORD_USAGE_WEBHOOK:HOOK,USAGE_LIGHT_ADDED:'2'},fetcher,now:NOW,log:()=>{}});
 assert.equal(res.sent,true);assert.equal(calls.filter(c=>c.url===HOOK).length,1);assert.equal(calls.some(c=>c.url===AGENT_URL),false);
 ({fetcher,calls}=fake());
 const out=[];
 res=await main({env:{SUPABASE_USAGE_TOKEN:TOKEN,DISCORD_USAGE_WEBHOOK:HOOK,USAGE_LIGHT_ADDED:'2',...ENV},fetcher,now:NOW,log:s=>out.push(s)});
 assert.equal(res.sent,true);
 const discord=calls.find(c=>c.url===HOOK),agent=calls.find(c=>c.url===AGENT_URL);
 assert.equal(JSON.parse(discord.init.body).content,res.content);
 assert.equal(agent.init.headers.Authorization,'Bearer '+SECRET);
 const body=JSON.parse(agent.init.body);
 assert.equal(body.type,'image_traffic');assert.equal(body.text,res.content);assert.equal(body.order_id,null);assert.equal(body.notify_id,null);assert.equal(body.sent_at,NOW.toISOString());
 assert.ok(!out.join('\n').includes(SECRET)&&!out.join('\n').includes(AGENT_URL)&&!out.join('\n').includes(TOKEN));
 ({fetcher,calls}=fake());
 const failing=async(url,init)=>{if(String(url)===AGENT_URL)throw new Error('agent down '+SECRET);return fetcher(url,init)};
 res=await main({env:{SUPABASE_USAGE_TOKEN:TOKEN,DISCORD_USAGE_WEBHOOK:HOOK,USAGE_LIGHT_ADDED:'2',...ENV},fetcher:failing,now:NOW,log:()=>{}});
 assert.equal(res.sent,true);assert.equal(calls.filter(c=>c.url===HOOK).length,1);
 ({fetcher,calls}=fake());
 res=await main({env:{SUPABASE_USAGE_TOKEN:TOKEN,USAGE_DRY_RUN:'1',...ENV},fetcher,now:NOW,log:()=>{}});
 assert.equal(res.sent,false);assert.equal(calls.some(c=>c.url===AGENT_URL||c.url.includes('discord')),false);
});

test('production helper copy matches the shared module; workflow names the optional secrets; URL is not hardcoded',async()=>{
 const shared=await readFile(new URL('../supabase/functions/_shared/orders-agent-webhook.mjs',import.meta.url),'utf8');
 const prod=await readFile(new URL('../supabase/production/store-maintenance/orders-agent-webhook.mjs',import.meta.url),'utf8');
 assert.equal(prod,shared);
 const y=await readFile(new URL('../.github/workflows/supabase-usage-report.yml',import.meta.url),'utf8');
 assert.match(y,/secrets\.ORDERS_AGENT_WEBHOOK_URL/);assert.match(y,/secrets\.ORDERS_AGENT_WEBHOOK_SECRET/);assert.match(y,/vars\.ORDERS_AGENT_WEBHOOK_HEADER/);
 const files=['../supabase/functions/_shared/orders-agent-webhook.mjs','../supabase/production/store-maintenance/orders-agent-webhook.mjs','../supabase/functions/store-maintenance/worker.mjs','../supabase/production/store-maintenance/worker.mjs','../scripts/supabase-usage-report.mjs','../.github/workflows/supabase-usage-report.yml'];
 for(const f of files)assert.doesNotMatch(await readFile(new URL(f,import.meta.url),'utf8'),/api2\.cursor\.sh|38cb9945-d823-5083-94cb-c76a4897b1e7/);
});
