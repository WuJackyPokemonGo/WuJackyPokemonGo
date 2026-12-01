// Daily Supabase Free-plan usage report for Discord (GitHub Actions, 09:00 Taipei).
// Read-only: database size and storage size through the Management API read-only query, and
// yesterday's (Taipei) requests from the logs API. Supabase has no public API for the Usage page,
// so egress is an estimate from logs; the message says so and points to the Usage page.
// Secrets (GitHub → Settings → Secrets and variables → Actions):
//   SUPABASE_USAGE_TOKEN   scoped personal access token: Database Read + Logs Read on the projects
//   DISCORD_USAGE_WEBHOOK  Discord channel webhook; when missing (or USAGE_DRY_RUN=1) nothing is sent
// Optional variable USAGE_PROJECTS: comma-separated project refs (default: both projects).
// Nothing here writes to Supabase, and no secret is ever printed.
import {appendFileSync} from 'node:fs';
import {PROJECTS} from '../site-config.mjs';

const MB=1024**2,GB=1024**3;
// Free plan quotas (docs: manage-your-usage). Egress, storage and function calls are per organization.
export const FREE_LIMITS={db_bytes:500*MB,storage_bytes:1*GB,egress_bytes:5*GB,cached_egress_bytes:5*GB,function_calls:500000};
export const WARN_AT=0.8;
const NAMES={wlrwlqchlxehlvkyesnj:'正式',qhebuuydevjgpjhqeoxm:'測試'};
const KEYS=Object.fromEntries(Object.values(PROJECTS).map(p=>[new URL(p.url).hostname.split('.')[0],p.publishableKey]));
export const DEFAULT_PROJECTS=['wlrwlqchlxehlvkyesnj','qhebuuydevjgpjhqeoxm'];
// Rough size of an API answer other than the catalogue (orders, settings, analytics pings).
export const OTHER_API_BYTES=2048;

export const SIZE_SQL="select pg_database_size(current_database())::bigint as db_bytes, coalesce((select sum((metadata->>'size')::bigint) from storage.objects),0)::bigint as storage_bytes, coalesce((select avg((metadata->>'size')::bigint) from storage.objects where bucket_id in('storefront-thumbnails','product-images')),0)::bigint as avg_public_file_bytes";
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
export function buildReport({day,projects}){
 const items=[];const add=(key,label,used,limit,text,estimate=false)=>{const p=pct(used,limit);items.push({key,label,used,limit,percent:p,warn:used>=limit*WARN_AT,text,estimate})};
 for(const p of projects)add('db:'+p.ref,`資料庫大小（${p.name}）`,n(p.db_bytes),FREE_LIMITS.db_bytes,`${size(n(p.db_bytes))}／500 MB`);
 const storage=projects.reduce((s,p)=>s+n(p.storage_bytes),0);add('storage','儲存空間（組織合計）',storage,FREE_LIMITS.storage_bytes,`${size(storage)}／1 GB`);
 const calls=projects.reduce((s,p)=>s+n(p.function_calls),0),callsMonth=calls*day.daysInMonth;
 add('functions','Edge Function 呼叫（推估本月）',callsMonth,FREE_LIMITS.function_calls,`昨日 ${calls.toLocaleString('en-US')} 次 → 本月約 ${callsMonth.toLocaleString('en-US')}／500,000 次`,true);
 const egress=projects.reduce((s,p)=>s+n(p.function_bytes)+n(p.storage_out_bytes)+n(p.catalog_calls)*n(p.catalog_bytes)+n(p.other_api_calls)*OTHER_API_BYTES,0),egressMonth=egress*day.daysInMonth;
 add('egress','一般流量（估算，推估本月）',egressMonth,FREE_LIMITS.egress_bytes,`昨日約 ${size(egress)} → 本月約 ${size(egressMonth)}／5 GB`,true);
 const files=projects.reduce((s,p)=>s+n(p.public_file_requests),0),cached=projects.reduce((s,p)=>s+n(p.public_file_requests)*n(p.avg_public_file_bytes),0),cachedMonth=cached*day.daysInMonth;
 add('cached','快取流量（公開圖片，估算，推估本月）',cachedMonth,FREE_LIMITS.cached_egress_bytes,`昨日公開圖片請求 ${files.toLocaleString('en-US')} 次、約 ${size(cached)} → 本月約 ${size(cachedMonth)}／5 GB`,true);
 return {day:day.label,items,warnings:items.filter(i=>i.warn)};
}
export function discordMessage(report,errors=[]){
 const lines=[`**Wu Jacky Supabase 每日額度**｜${report.day}（台灣時間，免費方案）`];
 lines.push(report.warnings.length?`⚠️ 有 ${report.warnings.length} 項超過 80%，請盡快處理。`:'✅ 全部低於 80%。');
 for(const i of report.items)lines.push(`${i.warn?'⚠️':'・'} ${i.label}：${i.percent}%（${i.text}）`);
 for(const e of errors)lines.push(`❔ ${e}`);
 lines.push('「估算」是用昨日記錄推估整月；Supabase 沒有公開的用量 API，正式數字以 Organization → Usage 頁為準。');
 return lines.join('\n').slice(0,1900);
}

export function createClient({token,fetcher=fetch}){
 const api=async(path,init={})=>{const r=await fetcher('https://api.supabase.com/v1'+path,{...init,headers:{Authorization:'Bearer '+token,'Content-Type':'application/json',...(init.headers||{})},signal:AbortSignal.timeout(30000)});
  if(!r.ok)throw Object.assign(Error(`Management API ${r.status}`),{status:r.status});return r.json()};
 return {
  sizes:async ref=>{const rows=await api(`/projects/${ref}/database/query/read-only`,{method:'POST',body:JSON.stringify({query:SIZE_SQL})});return Array.isArray(rows)?rows[0]:rows?.result?.[0]},
  logs:async(ref,day)=>{const q=new URLSearchParams({sql:LOGS_SQL,iso_timestamp_start:day.start,iso_timestamp_end:day.end});const body=await api(`/projects/${ref}/analytics/endpoints/logs?${q}`);return (body.result||[])[0]||{}},
  // One public catalogue page, the same request every shop visitor makes (a few KB).
  catalogBytes:async ref=>{const key=KEYS[ref];if(!key)return 0;const r=await fetcher(`https://${ref}.supabase.co/rest/v1/rpc/storefront_catalog`,{method:'POST',headers:{apikey:key,'Content-Type':'application/json','Accept-Encoding':'gzip'},body:JSON.stringify({p_offset:0,p_limit:100}),signal:AbortSignal.timeout(30000)});if(!r.ok)return 0;return (await r.arrayBuffer()).byteLength}
 };
}

export async function collect({client,projects,day}){
 const rows=[],errors=[];
 for(const ref of projects){const name=NAMES[ref]||ref,row={ref,name};
  try{Object.assign(row,await client.sizes(ref))}catch(e){errors.push(`${name}：讀不到資料庫／儲存大小（${e.status||'錯誤'}）`)}
  try{Object.assign(row,await client.logs(ref,day))}catch(e){errors.push(`${name}：讀不到昨日記錄（${e.status||'錯誤'}）`)}
  try{row.catalog_bytes=await client.catalogBytes(ref)}catch{row.catalog_bytes=0}
  rows.push(row);
 }
 return {rows,errors};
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
 else{const {rows,errors}=await collect({client:createClient({token:env.SUPABASE_USAGE_TOKEN,fetcher}),projects,day});
  content=discordMessage(buildReport({day,projects:rows}),errors)}
 log(content);
 if(env.GITHUB_STEP_SUMMARY)try{appendFileSync(env.GITHUB_STEP_SUMMARY,content+'\n')}catch{}
 const dry=env.USAGE_DRY_RUN==='1'||!env.DISCORD_USAGE_WEBHOOK;
 if(dry){log('（未送出 Discord：'+(env.DISCORD_USAGE_WEBHOOK?'USAGE_DRY_RUN=1':'尚未設定 DISCORD_USAGE_WEBHOOK')+'）');return {content,sent:false}}
 await send({webhook:env.DISCORD_USAGE_WEBHOOK,content,fetcher});log('已送出 Discord。');return {content,sent:true};
}
if(import.meta.url===`file://${process.argv[1]}`)main().catch(e=>{console.error('用量報表失敗：'+(e.message||e));process.exit(1)});
