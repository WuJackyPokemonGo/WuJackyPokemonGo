// Admin-only read of daily backup files kept in Cloudflare R2, for "restore from cloud backup".
// The browser never holds R2 keys: it asks this function with its own login, the database confirms the
// caller is a store admin (admin_job_control backup_get), and only that backup's manifest or a
// content-addressed media file (media/<sha256>) can be read. Nothing is written.
import {originMatcher} from '../_shared/origins.mjs';
export function createBackupFilesHandler({userClient,store,origins}){
 const allowed=originMatcher(origins);
 const headers=origin=>({'Cache-Control':'no-store','Access-Control-Allow-Origin':origin,'Vary':'Origin','Access-Control-Allow-Headers':'content-type,apikey,authorization,x-client-info','Access-Control-Allow-Methods':'POST,OPTIONS'});
 const json=(body,status,origin)=>new Response(JSON.stringify(body),{status,headers:{...headers(origin),'Content-Type':'application/json'}});
 return async request=>{
  const origin=request.headers.get('origin')||'';
  if(!allowed(origin))return new Response('Forbidden',{status:403});
  if(request.method==='OPTIONS')return new Response(null,{status:204,headers:headers(origin)});
  if(request.method!=='POST')return json({error:'method_not_allowed'},405,origin);
  if(!store)return json({error:'not_configured'},503,origin);
  try{
   const text=await request.text();if(text.length>1024)return json({error:'request_too_large'},413,origin);
   let id,path;try{({id,path}=JSON.parse(text))}catch{return json({error:'invalid_request'},400,origin)}
   const bearer=(request.headers.get('authorization')||'').match(/^Bearer\s+(\S+)$/i)?.[1]||'';
   if(!bearer)return json({error:'session_expired'},401,origin);
   if(!/^[0-9a-f-]{36}$/i.test(String(id||''))||typeof path!=='string')return json({error:'invalid_request'},400,origin);
   const info=await userClient(bearer).rpc('admin_job_control',{p_action:'backup_get',p_payload:{id}});
   if(info.error){const code=String(info.error.code||'');
    // An expired or invalid login says so (sign in again), instead of looking like a missing file.
    if(code==='PGRST301'||code==='PGRST302'||/jwt/i.test(info.error.message||''))return json({error:'session_expired'},401,origin);
    return json({error:code==='42501'?'forbidden':'not_found'},code==='42501'?403:404,origin)}
   const manifest=info.data?.manifest_path;
   if(!(path===manifest&&/^daily\/\d{4}-\d{2}-\d{2}\/manifest\.json$/.test(path))&&!/^media\/[a-f0-9]{64}$/.test(path))return json({error:'invalid_request'},400,origin);
   const file=await store.download(path);
   if(file.error)return json({error:file.error.status===404?'not_found':'unavailable'},file.error.status===404?404:502,origin);
   return new Response(file.data,{status:200,headers:{...headers(origin),'Content-Type':'application/octet-stream'}});
  }catch{return json({error:'unavailable'},502,origin)}
 };
}
