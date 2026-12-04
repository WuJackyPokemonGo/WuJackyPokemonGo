import test from 'node:test';import assert from 'node:assert/strict';
import {signRequest,r2Store,r2FromEnv} from '../supabase/functions/_shared/r2-store.mjs';
import {runMaintenance,supabaseBackupStore,discordText} from '../supabase/functions/store-maintenance/worker.mjs';
import {createBackupFilesHandler} from '../supabase/functions/backup-files/worker.mjs';
import {TABLES,PROJECT,createDataIOService,digest} from '../data-io-service.mjs';

const ACCOUNT='0123456789abcdef0123456789abcdef',KEY_ID='r2-test-key-id',SECRET='r2-test-secret-never-sent';
const doc=()=>({format:'wu-jacky-app-backup',version:2,project:PROJECT,created_at:'2026-12-01T01:00:00Z',data:Object.fromEntries(TABLES.map(t=>[t,[]]))});

// In-memory R2 (S3 API subset: GET/PUT/DELETE object, ListObjectsV2 with continuation, If-None-Match).
function fakeR2({pageSize=2}={}){
 const objects=new Map(),requests=[];
 const fetchImpl=async(url,init={})=>{const u=new URL(url);requests.push({url:String(url),init});
  assert.equal(u.host,ACCOUNT+'.r2.cloudflarestorage.com');
  const h=init.headers||{};assert.match(h.authorization,new RegExp(`^AWS4-HMAC-SHA256 Credential=${KEY_ID}/\\d{8}/auto/s3/aws4_request, SignedHeaders=[a-z0-9;-]+, Signature=[a-f0-9]{64}$`));
  assert.ok(!JSON.stringify(h).includes(SECRET)&&!String(url).includes(SECRET),'secret never leaves the signer');
  const [,bucket,...rest]=decodeURIComponent(u.pathname).split('/');assert.equal(bucket,'wujacky-backups');const key=rest.join('/');
  if(init.method==='GET'&&!key){const prefix=u.searchParams.get('prefix')||'',start=Number(u.searchParams.get('continuation-token')||0);
   const keys=[...objects.keys()].filter(k=>k.startsWith(prefix)).sort(),page=keys.slice(start,start+pageSize),more=start+pageSize<keys.length;
   return new Response(`<?xml version="1.0"?><ListBucketResult>${page.map(k=>`<Contents><Key>${k.replace(/&/g,'&amp;')}</Key><Size>${objects.get(k).bytes.length}</Size><LastModified>${objects.get(k).at}</LastModified></Contents>`).join('')}<IsTruncated>${more}</IsTruncated>${more?`<NextContinuationToken>${start+pageSize}</NextContinuationToken>`:''}</ListBucketResult>`)}
  if(init.method==='GET'){const o=objects.get(key);return o?new Response(o.bytes,{headers:{'content-type':o.type}}):new Response('',{status:404})}
  if(init.method==='PUT'){if(h['if-none-match']==='*'&&objects.has(key))return new Response('',{status:412});objects.set(key,{bytes:new Uint8Array(await new Response(init.body).arrayBuffer()),type:h['content-type'],at:'2026-11-01T00:00:00Z'});return new Response('')}
  if(init.method==='DELETE'){objects.delete(key);return new Response(null,{status:204})}
  return new Response('',{status:400})};
 return {objects,requests,fetchImpl,store:()=>r2Store({accountId:ACCOUNT,accessKeyId:KEY_ID,secretAccessKey:SECRET,bucket:'wujacky-backups',fetchImpl})};
}
// Supabase stand-in: source images, the old app-backups bucket, and a backup job that keeps progress like the database does.
function fakeSupabase({objects=3}={}){
 const source=new Map(Array.from({length:objects},(_,i)=>['file'+i+'.png',new Blob(['image'+i],{type:'image/png'})])),appBackups=new Map(),downloads=[];
 const job={id:'b',lease:'l',day:'2026-12-01',document:doc(),plan:null,media:{},cursor:0,done:false};
 const client={source,appBackups,downloads,job,
  rpc:async(n,a)=>{const p=a.p_payload||{};switch(a.p_action){
   case 'claim':return {data:{backup:job.done?null:{id:job.id,lease:job.lease,day:job.day,document:job.document,plan:job.plan,media:{...job.media},cursor:job.cursor},notifications:[]}};
   case 'progress':if(p.plan)job.plan=p.plan;Object.assign(job.media,p.media||{});job.cursor=Math.max(job.cursor,p.cursor??job.cursor);return {data:{}};
   case 'complete':job.done=true;return {data:{}};
   case 'fail':job.failed=p.code;return {data:{}};
   case 'retention':return {data:{keep_media:Object.values(job.media).map(m=>m.backup_path)}};
   default:return {data:{}}}},
  storage:{createBucket:async()=>({data:{}}),from(bucket){const map=bucket==='product-images'?source:bucket==='app-backups'?appBackups:new Map();return {
   list:async(prefix,{offset,limit})=>{const base=prefix?prefix+'/':'',seen=new Map();for(const [p,b] of map){if(!p.startsWith(base))continue;const rest=p.slice(base.length),i=rest.indexOf('/');if(i<0)seen.set(rest,{name:rest,id:rest,metadata:{size:b.size},updated_at:'2026-11-30T00:00:00Z'});else seen.set(rest.slice(0,i),{name:rest.slice(0,i),id:null})}return {data:[...seen.values()].sort((a,b)=>a.name.localeCompare(b.name)).slice(offset,offset+limit)}},
   download:async path=>{if(bucket!=='app-backups')downloads.push(path);return map.has(path)?{data:map.get(path)}:{error:{code:'NOT_FOUND'}}},
   upload:async(path,blob,o={})=>{if(map.has(path)&&!o.upsert)return {error:{message:'already exists'}};map.set(path,blob);return {data:{}}},
   remove:async paths=>{paths.forEach(p=>map.delete(p));return {data:{}}}}}}};
 return client;
}
const CLOCK=()=>Date.parse('2026-12-01T19:00:00Z');

test('signatures match the AWS Signature V4 documentation examples (GET object, list with query)',async()=>{
 const base={accessKeyId:'AKIAIOSFODNN7EXAMPLE',secretAccessKey:'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY',region:'us-east-1',payloadHash:'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',now:new Date('2013-05-24T00:00:00Z')};
 const get=await signRequest({...base,method:'GET',url:'https://examplebucket.s3.amazonaws.com/test.txt',headers:{Range:'bytes=0-9'}});
 assert.match(get.authorization,/Signature=f0e8bdb87c964420e857bd35b5d6ed310bd44f0170aba48dd91039c6036bdb41$/);
 const list=await signRequest({...base,method:'GET',url:'https://examplebucket.s3.amazonaws.com/?max-keys=2&prefix=J'});
 assert.match(list.authorization,/Signature=34b48302e7b5fa45bde8084f4b7868a86f0a534bc59db6670ed5711ef69dc6f7$/);
 assert.equal(get.host,undefined,'fetch sets Host itself');
});
test('R2 store: no silent overwrite, paged listing, delete, missing file',async()=>{
 const r2=fakeR2(),s=r2.store();
 assert.equal((await s.upload('media/a',new Blob(['x']),{upsert:false})).error,null);
 assert.match((await s.upload('media/a',new Blob(['y']),{upsert:false})).error.message,/already exists/);
 assert.equal((await s.upload('index/objects.json',new Blob(['{}']),{upsert:true})).error,null);
 for(const k of ['media/b','media/c','daily/2026-11-01/manifest.json'])await s.upload(k,new Blob(['z']));
 assert.deepEqual((await s.list('media')).map(f=>f.path),['media/a','media/b','media/c'],'three pages of two');
 assert.equal((await s.list('')).length,5);
 assert.equal(await (await s.download('media/a')).data.text(),'x');
 assert.equal((await s.download('media/none')).error.status,404);
 await s.remove(['media/a','media/b']);assert.deepEqual([...r2.objects.keys()].sort(),['daily/2026-11-01/manifest.json','index/objects.json','media/c']);
 assert.throws(()=>r2Store({accountId:'x',accessKeyId:KEY_ID,secretAccessKey:SECRET,bucket:'wujacky-backups'}),/R2_CONFIG_INVALID/);
});
test('daily backup to R2: complete manifest and media in R2, nothing new in Supabase app-backups, next day downloads nothing',async()=>{
 const r2=fakeR2(),c=fakeSupabase({objects:3});
 assert.equal((await runMaintenance({client:c,token:'t',clock:CLOCK,backupStore:r2.store()})).backup,'completed');
 assert.equal(c.appBackups.size,0,'the Supabase bucket is not written');
 const manifest=JSON.parse(new TextDecoder().decode(r2.objects.get('daily/2026-12-01/manifest.json').bytes));
 assert.equal(manifest.objects.length,3);
 for(const o of manifest.objects){assert.ok(r2.objects.has(o.backup_path));assert.equal(o.sha256,await digest(r2.objects.get(o.backup_path).bytes))}
 assert.ok(r2.objects.has('index/objects.json'));
 Object.assign(c.job,{day:'2026-12-02',plan:null,media:{},cursor:0,done:false});c.downloads.length=0;
 assert.equal((await runMaintenance({client:c,token:'t',clock:CLOCK,backupStore:r2.store()})).backup,'completed');
 assert.equal(c.downloads.length,0,'unchanged images reused from the R2 index');
});
test('switching to R2 in the middle of a job copies the earlier part again before completing',async()=>{
 const r2=fakeR2(),c=fakeSupabase({objects:30});
 // Day starts on Supabase: 25 of 30 copied into app-backups, then the job pauses.
 assert.equal((await runMaintenance({client:c,token:'t',clock:CLOCK,backupStore:supabaseBackupStore(c)})).backup,'pending');
 assert.equal(c.job.cursor,25);
 // R2 secrets are set: the 25 earlier copies are not in R2, so they are copied first.
 let result,runs=0;do{result=(await runMaintenance({client:c,token:'t',clock:CLOCK,backupStore:r2.store()})).backup;runs++}while(result==='pending'&&runs<5);
 assert.equal(result,'completed');
 const manifest=JSON.parse(new TextDecoder().decode(r2.objects.get('daily/2026-12-01/manifest.json').bytes));
 assert.equal(manifest.objects.length,30);for(const o of manifest.objects)assert.ok(r2.objects.has(o.backup_path),'every copy is in R2: '+o.path);
 assert.ok(c.appBackups.size>0,'the old Supabase copy is left as it was');
});
test('R2 retention removes daily manifests older than 29 days and unreferenced media, never the source images',async()=>{
 const r2=fakeR2(),c=fakeSupabase({objects:1});c.job.done=true;const s=r2.store();
 await s.upload('daily/2026-10-01/manifest.json',new Blob(['old']));await s.upload('daily/2026-11-30/manifest.json',new Blob(['new']));await s.upload('media/'+'0'.repeat(64),new Blob(['orphan']));
 const listed=()=>r2.objects.size;
 await runMaintenance({client:c,token:'t',clock:CLOCK,backupStore:s});
 assert.equal(listed(),3,'outside the daily slot, with no backup just completed, the bucket is not listed or swept');
 await runMaintenance({client:c,token:'t',clock:()=>Date.parse('2026-12-01T20:05:00Z'),backupStore:s});
 assert.deepEqual([...r2.objects.keys()].sort(),['daily/2026-11-30/manifest.json']);assert.equal(c.source.size,1);
});
test('R2 secrets: none keeps Supabase; half-set fails only the backup, visibly',async()=>{
 assert.equal(r2FromEnv(()=>undefined),null);
 const env={R2_ACCOUNT_ID:ACCOUNT,R2_ACCESS_KEY_ID:KEY_ID,R2_SECRET_ACCESS_KEY:SECRET,R2_BACKUP_BUCKET:'wujacky-backups'};
 assert.equal(r2FromEnv(n=>env[n]).kind,'r2');
 const half=r2FromEnv(n=>n==='R2_ACCOUNT_ID'?ACCOUNT:undefined);assert.equal(half.kind,'invalid');
 const c=fakeSupabase();assert.equal((await runMaintenance({client:c,token:'t',clock:CLOCK,backupStore:half})).backup,'failed');assert.equal(c.job.failed,'BACKUP_STORE_INVALID');
});
test('backup-files: admin only, only that backup\'s manifest or a media hash, read only',async()=>{
 const r2=fakeR2(),s=r2.store();await s.upload('daily/2026-12-01/manifest.json',new Blob(['{"m":1}']));const hash='a'.repeat(64);await s.upload('media/'+hash,new Blob(['img']));
 const ORIGIN='https://shop.example',ID='11111111-1111-4111-8111-111111111111',seen=[];
 const userClient=bearer=>({rpc:async(n,a)=>{seen.push({bearer,n,a});if(bearer==='expired')return {error:{code:'PGRST301',message:'JWT expired'}};if(bearer==='down')throw Error('network');return bearer==='admin'?{data:{manifest_path:'daily/2026-12-01/manifest.json'}}:{error:{code:'42501'}}}});
 const h=createBackupFilesHandler({userClient,store:s,origins:[ORIGIN]});
 const call=(body,{bearer='admin',origin=ORIGIN}={})=>h(new Request('https://x/functions/v1/backup-files',{method:'POST',headers:{origin,'content-type':'application/json',...(bearer?{authorization:'Bearer '+bearer}:{})},body:JSON.stringify(body)}));
 assert.equal((await call({id:ID,path:'daily/2026-12-01/manifest.json'},{origin:'https://evil.example'})).status,403);
 assert.equal((await call({id:ID,path:'daily/2026-12-01/manifest.json'},{bearer:''})).status,401);
 assert.equal((await call({id:ID,path:'daily/2026-12-01/manifest.json'},{bearer:'member'})).status,403);
 assert.equal((await call({id:ID,path:'daily/2026-12-01/manifest.json'},{bearer:'expired'})).status,401,'expired login: sign in again, not "missing file"');
 assert.equal((await call({id:ID,path:'daily/2026-12-01/manifest.json'},{bearer:'down'})).status,502);
 assert.equal((await h(new Request('https://x',{method:'POST',headers:{origin:ORIGIN,authorization:'Bearer admin'},body:'{bad json'}))).status,400);
 let r=await call({id:ID,path:'daily/2026-12-01/manifest.json'});assert.equal(r.status,200);assert.equal(await r.text(),'{"m":1}');assert.equal(r.headers.get('cache-control'),'no-store');
 r=await call({id:ID,path:'media/'+hash});assert.equal(await r.text(),'img');
 for(const path of ['daily/2026-11-01/manifest.json','index/objects.json','media/../index/objects.json','media/abc'])assert.equal((await call({id:ID,path})).status,400,path);
 assert.equal((await call({id:ID,path:'media/'+'b'.repeat(64)})).status,404);
 assert.deepEqual(seen[0].a,{p_action:'backup_get',p_payload:{id:ID}});
 assert.ok(r2.requests.every(q=>['GET','PUT'].includes(q.init.method)));
 assert.equal((await createBackupFilesHandler({userClient,store:null,origins:[ORIGIN]})(new Request('https://x',{method:'POST',headers:{origin:ORIGIN},body:'{}'}))).status,503,'not configured');
});
test('restore from a cloud backup reads R2 through backup-files when the file is not in Supabase',async()=>{
 const ID='11111111-1111-4111-8111-111111111111',manifest={format:'wu-jacky-cloud-backup',version:2,created_at:'2026-12-01T00:00:00Z',document:doc(),objects:[]},invoked=[];
 const client={rpc:async(n,a)=>({data:a.p_action==='backup_get'?{manifest_path:'daily/2026-12-01/manifest.json'}:{}}),
  storage:{from:()=>({download:async()=>({error:{message:'Object not found'}})})},
  functions:{invoke:async(name,{body})=>{invoked.push({name,body});return {data:new Blob([JSON.stringify(manifest)],{type:'application/octet-stream'}),error:null}}}};
 const mem=new Map(),journal={getItem:k=>mem.get(k)??null,setItem:(k,v)=>mem.set(k,v),removeItem:k=>mem.delete(k)};
 const s=createDataIOService(client,journal);s.attach('admin-1');
 const got=await s.getCloudBackup(ID);assert.equal(got.format,'wu-jacky-cloud-backup');
 assert.deepEqual(invoked,[{name:'backup-files',body:{id:ID,path:'daily/2026-12-01/manifest.json'}}]);
});
test('Discord 8591 amounts are printed only when all three are whole numbers (no NaN)',()=>{
 const base={type:'checkout_order',code:'WJ-1',amount:1100,method:'p8591',units:1,line_name:'a',p8591_member:'1234567'};
 assert.match(discordText({...base,p8591_payable:1170,p8591_subtotal:1100,p8591_fee:70}),/8591 手續費 NT\$ 70/);
 const partial=discordText({...base,p8591_payable:1170});assert.doesNotMatch(partial,/NaN/);assert.doesNotMatch(partial,/8591 手續費/);
});
test('R2 error responses are closed (body cancelled) so connections are released',async()=>{
 let cancelled=0;const fetchImpl=async()=>({ok:false,status:500,body:{cancel:async()=>{cancelled++}}});
 const s=r2Store({accountId:ACCOUNT,accessKeyId:KEY_ID,secretAccessKey:SECRET,bucket:'wujacky-backups',fetchImpl});
 assert.equal((await s.download('media/x')).error.status,500);assert.equal((await s.upload('media/x',new Blob(['a']))).error.status,500);assert.equal((await s.remove(['media/x'])).error.status,500);
 await assert.rejects(s.list('media'),/BACKUP_LIST_FAILED/);assert.equal(cancelled,4);
});
