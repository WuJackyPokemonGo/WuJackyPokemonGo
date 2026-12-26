// Egress saver: the published snapshots (data/*.json on GitHub Pages) carry the content fingerprint Supabase
// had when they were written. Pages ask Supabase only for the current fingerprint (~100 bytes) and use the
// snapshot when it matches, so the full catalog is downloaded from Supabase only when the snapshot is behind.
import {SUPABASE_URL,SUPABASE_PUBLISHABLE_KEY} from './site-config.mjs';
const pending=new WeakMap();
// Resolves to {catalog,overrides} or null (RPC missing, refused or malformed): callers then read live data.
// Shared for 20 s, so loaders on one page load share one call, while the atlas's 60-second stock refresh asks again.
export function liveSnapshotVersion(fetcher=fetch,now=Date.now()){
 const hit=pending.get(fetcher);if(hit&&now-hit.at<20000)return hit.promise;
 const promise=(async()=>{try{
  const r=await fetcher(SUPABASE_URL+'/rest/v1/rpc/storefront_snapshot_version',{method:'POST',headers:{apikey:SUPABASE_PUBLISHABLE_KEY,'Content-Type':'application/json'},body:'{}',cache:'no-store',signal:AbortSignal.timeout(8000)});
  if(!r.ok)return null;const v=await r.json();
  return v&&typeof v.catalog==='string'&&typeof v.overrides==='string'?v:null;
 }catch{return null}})();
 pending.set(fetcher,{at:now,promise});return promise;
}
const isVersion=v=>typeof v==='string'&&/^[0-9a-f]{32}$/.test(v);
// Keep the first response for browsing fallback. Checkout only sees verified matches.
// onLive：資料庫有回應；onFile：備份檔讀到了。兩個不用等對方。
export async function readSnapshot(url,kind,fetcher=fetch,{onLive,onFile}={}){
 const [live,result]=await Promise.all([liveSnapshotVersion(fetcher).then(v=>{if(v)onLive?.();return v}),(async()=>{
  try{
   const r=await fetcher(url,{cache:'no-cache',signal:AbortSignal.timeout(8000)});
   if(r.ok){const data=await r.json();onFile?.(data);return {data}}
   if(r.status===429){
    const value=r.headers?.get?.('Retry-After')?.trim();
    const ms=!value?1000:/^\d+$/.test(value)?Number(value)*1000:Date.parse(value)-Date.now();
    return {retryMs:Number.isNaN(ms)?1000:Math.max(0,ms)};
   }
  }catch{}
  return {};
 })()]);
 const data=result.data;
 return {...result,current:!!(live&&data&&isVersion(data.source_version)&&data.source_version===live[kind])};
}
export async function matchingSnapshot(url,kind,fetcher=fetch){
 const {data,current}=await readSnapshot(url,kind,fetcher);
 return current?data:null;
}
