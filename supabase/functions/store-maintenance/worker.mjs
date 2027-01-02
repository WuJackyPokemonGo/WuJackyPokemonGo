import {fanOutOrdersAgent} from '../_shared/orders-agent-webhook.mjs';
const SOURCE_BUCKETS=['product-images','storefront-thumbnails'];
// Product rows may point at images shipped with the website (GitHub Pages) instead of Supabase Storage; those are versioned in git, not backed up here.
export const isStaticSitePath=path=>typeof path==='string'&&path.startsWith('assets/');
const INDEX_PATH='index/objects.json',INDEX_FORMAT='wu-jacky-backup-index',DOWNLOADS_PER_RUN=25,PROGRESS_BATCH=50;
const checked=r=>{if(r.error)throw Object.assign(Error('BACKEND_OPERATION_FAILED'),{code:r.error.code});return r.data};
const sha=async bytes=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(x=>x.toString(16).padStart(2,'0')).join('');
export async function listFiles(client,bucket,root=''){const files=[],folders=[root];while(folders.length){const folder=folders.shift();for(let offset=0;;offset+=200){const rows=checked(await client.storage.from(bucket).list(folder,{offset,limit:200,sortBy:{column:'name',order:'asc'}}));for(const r of rows){const path=(folder?folder+'/':'')+r.name;if(r.id==null)folders.push(path);else files.push({bucket,path,size:Number(r.metadata?.size??0),updated_at:r.updated_at})}if(files.length+folders.length>10000)throw Error('OBJECT_COUNT_LIMIT');if(rows.length<200)break}}return files.sort((a,b)=>(a.bucket+'/'+a.path).localeCompare(b.bucket+'/'+b.path))}
// Where the daily backup is written. Default: the private Supabase bucket app-backups. With R2 secrets set,
// the same files go to Cloudflare R2 instead (index.ts); the old Supabase copy is left untouched for the owner to remove.
export function supabaseBackupStore(client){const b=()=>client.storage.from('app-backups');return {kind:'supabase',maxBytes:512*1024*1024,
 async ensure(){const r=await client.storage.createBucket('app-backups',{public:false});if(r.error&&!/already exists|Duplicate/i.test(r.error.message??''))throw Error('BACKUP_BUCKET_FAILED')},
 download:p=>b().download(p),upload:(p,blob,o)=>b().upload(p,blob,o),remove:ps=>b().remove(ps),list:(root='')=>listFiles(client,'app-backups',root)}}
// 每則通知帶自己的編號。對方已收到、但回應遺失時會再送一次，兩則編號相同，看得出是同一則。
export const noticeText=n=>`${discordText(n.payload)}\n通知 #${String(n.id??'').replace(/\D/g,'')||'—'}（若收到兩則編號相同，就是同一則）`;
export function discordText(payload){
 const clean=v=>String(v??'').replace(/[\r\n]/g,' ').slice(0,120);
 if(payload.type==='daily'){const a=payload.analytics??{},e=a.events??{},t=payload.tasks??{};return `Wu Jacky 每日摘要｜${clean(payload.day)}（台灣時間）\n瀏覽 ${Number(e.page_view??0)} 次｜匿名工作階段 ${Number(a.sessions??0)}\n商品瀏覽 ${Number(e.product_view??0)} 次｜搜尋無結果 ${Number(e.search_empty??0)} 次\n加入清單 ${Number(e.cart_add??0)} 次｜移除 ${Number(e.cart_remove??0)} 次｜複製詢價 ${Number(e.inquiry_copy??0)} 次\n待處理訂單 ${Number(t.pending_orders??0)} 筆｜低庫存商品 ${Number(t.low_stock??0)} 件\n複製詢價不代表已傳送訊息或成立訂單。`}
 // Self-checkout notices: public order code only; no email, lookup code, account numbers or screenshots.
 // 8591 分台灣區／香港區：通知帶 p8591_region（'hk'＝香港區；沒帶＝台灣區，舊通知相容）。
 // 12/07：海外幣種直接送單。
 const OVERSEAS={alipay_hk:'港幣 Alipay（香港）',payme:'港幣 PayMe',fps:'港幣 轉數快（FPS）',alipay_cn:'人民幣 支付寶',wechat:'人民幣 微信支付',tng:'令吉 TNG',paypal:'美元 PayPal',wise:'美元 Wise',binance:'美元 Binance'};
 const method=(v,r)=>v==='p8591'?(r==='hk'?'8591 香港區':'8591 台灣區'):({bank:'轉帳／匯款',cardless:'無卡存款',cardless2:'無卡存款（第二家）',linepay:'LINE Pay（朋友代收）',...OVERSEAS})[v]||clean(v);
 if(payload.type==='checkout_order')return `Wu Jacky 新自助訂單 ${clean(payload.code)}\n金額 NT$ ${Number(payload.amount??0)}｜${method(payload.method,payload.p8591_region)}｜${Number(payload.units??0)} 件｜${clean(payload.line_name)}${/^[0-9]{1,12}$/.test(String(payload.p8591_member??''))?`\n8591 會員編號 No. ${payload.p8591_member}（請於 12 小時內開專屬賣場）`:''}${payload.method in OVERSEAS?'\n海外單：請於 12 小時內聯繫客人報價，聯繫後到後台按「已聯繫」（之後保留 24 小時）。':''}${[payload.p8591_payable,payload.p8591_subtotal,payload.p8591_fee].every(Number.isSafeInteger)?`\n商品小計 NT$ ${Number(payload.p8591_subtotal)}｜8591 手續費 NT$ ${Number(payload.p8591_fee)}｜8591 應付金額 NT$ ${Number(payload.p8591_payable)}（開賣場請用此金額）`:''}\n${clean(payload.at)}（台灣時間）\n請到後台查看。`;
 if(payload.type==='checkout_contact_waiting')return `Wu Jacky 海外單待聯繫提醒 ${clean(payload.code)}\n${clean(payload.line_name)}｜${method(payload.method)}｜已等候 ${Number(payload.hours??0)} 小時\n請聯繫客人報價，並到後台按「已聯繫」（未聯繫不會自動取消）。`;
 if(payload.type==='checkout_8591_waiting')return `Wu Jacky 8591 待開賣場提醒 ${clean(payload.code)}\n${clean(payload.line_name)}｜已等候 ${Number(payload.hours??0)} 小時\n請到後台開立專屬賣場（未開不會自動取消）。`;
 // 訂單提醒：寫入端是 checkout-safety-f1-f3-f4-f5.sql（自動取消、即將到期）和 order-wait-reminders.sql（待核對、待交付）。
 if(payload.type==='checkout_auto_cancelled')return `Wu Jacky 訂單已自動取消 ${clean(payload.code)}\n原因：${({unreported:'期限內沒有收到付款回報',p8591_unpaid:'8591 賣場保留期限內未付款',overseas_unpaid:'海外單報價後保留期限內未付款'})[payload.reason]||'保留期限已過'}\n金額 NT$ ${Number(payload.total??0)}｜${method(payload.method,payload.p8591_region)}｜${clean(payload.line_name)}\n${clean(payload.at)}（台灣時間）\n庫存已釋出；如果客人說已準時付款，請到後台核對。`;
 if(payload.type==='checkout_deadline_soon')return `Wu Jacky 訂單即將到期提醒 ${clean(payload.code)}\n${clean(payload.line_name)}｜${method(payload.method,payload.p8591_region)}｜剩 ${Number(payload.minutes_left??0)} 分鐘\n保留到 ${clean(payload.until)}（台灣時間），逾時會自動取消，請先核對是否已收款。`;
 if(payload.type==='checkout_report_waiting')return `Wu Jacky 付款待核對提醒 ${clean(payload.code)}\n客人回報付款已 ${Number(payload.hours??0)} 小時，請到後台對帳。`;
 if(payload.type==='checkout_delivery_waiting')return `Wu Jacky 待交付提醒 ${clean(payload.code)}\n收款後已 ${Number(payload.hours??0)} 小時，請到後台確認交付。`;
 if(payload.type==='checkout_payment_report')return `Wu Jacky 付款回報 ${clean(payload.code)}\n回報金額 NT$ ${Number(payload.amount??0)}（訂單 NT$ ${Number(payload.total??0)}）｜${method(payload.method,payload.p8591_region)}｜${Number(payload.units??0)} 件｜${clean(payload.line_name)}\n${clean(payload.at)}（台灣時間）\n請到後台核對截圖與入帳。`;
 if(payload.type==='new_order')return `Wu Jacky：新增待處理訂單 #${clean(payload.order_number)}，請到管理後台確認。`;
 if(payload.type==='refund_task')return `Wu Jacky：訂單 #${clean(payload.order_number)} 進入退款處理，請到後台確認。`;
 if(payload.type==='low_stock')return `Wu Jacky 低庫存提醒：${clean(payload.product)}，請核對供貨。`;
 if(payload.type==='stock_recovered')return `Wu Jacky 庫存已恢復：${clean(payload.product)}。`;
 if(payload.type==='checkout_expire_failed')return `Wu Jacky 逾時自動取消有 ${Number(payload.count??0)||'幾'} 筆沒有完成｜${clean(payload.day)}\n系統每 5 分鐘會再試；請到後台查看逾時未付款的訂單。`;
 return `Wu Jacky 系統提醒：${clean(payload.code||'TASK_FAILED')}｜${clean(payload.day)}，請到後台查看排程狀態。`;
}
export async function runMaintenance({client,token,fetchImpl=fetch,clock=()=>Date.now(),backupStore=supabaseBackupStore(client),env}={}){
 const rpc=async(action,payload={})=>checked(await client.rpc('maintenance_work',{p_token:token,p_action:action,p_payload:payload}));
 const claim=await rpc('claim');let backupResult='idle';
 if(claim.backup){const job=claim.backup,start=clock(),store=backupStore;try{
  await store.ensure();
  let plan=job.plan,media=job.media??{},cursor=job.cursor??0;
  if(!plan){plan=[];for(const bucket of SOURCE_BUCKETS)plan.push(...await listFiles(client,bucket));if(plan.reduce((n,x)=>n+x.size,0)>store.maxBytes)throw Error('BACKUP_STORAGE_LIMIT');await rpc('progress',{id:job.id,lease:job.lease,plan,cursor})}
  // Incremental backup: an object whose size and updated_at match the stored index, and whose content-addressed copy still exists, is reused without downloading it again.
  let index={};const idx=await store.download(INDEX_PATH);if(!idx.error){try{const parsed=JSON.parse(await idx.data.text());if(parsed?.format===INDEX_FORMAT&&parsed.objects&&typeof parsed.objects==='object')index=parsed.objects}catch{index={}}}
  const stored=new Map((await store.list('media')).map(f=>[f.path,f.size]));
  let downloads=0,indexChanged=false,batch={};
  // Objects already copied earlier in this same job (before a checkpoint) seed the index, so tomorrow does not download them again.
  for(const o of plan){const key=o.bucket+'/'+o.path,m=media[key];if(m&&!index[key]&&m.size===o.size){index[key]={...m,updated_at:o.updated_at};indexChanged=true}}
  const flush=async(extra={})=>{if(!Object.keys(batch).length&&!extra.release)return;await rpc('progress',{id:job.id,lease:job.lease,cursor,media:batch,...extra});batch={}};
  // One object: reuse the stored copy when the index proves it is the same file, otherwise download and copy it.
  // Returns null when this run's download budget is used up.
  const copy=async o=>{const key=o.bucket+'/'+o.path,prev=index[key];let entry;
   if(prev&&prev.size===o.size&&prev.updated_at===o.updated_at&&/^[a-f0-9]{64}$/.test(prev.sha256??'')&&prev.backup_path==='media/'+prev.sha256&&stored.get(prev.backup_path)===prev.size)entry={bucket:o.bucket,path:o.path,size:prev.size,content_type:prev.content_type,sha256:prev.sha256,backup_path:prev.backup_path};
   else{if(downloads>=DOWNLOADS_PER_RUN)return null;if(o.size>12*1024*1024)throw Error('OBJECT_SIZE_LIMIT');const blob=checked(await client.storage.from(o.bucket).download(o.path));downloads++;if(blob.size>12*1024*1024)throw Error('OBJECT_SIZE_LIMIT');const hash=await sha(await blob.arrayBuffer()),backupPath='media/'+hash;
    if(stored.get(backupPath)!==blob.size){const uploaded=await store.upload(backupPath,blob,{contentType:blob.type||'application/octet-stream',upsert:false});if(uploaded.error){if(!/already exists|Duplicate/i.test(uploaded.error.message??''))throw Error('BACKUP_OBJECT_WRITE_FAILED');const existing=await store.download(backupPath);if(existing.error||await sha(await existing.data.arrayBuffer())!==hash)throw Error('BACKUP_OBJECT_WRITE_FAILED')}stored.set(backupPath,blob.size)}
    entry={bucket:o.bucket,path:o.path,size:blob.size,content_type:blob.type||'application/octet-stream',sha256:hash,backup_path:backupPath};index[key]={...entry,updated_at:o.updated_at};indexChanged=true}
   return entry};
  // Objects before the cursor whose copy is not in this store (e.g. a job started before backups moved to R2) are copied again first.
  const repair=plan.slice(0,cursor).filter(o=>{const m=media[o.bucket+'/'+o.path];return !m||stored.get(m.backup_path)!==m.size});
  let repaired=0;
  for(const o of repair){if(clock()-start>=45000)break;const entry=await copy(o);if(!entry)break;const key=o.bucket+'/'+o.path;media[key]=entry;batch[key]=entry;repaired++;if(Object.keys(batch).length>=PROGRESS_BATCH)await flush()}
  if(repaired===repair.length)while(cursor<plan.length&&clock()-start<45000){const o=plan[cursor],key=o.bucket+'/'+o.path,entry=await copy(o);if(!entry)break;
   media[key]=entry;batch[key]=entry;cursor++;if(Object.keys(batch).length>=PROGRESS_BATCH)await flush();
  }
  if(indexChanged){const live=new Set(plan.map(o=>o.bucket+'/'+o.path));for(const k of Object.keys(index))if(!live.has(k))delete index[k];checked(await store.upload(INDEX_PATH,new Blob([JSON.stringify({format:INDEX_FORMAT,version:1,objects:index})],{type:'application/json'}),{contentType:'application/json',upsert:true}))}
  if(cursor<plan.length||repaired<repair.length){await flush({release:true});backupResult='pending'}else{await flush();
   // Every copy the manifest names must exist in this store before the backup is called complete.
   for(const m of Object.values(media))if(stored.get(m.backup_path)!==m.size)throw Error('BACKUP_OBJECT_MISSING');
   const manifest={format:'wu-jacky-cloud-backup',version:2,created_at:new Date(clock()).toISOString(),document:job.document,objects:Object.values(media)};
   const keys=new Set(manifest.objects.map(o=>o.bucket+'/'+o.path));for(const i of job.document.data.product_images??[])for(const [bucket,path]of[['product-images',i.storage_path],['product-images',i.thumbnail_path],['storefront-thumbnails',i.public_path]])if(path&&!isStaticSitePath(path)&&!keys.has(bucket+'/'+path))throw Error('REFERENCED_IMAGE_MISSING');
   const path='daily/'+job.day+'/manifest.json',body=JSON.stringify(manifest),existing=await store.download(path);if(existing.error)checked(await store.upload(path,new Blob([body],{type:'application/json'}),{contentType:'application/json',upsert:false}));else if(await existing.data.text()!==body){const old=JSON.parse(await existing.data.text());if(JSON.stringify(old.document)!==JSON.stringify(job.document)||JSON.stringify(old.objects)!==JSON.stringify(manifest.objects))throw Error('MANIFEST_CONFLICT')}
   await rpc('complete',{id:job.id,lease:job.lease,manifest_path:path,object_count:manifest.objects.length});backupResult='completed';
  }
 }catch(error){await rpc('fail',{id:job.id,lease:job.lease,code:/^[A-Z_]+$/.test(error.message)?error.message:'BACKUP_FAILED'});backupResult='failed'}}
 for(const n of claim.notifications??[]){let status='failed';const text=noticeText(n);if(/^https:\/\/discord\.com\/api\/webhooks\/[0-9]+\/[A-Za-z0-9_-]+$/.test(claim.webhook??'')){try{const response=await fetchImpl(claim.webhook,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({content:text,allowed_mentions:{parse:[]}}),signal:AbortSignal.timeout(10000)});status=response.ok?'delivered':'http_'+response.status}catch{status='network_unknown'}}try{await fanOutOrdersAgent({env,notification:n,text,sentAt:new Date(clock()).toISOString(),fetchImpl})}catch{/* Second destination must never change Discord delivery. */}await rpc('notification_result',{id:n.id,status})}
 const retention=await rpc('retention');
 // Listing the whole backup bucket costs egress, so sweep once a day: right after the daily backup completes, or in the 04:00 Taipei slot.
 const taipei=new Date(clock()).toLocaleTimeString('en-GB',{timeZone:'Asia/Taipei',hour12:false}),sweep=backupResult==='completed'||taipei<'04:15'&&taipei>='04:00';
 if(sweep)try{const keep=new Set(retention.keep_media??[]),files=await backupStore.list(''),cutoff=new Date(clock()-29*86400000).toLocaleDateString('sv-SE',{timeZone:'Asia/Taipei'}),remove=[];for(const f of files){if(f.path.startsWith('daily/')&&f.path.split('/')[1]<cutoff)remove.push(f.path);if(f.path.startsWith('media/')&&!keep.has(f.path)&&Date.parse(f.updated_at)<clock()-48*3600000)remove.push(f.path)}for(let i=0;i<remove.length;i+=100)checked(await backupStore.remove(remove.slice(i,i+100)))}catch{/* Retention retries on the next scheduled run; source media is never removed. */}
 return {backup:backupResult,notifications:(claim.notifications??[]).length};
}
