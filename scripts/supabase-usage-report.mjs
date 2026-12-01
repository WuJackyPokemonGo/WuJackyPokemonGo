// Daily Supabase Free-plan usage report for Discord (GitHub Actions, 09:00 Taipei).
// Read-only, with a scoped token that has only Logs: Read, Usage analytics: Read and Disk Config: Read:
//   * config/disk/util (Disk Config): disk used per project, close to (not exactly) the database size;
//   * logs API (yesterday, Taipei): Edge Function calls and an egress estimate;
//   * usage.api-counts (Usage analytics): REST / Auth / Storage / Realtime request counts.
// Supabase has no public API for the Usage page, so egress is an estimate and the message says so.
// Storage size needs Database: Read, which this token does not have: the message says to check weekly.
// The paused old project is listed as paused when it cannot be read, never as a failure.
// Secrets (GitHub → Settings → Secrets and variables → Actions):
//   SUPABASE_USAGE_TOKEN   scoped personal access token: Logs + Usage analytics + Disk Config (Read)
//   DISCORD_USAGE_WEBHOOK  Discord channel webhook; when missing (or USAGE_DRY_RUN=1) nothing is sent
// Optional variable USAGE_PROJECTS: comma-separated project refs (default: the three projects).
// Nothing here writes to Supabase, and no secret is ever printed.
import {appendFileSync} from 'node:fs';
import {PROJECTS} from '../site-config.mjs';

const MB=1024**2,GB=1024**3;
// Free plan quotas (docs: manage-your-usage). Egress, storage and function calls are per organization.
export const FREE_LIMITS={db_bytes:500*MB,storage_bytes:1*GB,egress_bytes:5*GB,cached_egress_bytes:5*GB,function_calls:500000};
export const WARN_AT=0.8;
const NAMES={wlrwlqchlxehlvkyesnj:'正式',qhebuuydevjgpjhqeoxm:'測試',uhwhhdtwtzmuodvltijw:'舊專案'};
// Paused on purpose (old WuJackyPokemonGo project): unreadable means paused, not a failure.
export const PAUSED=new Set(['uhwhhdtwtzmuodvltijw']);
const KEYS=Object.fromEntries(Object.values(PROJECTS).map(p=>[new URL(p.url).hostname.split('.')[0],p.publishableKey]));
export const DEFAULT_PROJECTS=['wlrwlqchlxehlvkyesnj','qhebuuydevjgpjhqeoxm','uhwhhdtwtzmuodvltijw'];
// Rough size of an API answer other than the catalogue (orders, settings, analytics pings).
export const OTHER_API_BYTES=2048;

export const LOGS_SQL="select countIf(source='function_edge_logs' and log_attributes['request.method']!='OPTIONS') function_calls, sumIf(toInt64OrZero(log_attributes['response.headers.content_length']), source='function_edge_logs') function_bytes, sumIf(toInt64OrZero(log_attributes['res.headers.content_length']), source='storage_logs') storage_out_bytes, countIf(source='edge_logs' and log_attributes['request.path'] like '/rest/v1/rpc/storefront_catalog%') catalog_calls, countIf(source='edge_logs' and (log_attributes['request.path'] like '/rest/%' or log_attributes['request.path'] like '/auth/%') and not (log_attributes['request.path'] like '/rest/v1/rpc/storefront_catalog%')) other_api_calls, countIf(source='edge_logs' and log_attributes['request.path'] like '/storage/v1/object/public/%') public_file_requests from logs";

// Yesterday in Taipei (UTC+8) as a UTC window, plus the number of days in that month.
export function taipeiYesterday(now=new Date()){
 const t=new Date(now.getTime()+8*3600e3);const day=new Date(Date.UTC(t.getUTCFullYear(),t.getUTCMonth(),t.getUTCDate()-1));
 const start=new Date(day.getTime()-8*3600e3),end=new Date(start.getTime()+24*3600e3);
 const daysInMonth=new Date(Date.UTC(day.getUTCFullYear(),day.getUTCMonth()+1,0)).getUTCDate();
 return {label:day.toISOString().slice(0,10),start:start.toISOString(),end:end.toISOString(),daysInMonth};
}
const n=v=>{const x=Number(v);return Number.isFinite(x)?x:0};
export function size(bytes){return bytes>=GB?(bytes/GB).toFixed(2)+' GB':bytes>=MB?(bytes/MB).toFixed(1)+' MB':Math.round(bytes/1024)+' KB'}
const pct=(used,limit)=>Math.round(used/limit*1000)/10;

// Turn the raw numbers into percentages and warnings. Monthly figures project yesterday over the month.
export function buildReport({day,projects,paused=[]}){
 const items=[];const add=(key,label,used,limit,text,estimate=false,extra={})=>{const p=pct(used,limit);items.push({key,label,used,limit,percent:p,warn:!extra.unreadable&&used>=limit*WARN_AT,text,estimate,...extra})};
 // Monthly estimates need every project's log; a project whose log could not be read makes them unreadable.
 const logsMissing=projects.some(p=>p.logs_ok===false);
 // Database: per project (500 MB each). Disk used includes indexes and write-ahead log, so it is close to, not exactly, the database size.
 for(const p of projects.filter(p=>!PAUSED.has(p.ref)))if(p.disk_used_bytes!=null)add('db:'+p.ref,`資料庫磁碟用量（接近資料庫大小，${p.name}）`,n(p.disk_used_bytes),FREE_LIMITS.db_bytes,`${size(n(p.disk_used_bytes))}／500 MB`,false,{name:p.name});
  else if(p.disk_ok===false)add('db:'+p.ref,`資料庫磁碟用量（${p.name}）`,0,FREE_LIMITS.db_bytes,'讀不到',false,{name:p.name,unreadable:true});
 const calls=projects.reduce((s,p)=>s+n(p.function_calls),0),callsMonth=calls*day.daysInMonth;
 add('functions','Edge Function 呼叫（推估本月）',callsMonth,FREE_LIMITS.function_calls,`昨日 ${calls.toLocaleString('en-US')} 次 → 本月約 ${callsMonth.toLocaleString('en-US')}／500,000 次`,true,{unreadable:logsMissing});
 const egress=projects.reduce((s,p)=>s+n(p.function_bytes)+n(p.storage_out_bytes)+n(p.catalog_calls)*n(p.catalog_bytes)+n(p.other_api_calls)*OTHER_API_BYTES,0),egressMonth=egress*day.daysInMonth;
 add('egress','一般流量（估算，推估本月）',egressMonth,FREE_LIMITS.egress_bytes,`昨日約 ${size(egress)} → 本月約 ${size(egressMonth)}／5 GB`,true,{unreadable:logsMissing});
 const files=projects.reduce((s,p)=>s+n(p.public_file_requests),0);
 const api=['rest','auth','storage','realtime'].map(k=>[k,projects.reduce((s,p)=>s+n(p['total_'+k+'_requests']),0)]);
 const info=[`快取流量（公開圖片）：昨日公開圖片請求 ${files.toLocaleString('en-US')} 次（大小無法從記錄取得，請看 Usage 頁的 Cached Egress）`,
  `API 請求（近 24 小時，Usage analytics）：REST ${api[0][1].toLocaleString('en-US')}｜Auth ${api[1][1].toLocaleString('en-US')}｜Storage ${api[2][1].toLocaleString('en-US')}｜Realtime ${api[3][1].toLocaleString('en-US')}`];
 return {day:day.label,items,info,paused,warnings:items.filter(i=>i.warn)};
}
// Four short lines (Jacky, 12/01): status, database per project, egress, Edge Functions.
// ⚠️ only after an item at 80% or more; an unreadable number says 讀不到 (details go to the run log only).
export function discordMessage(report){
 const p=i=>i.unreadable?'讀不到':Math.round(i.percent)+'%'+(i.warn?' ⚠️':'');
 const db=report.items.filter(i=>i.key.startsWith('db:')),eg=report.items.find(i=>i.key==='egress'),fn=report.items.find(i=>i.key==='functions');
 const warnNames=report.items.filter(i=>i.warn).map(i=>i.key.startsWith('db:')?`資料庫（${i.name}）`:i.key==='egress'?'流量':'Edge Function');
 return [warnNames.length?`⚠️ 有項目超過 80%：${warnNames.join('、')}`:'✅ 用量正常',
  '資料庫：'+(db.length?db.map(i=>`${i.name} ${p(i)}`).join('｜'):'讀不到'),
  `流量：${p(eg)}（本月估）`,
  `Edge Function：${p(fn)}（本月估）`].join('\n');
}

export function createClient({token,fetcher=fetch}){
 const api=async(path,init={})=>{const r=await fetcher('https://api.supabase.com/v1'+path,{...init,headers:{Authorization:'Bearer '+token,'Content-Type':'application/json',...(init.headers||{})},signal:AbortSignal.timeout(30000)});
  if(!r.ok)throw Object.assign(Error(`Management API ${r.status}`),{status:r.status});return r.json()};
 return {
  // Usage analytics: request counts per service over the last 24 hours (interval=1day), summed.
  // Disk Config: Read. fs_used_bytes = used space on the project's database disk.
  diskUsed:async ref=>{const body=await api(`/projects/${ref}/config/disk/util`);const v=body?.metrics?.fs_used_bytes;if(!Number.isFinite(Number(v)))throw Object.assign(Error('no fs_used_bytes'),{status:'格式不符'});return Number(v)},
  apiCounts:async ref=>{const body=await api(`/projects/${ref}/analytics/endpoints/usage.api-counts?interval=1day`);const sum={};for(const row of body.result||[])for(const k of ['total_rest_requests','total_auth_requests','total_storage_requests','total_realtime_requests'])sum[k]=n(sum[k])+n(row[k]);return sum},
  logs:async(ref,day)=>{const q=new URLSearchParams({sql:LOGS_SQL,iso_timestamp_start:day.start,iso_timestamp_end:day.end});const body=await api(`/projects/${ref}/analytics/endpoints/logs?${q}`);return (body.result||[])[0]||{}},
  // One public catalogue page, the same request every shop visitor makes (a few KB).
  catalogBytes:async ref=>{const key=KEYS[ref];if(!key)return 0;const r=await fetcher(`https://${ref}.supabase.co/rest/v1/rpc/storefront_catalog`,{method:'POST',headers:{apikey:key,'Content-Type':'application/json','Accept-Encoding':'gzip'},body:JSON.stringify({p_offset:0,p_limit:100}),signal:AbortSignal.timeout(30000)});if(!r.ok)return 0;return (await r.arrayBuffer()).byteLength}
 };
}

export async function collect({client,projects,day}){
 const rows=[],errors=[],paused=[];
 for(const ref of projects){const name=NAMES[ref]||ref,row={ref,name},errs=[];
  try{row.disk_used_bytes=await client.diskUsed(ref)}catch(e){row.disk_ok=false;errs.push(`${name}：讀不到資料庫磁碟用量（GET /v1/projects/{ref}/config/disk/util，${e.status||'錯誤'}；需 Disk Config：Read）`)}
  try{Object.assign(row,await client.apiCounts(ref))}catch(e){errs.push(`${name}：讀不到 API 請求次數（usage.api-counts，${e.status||'錯誤'}）`)}
  try{Object.assign(row,await client.logs(ref,day))}catch(e){row.logs_ok=false;errs.push(`${name}：讀不到昨日記錄（${e.status||'錯誤'}）`)}
  // The paused old project: anything unreadable means "paused"; it is left out of the totals and is not an error.
  if(PAUSED.has(ref)&&errs.length){paused.push(name);continue}
  errors.push(...errs);
  try{row.catalog_bytes=await client.catalogBytes(ref)}catch{row.catalog_bytes=0}
  rows.push(row);
 }
 return {rows,errors,paused};
}

export function validWebhook(url){return /^https:\/\/(?:canary\.|ptb\.)?discord(?:app)?\.com\/api\/webhooks\/[0-9]+\/[A-Za-z0-9_-]+$/.test(url||'')}
export async function send({webhook,content,fetcher=fetch}){
 if(!validWebhook(webhook))throw Error('DISCORD_USAGE_WEBHOOK 格式不正確');
 const r=await fetcher(webhook,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({content,allowed_mentions:{parse:[]}}),signal:AbortSignal.timeout(15000)});
 if(!r.ok)throw Error('Discord 回應 '+r.status);
}

export async function main({env=process.env,fetcher=fetch,now=new Date(),log=console.log}={}){
 const day=taipeiYesterday(now),projects=(env.USAGE_PROJECTS||DEFAULT_PROJECTS.join(',')).split(',').map(s=>s.trim()).filter(Boolean);
 let content;
 if(!env.SUPABASE_USAGE_TOKEN){content=`**Wu Jacky Supabase 每日額度**｜${day.label}\n❔ 尚未設定 SUPABASE_USAGE_TOKEN，無法讀取用量。請依 docs/review/USAGE-REPORT.md 設定。`}
 else{const {rows,errors,paused}=await collect({client:createClient({token:env.SUPABASE_USAGE_TOKEN,fetcher}),projects,day});
  content=discordMessage(buildReport({day,projects:rows,paused}));
  for(const e of errors)log('讀不到：'+e);}
 log(content);
 if(env.GITHUB_STEP_SUMMARY)try{appendFileSync(env.GITHUB_STEP_SUMMARY,content+'\n')}catch{}
 const dry=env.USAGE_DRY_RUN==='1'||!env.DISCORD_USAGE_WEBHOOK;
 if(dry){log('（未送出 Discord：'+(env.DISCORD_USAGE_WEBHOOK?'USAGE_DRY_RUN=1':'尚未設定 DISCORD_USAGE_WEBHOOK')+'）');return {content,sent:false}}
 await send({webhook:env.DISCORD_USAGE_WEBHOOK,content,fetcher});log('已送出 Discord。');return {content,sent:true};
}
if(import.meta.url===`file://${process.argv[1]}`)main().catch(e=>{console.error('用量報表失敗：'+(e.message||e));process.exit(1)});
