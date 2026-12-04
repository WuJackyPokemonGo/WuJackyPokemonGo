// Decides what to write to data/catalog-snapshot.json.
// generated_at = when the product data last changed; checked_at = when it was last confirmed against Supabase.
// Readers (the shop fallback, the LINE helper) judge freshness by checked_at. To avoid a commit every 30 minutes,
// an unchanged catalog only refreshes checked_at once it is at least HEARTBEAT_MS old.
export const HEARTBEAT_MS=3*3600*1000;
// sourceVersion: Supabase's content fingerprint read before and after the fetch (null when it moved or is unknown).
// Pages use the snapshot instead of Supabase only while it matches, so a changed fingerprint is always written.
export function nextSnapshot(previous,products,now=new Date(),sourceVersion=null){
 const iso=now.toISOString(),v=sourceVersion?{source_version:sourceVersion}:{};
 if(!previous||JSON.stringify(previous.products)!==JSON.stringify(products))return {generated_at:iso,checked_at:iso,...v,products};
 const last=Date.parse(previous.checked_at??previous.generated_at??'');
 if(Number.isNaN(last)||now.getTime()-last>=HEARTBEAT_MS||(previous.source_version??null)!==sourceVersion)return {generated_at:previous.generated_at??iso,checked_at:iso,...v,products:previous.products};
 return null;
}
