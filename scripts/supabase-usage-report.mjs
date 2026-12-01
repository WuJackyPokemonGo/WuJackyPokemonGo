// Daily Supabase Free-plan report for Discord (GitHub Actions, 09:00 Taipei), three lines (Jacky, 12/01; Storage line removed,
// no Database: Read):
//   ✅ 用量正常 / ⚠️ 偏高：<items>
//   圖片流量（估）：本月約 X GB / 5 GB（Y%）  = yesterday's public image requests × average image size × days in month
//   今天補輕量版：N 張                         = light copies the workflow's first step made (USAGE_LIGHT_ADDED)
// ⚠️ only at 80% or more. Supabase has no public Usage-page API, so image traffic is an estimate.
// Read-only: only the Management API logs endpoint. Nothing is written to Supabase.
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

// Three lines: status, image traffic estimate, light copies made today. requests: yesterday's public image
// requests (null = unreadable); lightAdded: light copies the workflow made today (null = not run).
export function buildReport({day,requests,avgImageKb=AVG_IMAGE_KB,lightAdded=null}){
 const r={day:day.label,lightAdded};
 if(requests!=null){r.monthBytes=requests*avgImageKb*KB*day.daysInMonth;r.percent=Math.round(r.monthBytes/FREE_LIMITS.cached_egress_bytes*100);r.warn=r.monthBytes>=FREE_LIMITS.cached_egress_bytes*WARN_AT}
 return r;
}
export function discordMessage(r){
 return [r.warn?'⚠️ 偏高：圖片流量':'✅ 用量正常',
  r.monthBytes==null?'圖片流量（估）：讀不到':`圖片流量（估）：本月約 ${(r.monthBytes/GB).toFixed(2)} GB / 5 GB（${r.percent}%）${r.warn?' ⚠️':''}`,
  `今天補輕量版：${r.lightAdded==null?'未執行':r.lightAdded+' 張'}`].join('\n');
}

export function createClient({token,fetcher=fetch}){
 return {logs:async(ref,day)=>{const q=new URLSearchParams({sql:LOGS_SQL,iso_timestamp_start:day.start,iso_timestamp_end:day.end});
  const r=await fetcher(`https://api.supabase.com/v1/projects/${ref}/analytics/endpoints/logs?${q}`,{headers:{Authorization:'Bearer '+token},signal:AbortSignal.timeout(30000)});
  if(!r.ok)throw Object.assign(Error(`Management API ${r.status}`),{status:r.status});return ((await r.json()).result||[])[0]||{}}};
}

// Sum of yesterday's public image requests over the active projects; the paused project is skipped.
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
 const setAvg=Number(env.USAGE_AVG_IMAGE_KB)>0?Number(env.USAGE_AVG_IMAGE_KB):null;
 const lightAdded=/^\d+$/.test(env.USAGE_LIGHT_ADDED||'')?Number(env.USAGE_LIGHT_ADDED):null;
 let content;
 if(!env.SUPABASE_USAGE_TOKEN){content=discordMessage(buildReport({day,requests:null,lightAdded}));log('讀不到：尚未設定 SUPABASE_USAGE_TOKEN')}
 else{const {requests,errors}=await collect({client:createClient({token:env.SUPABASE_USAGE_TOKEN,fetcher}),projects,day});
  for(const e of errors)log('讀不到：'+e);
  // Average image size: the GitHub variable USAGE_AVG_IMAGE_KB if set (after slimming, about 40), else 389 KB.
  const avg=setAvg??AVG_IMAGE_KB;
  content=discordMessage(buildReport({day,requests,avgImageKb:avg,lightAdded}));
  if(requests!=null)log(`（${day.label} 公開圖片請求 ${requests} 次 × ${Math.round(avg)} KB × ${day.daysInMonth} 天）`)}
 log(content);
 if(env.GITHUB_STEP_SUMMARY)try{appendFileSync(env.GITHUB_STEP_SUMMARY,content+'\n')}catch{}
 const dry=env.USAGE_DRY_RUN==='1'||!env.DISCORD_USAGE_WEBHOOK;
 if(dry){log('（未送出 Discord：'+(env.DISCORD_USAGE_WEBHOOK?'USAGE_DRY_RUN=1':'尚未設定 DISCORD_USAGE_WEBHOOK')+'）');return {content,sent:false}}
 await send({webhook:env.DISCORD_USAGE_WEBHOOK,content,fetcher});log('已送出 Discord。');return {content,sent:true};
}
if(import.meta.url===`file://${process.argv[1]}`)main().catch(e=>{console.error('用量報表失敗：'+(e.message||e));process.exit(1)});
