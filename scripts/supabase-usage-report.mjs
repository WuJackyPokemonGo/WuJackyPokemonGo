// Daily Supabase Free-plan report for Discord (GitHub Actions, 09:00 Taipei): Cached Egress only
// (product images), as Jacky decided on 12/01. Two lines:
//   ✅ 圖片流量正常 / ⚠️ 圖片流量偏高
//   圖片流量（估）：本月約 X GB / 5 GB（Y%）
// Estimate = yesterday's public image requests (logs API, Taipei day) × average image size × days in month.
// Supabase has no public API for the Usage page, so this is an estimate; ⚠️ only at 80% or more.
// Read-only: only the Management API logs endpoint (token: Logs Read). Nothing is written to Supabase.
// Secrets (GitHub → Settings → Secrets and variables → Actions):
//   SUPABASE_USAGE_TOKEN   scoped personal access token (Logs Read is all this report uses)
//   DISCORD_USAGE_WEBHOOK  Discord channel webhook; when missing (or USAGE_DRY_RUN=1) nothing is sent
// Optional variables: USAGE_PROJECTS (comma-separated refs), USAGE_AVG_IMAGE_KB (default 389, the
// current average product image size). The paused old project is skipped when it cannot be read.
// Details of anything unreadable go to the run log only; no secret is ever printed.
import {appendFileSync} from 'node:fs';

const KB=1024,GB=1024**3;
export const FREE_LIMITS={cached_egress_bytes:5*GB};
export const WARN_AT=0.8;
export const AVG_IMAGE_KB=389;
export const PAUSED=new Set(['uhwhhdtwtzmuodvltijw']);
export const DEFAULT_PROJECTS=['wlrwlqchlxehlvkyesnj','qhebuuydevjgpjhqeoxm','uhwhhdtwtzmuodvltijw'];
const NAMES={wlrwlqchlxehlvkyesnj:'正式',qhebuuydevjgpjhqeoxm:'測試',uhwhhdtwtzmuodvltijw:'舊專案'};

export const LOGS_SQL="select countIf(source='edge_logs' and log_attributes['request.path'] like '/storage/v1/object/public/%') public_file_requests from logs";

// Yesterday in Taipei (UTC+8) as a UTC window, plus the number of days in that month.
export function taipeiYesterday(now=new Date()){
 const t=new Date(now.getTime()+8*3600e3);const day=new Date(Date.UTC(t.getUTCFullYear(),t.getUTCMonth(),t.getUTCDate()-1));
 const start=new Date(day.getTime()-8*3600e3),end=new Date(start.getTime()+24*3600e3);
 const daysInMonth=new Date(Date.UTC(day.getUTCFullYear(),day.getUTCMonth()+1,0)).getUTCDate();
 return {label:day.toISOString().slice(0,10),start:start.toISOString(),end:end.toISOString(),daysInMonth};
}
const n=v=>{const x=Number(v);return Number.isFinite(x)?x:0};

// requests: yesterday's public image requests summed over the projects, or null when unreadable.
export function buildReport({day,requests,avgImageKb=AVG_IMAGE_KB}){
 if(requests==null)return {day:day.label,unreadable:true};
 const monthBytes=requests*avgImageKb*KB*day.daysInMonth,percent=Math.round(monthBytes/FREE_LIMITS.cached_egress_bytes*100);
 return {day:day.label,requests,monthBytes,percent,warn:monthBytes>=FREE_LIMITS.cached_egress_bytes*WARN_AT};
}
export function discordMessage(r){
 if(r.unreadable)return '❔ 圖片流量讀不到\n圖片流量（估）：讀不到（原因見 GitHub 執行紀錄）';
 return `${r.warn?'⚠️ 圖片流量偏高':'✅ 圖片流量正常'}\n圖片流量（估）：本月約 ${(r.monthBytes/GB).toFixed(2)} GB / 5 GB（${r.percent}%）`;
}

export function createClient({token,fetcher=fetch}){
 return {logs:async(ref,day)=>{const q=new URLSearchParams({sql:LOGS_SQL,iso_timestamp_start:day.start,iso_timestamp_end:day.end});
  const r=await fetcher(`https://api.supabase.com/v1/projects/${ref}/analytics/endpoints/logs?${q}`,{headers:{Authorization:'Bearer '+token},signal:AbortSignal.timeout(30000)});
  if(!r.ok)throw Object.assign(Error(`Management API ${r.status}`),{status:r.status});return ((await r.json()).result||[])[0]||{}}};
}

// Sum of yesterday's public image requests; null when an active project could not be read.
export async function collect({client,projects,day}){
 let total=0,ok=true;const errors=[];
 for(const ref of projects){
  try{total+=n((await client.logs(ref,day)).public_file_requests)}
  catch(e){if(PAUSED.has(ref))continue;ok=false;errors.push(`${NAMES[ref]||ref}：讀不到昨日記錄（${e.status||'錯誤'}）`)}
 }
 return {requests:ok?total:null,errors};
}

export function validWebhook(url){return /^https:\/\/(?:canary\.|ptb\.)?discord(?:app)?\.com\/api\/webhooks\/[0-9]+\/[A-Za-z0-9_-]+$/.test(url||'')}
export async function send({webhook,content,fetcher=fetch}){
 if(!validWebhook(webhook))throw Error('DISCORD_USAGE_WEBHOOK 格式不正確');
 const r=await fetcher(webhook,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({content,allowed_mentions:{parse:[]}}),signal:AbortSignal.timeout(15000)});
 if(!r.ok)throw Error('Discord 回應 '+r.status);
}

export async function main({env=process.env,fetcher=fetch,now=new Date(),log=console.log}={}){
 const day=taipeiYesterday(now),projects=(env.USAGE_PROJECTS||DEFAULT_PROJECTS.join(',')).split(',').map(s=>s.trim()).filter(Boolean);
 const avg=Number(env.USAGE_AVG_IMAGE_KB)>0?Number(env.USAGE_AVG_IMAGE_KB):AVG_IMAGE_KB;
 let content;
 if(!env.SUPABASE_USAGE_TOKEN){content=discordMessage({unreadable:true});log('讀不到：尚未設定 SUPABASE_USAGE_TOKEN')}
 else{const {requests,errors}=await collect({client:createClient({token:env.SUPABASE_USAGE_TOKEN,fetcher}),projects,day});
  for(const e of errors)log('讀不到：'+e);
  const r=buildReport({day,requests,avgImageKb:avg});content=discordMessage(r);
  if(!r.unreadable)log(`（${day.label} 公開圖片請求 ${requests} 次 × ${avg} KB × ${day.daysInMonth} 天）`)}
 log(content);
 if(env.GITHUB_STEP_SUMMARY)try{appendFileSync(env.GITHUB_STEP_SUMMARY,content+'\n')}catch{}
 const dry=env.USAGE_DRY_RUN==='1'||!env.DISCORD_USAGE_WEBHOOK;
 if(dry){log('（未送出 Discord：'+(env.DISCORD_USAGE_WEBHOOK?'USAGE_DRY_RUN=1':'尚未設定 DISCORD_USAGE_WEBHOOK')+'）');return {content,sent:false}}
 await send({webhook:env.DISCORD_USAGE_WEBHOOK,content,fetcher});log('已送出 Discord。');return {content,sent:true};
}
if(import.meta.url===`file://${process.argv[1]}`)main().catch(e=>{console.error('用量報表失敗：'+(e.message||e));process.exit(1)});
