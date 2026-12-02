// Hourly health probe for the public Supabase API the shop depends on.
// Reads one catalog row with the public key (a few KB of uncached egress) and classifies the answer.
// Used by .github/workflows/supabase-health.yml to open or close a GitHub issue, so the owner is notified.
import {appendFileSync} from 'node:fs';
import {SUPABASE_URL,SUPABASE_PUBLISHABLE_KEY} from '../site-config.mjs';

export function classify(status,body=''){
 if(status>=200&&status<300)return {state:'ok',summary:'Supabase 正常。'};
 if(status===402||/exceed_[a-z_]*quota/i.test(body)){const quota=(body.match(/exceed_[a-z_]*quota/i)??['流量額度'])[0];return {state:'quota',summary:`Supabase 回傳 ${status}（${quota}）：免費方案額度用完，服務被限制。客人與 LINE 客服小幫手讀不到即時目錄，網站改用備份清單；下單與後台可能無法使用。`}}
 if(status===0)return {state:'down',summary:'連不上 Supabase（逾時或網路錯誤）。'};
 return {state:'down',summary:`Supabase 回傳 HTTP ${status}。`};
}

export async function probe(fetcher=fetch){
 try{
  const r=await fetcher(SUPABASE_URL+'/rest/v1/rpc/storefront_catalog',{method:'POST',headers:{apikey:SUPABASE_PUBLISHABLE_KEY,'Content-Type':'application/json'},body:JSON.stringify({p_offset:0,p_limit:1}),signal:AbortSignal.timeout(20000)});
  const body=r.ok?'':(await r.text().catch(()=>'')).slice(0,2000);
  return {...classify(r.status,body),status:r.status};
 }catch{return {...classify(0),status:0}}
}

// Daily backups must complete; alert when the last success is older than yesterday (Taipei date).
const dayNumber=d=>Math.floor(Date.parse(d+'T00:00:00Z')/86400000);
export function classifyBackup(h){
 if(!h||typeof h!=='object')return {state:'unknown',summary:'無法讀取備份狀態。'};
 if(!h.enabled)return {state:'ok',summary:'每日備份未啟用。'};
 const late=h.last_success_day?dayNumber(h.today)-dayNumber(h.last_success_day):null;
 if(late!==null&&late<=1)return {state:'ok',summary:`最近一次成功備份：${h.last_success_day}。`};
 const why=h.latest_error?`，最近一次（${h.latest_day}）狀態 ${h.latest_state}、錯誤 ${h.latest_error}`:h.latest_day?`，最近一次（${h.latest_day}）狀態 ${h.latest_state}`:'';
 return {state:'failing',summary:(h.last_success_day?`每日備份已 ${late} 天沒有成功（最後成功 ${h.last_success_day}）`:'近 30 天沒有任何一次每日備份成功')+why+'。'};
}
export async function probeBackup(fetcher=fetch){
 try{
  const r=await fetcher(SUPABASE_URL+'/rest/v1/rpc/backup_health',{method:'POST',headers:{apikey:SUPABASE_PUBLISHABLE_KEY,'Content-Type':'application/json'},body:'{}',signal:AbortSignal.timeout(20000)});
  if(!r.ok)return {state:'unknown',summary:`無法讀取備份狀態（HTTP ${r.status}）。`};
  return classifyBackup(await r.json());
 }catch{return {state:'unknown',summary:'無法讀取備份狀態（連線失敗）。'}}
}

if(import.meta.url===`file://${process.argv[1]}`){
 // Retry once so a single network blip does not open an alert.
 let result=await probe();if(result.state!=='ok')result=await probe();
 // Backup status is only meaningful while Supabase itself answers; an outage is already covered by the first alert.
 const backup=result.state==='ok'?await probeBackup():{state:'unknown',summary:'Supabase 異常，略過備份檢查。'};
 console.log(JSON.stringify({api:result,backup}));
 if(process.env.GITHUB_OUTPUT)appendFileSync(process.env.GITHUB_OUTPUT,`state=${result.state}\nsummary=${result.summary.replace(/\n/g,' ')}\nbackup_state=${backup.state}\nbackup_summary=${backup.summary.replace(/\n/g,' ')}\n`);
}
