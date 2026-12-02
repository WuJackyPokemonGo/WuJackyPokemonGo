// Allowed site addresses for the Edge Functions (CHECKOUT_ALLOWED_ORIGINS) and the Turnstile hostname
// (CHECKOUT_TURNSTILE_HOSTNAME). Written by hand in the Supabase dashboard, so the parsing forgives
// spaces, a trailing slash and upper case. A leading "*." allows exactly one subdomain level, which the
// Cloudflare Pages preview needs: every commit gets its own address such as 74a1215a.wujacky-preview.pages.dev.
// Only https is accepted for wildcards; http is allowed only for exact localhost entries (local testing).
const clean=v=>String(v??'').trim().toLowerCase().replace(/\/+$/,'');
export function parseList(value){return String(value??'').split(/[,\s]+/).map(clean).filter(Boolean)}
const sub=/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
function matchHost(pattern,host){
 if(pattern.startsWith('*.')){const base=pattern.slice(2);if(!host.endsWith('.'+base))return false;return sub.test(host.slice(0,-base.length-1))}
 return pattern===host}
export function originMatcher(list){
 const entries=(Array.isArray(list)?list.map(clean):parseList(list)).filter(Boolean);
 return origin=>{const o=clean(origin);const m=o.match(/^(https?):\/\/([^/:]+)(?::(\d+))?$/);if(!m)return false;
  return entries.some(e=>{const p=e.match(/^(https?):\/\/([^/:]+)(?::(\d+))?$/);if(!p||p[1]!==m[1]||(p[3]??'')!==(m[3]??''))return false;
   if(p[2].startsWith('*.')&&p[1]!=='https')return false;return matchHost(p[2],m[2])})}}
export function hostnameMatcher(list){const entries=(Array.isArray(list)?list.map(clean):parseList(list)).filter(Boolean);
 return host=>{const h=clean(host);return !!h&&entries.some(e=>matchHost(e,h))}}
