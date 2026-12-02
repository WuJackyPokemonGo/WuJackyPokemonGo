// Cloudflare R2 (S3-compatible API) with AWS Signature V4, using only fetch and WebCrypto, so it runs
// in Supabase Edge Functions (Deno) and in Node tests. The access key is used only to sign requests;
// it is never logged, returned or sent anywhere except as an HMAC signature to the R2 endpoint.
const enc=new TextEncoder();
const hex=b=>[...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,'0')).join('');
const sha256hex=async d=>hex(await crypto.subtle.digest('SHA-256',typeof d==='string'?enc.encode(d):d));
const hmac=async(key,msg)=>new Uint8Array(await crypto.subtle.sign('HMAC',await crypto.subtle.importKey('raw',key,{name:'HMAC',hash:'SHA-256'},false,['sign']),enc.encode(msg)));
// RFC 3986 encoding as S3 expects (encodeURIComponent leaves !'()* alone).
const rfc3986=s=>encodeURIComponent(s).replace(/[!'()*]/g,c=>'%'+c.charCodeAt(0).toString(16).toUpperCase());
export const encodeKey=key=>key.split('/').map(rfc3986).join('/');
const unxml=s=>String(s??'').replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&apos;/g,"'").replace(/&amp;/g,'&');

// Returns the headers to send (without Host, which fetch sets itself) including Authorization.
export async function signRequest({method,url,headers={},accessKeyId,secretAccessKey,region='auto',service='s3',payloadHash='UNSIGNED-PAYLOAD',now=new Date()}){
 const u=new URL(url),amzDate=now.toISOString().replace(/[-:]/g,'').replace(/\.\d{3}/,''),date=amzDate.slice(0,8);
 const h={};for(const [k,v] of Object.entries(headers))h[k.toLowerCase()]=String(v).trim();
 Object.assign(h,{host:u.host,'x-amz-date':amzDate,'x-amz-content-sha256':payloadHash});
 const names=Object.keys(h).sort();
 const query=[...u.searchParams].map(([k,v])=>[rfc3986(k),rfc3986(v)]).sort((a,b)=>a[0]<b[0]?-1:a[0]>b[0]?1:a[1]<b[1]?-1:a[1]>b[1]?1:0).map(([k,v])=>k+'='+v).join('&');
 const request=[method,u.pathname,query,names.map(n=>n+':'+h[n]).join('\n')+'\n',names.join(';'),payloadHash].join('\n');
 const scope=`${date}/${region}/${service}/aws4_request`;
 const toSign=['AWS4-HMAC-SHA256',amzDate,scope,await sha256hex(request)].join('\n');
 let key=await hmac(enc.encode('AWS4'+secretAccessKey),date);for(const part of [region,service,'aws4_request'])key=await hmac(key,part);
 const signature=hex(await hmac(key,toSign));
 delete h.host;
 return {...h,authorization:`AWS4-HMAC-SHA256 Credential=${accessKeyId}/${scope}, SignedHeaders=${names.join(';')}, Signature=${signature}`};
}

// Same shape as the Supabase storage bucket API the backup worker uses: {data,error} results.
export function r2Store({accountId,accessKeyId,secretAccessKey,bucket,fetchImpl=fetch,maxBytes=2*1024**3}){
 if(!/^[a-f0-9]{32}$/.test(accountId||'')||!accessKeyId||!secretAccessKey||!/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(bucket||''))throw Error('R2_CONFIG_INVALID');
 const base=`https://${accountId}.r2.cloudflarestorage.com/${bucket}`;
 const send=async(method,key,{query='',headers={},body}={})=>{const url=base+(key?'/'+encodeKey(key):'')+(query?'?'+query:'');
  return fetchImpl(url,{method,headers:await signRequest({method,url,headers,accessKeyId,secretAccessKey}),body,signal:AbortSignal.timeout(60000)})};
 // Error bodies are discarded so the connection is released (Deno keeps unread bodies open).
 const fail=async r=>{try{await r.body?.cancel()}catch{}return {data:null,error:{message:'R2 HTTP '+r.status,status:r.status}}};
 return {kind:'r2',maxBytes,
  async ensure(){/* The bucket is created by the owner in Cloudflare; a missing bucket fails on the first write. */},
  async download(key){const r=await send('GET',key);if(!r.ok)return await fail(r);return {data:await r.blob(),error:null}},
  async upload(key,blob,{contentType,upsert=false}={}){const headers={'content-type':contentType||blob.type||'application/octet-stream'};if(!upsert)headers['if-none-match']='*';
   const r=await send('PUT',key,{headers,body:blob});if(r.status===412){await fail(r);return {data:null,error:{message:'The resource already exists',status:412}}}if(!r.ok)return await fail(r);try{await r.body?.cancel()}catch{}return {data:{path:key},error:null}},
  async remove(keys){for(const key of keys){const r=await send('DELETE',key);if(!r.ok&&r.status!==404)return await fail(r);try{await r.body?.cancel()}catch{}}return {data:keys,error:null}},
  async list(root=''){const files=[];let token='';
   do{const q=new URLSearchParams({'list-type':'2','max-keys':'1000',prefix:root?root.replace(/\/?$/,'/'):''});if(token)q.set('continuation-token',token);
    const r=await send('GET','',{query:q.toString()});if(!r.ok){await fail(r);throw Error('BACKUP_LIST_FAILED')}const xml=await r.text();
    for(const m of xml.matchAll(/<Contents>([\s\S]*?)<\/Contents>/g)){const get=t=>unxml((m[1].match(new RegExp(`<${t}>([\\s\\S]*?)</${t}>`))||[])[1]);files.push({path:get('Key'),size:Number(get('Size')),updated_at:get('LastModified')})}
    token=/<IsTruncated>true<\/IsTruncated>/.test(xml)?unxml((xml.match(/<NextContinuationToken>([\s\S]*?)<\/NextContinuationToken>/)||[])[1]):'';
    if(files.length>10000)throw Error('OBJECT_COUNT_LIMIT');
   }while(token);
   return files.sort((a,b)=>a.path<b.path?-1:a.path>b.path?1:0)}
 };
}
// Reads the R2 settings from Edge Function secrets; null when R2 is not configured (backups stay in Supabase).
export function r2FromEnv(get,fetchImpl=fetch){
 const accountId=get('R2_ACCOUNT_ID'),accessKeyId=get('R2_ACCESS_KEY_ID'),secretAccessKey=get('R2_SECRET_ACCESS_KEY'),bucket=get('R2_BACKUP_BUCKET');
 if(!accountId&&!accessKeyId&&!secretAccessKey&&!bucket)return null;
 try{return r2Store({accountId,accessKeyId,secretAccessKey,bucket,fetchImpl})}
 // Half-configured secrets: the backup fails visibly (recorded and reported), notifications keep working.
 catch{const bad=()=>{throw Error('BACKUP_STORE_INVALID')};return {kind:'invalid',maxBytes:0,ensure:async()=>bad(),download:async()=>bad(),upload:async()=>bad(),remove:async()=>({data:[],error:null}),list:async()=>[]}}
}
