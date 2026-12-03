// Public browser configuration: Supabase project URL and publishable key per environment.
// Never put a service-role key, secret or password here.
// Only the live site uses the production project; previews and local copies use the test project,
// so trying things out can never touch real orders or customers. Node scripts (no location)
// are server-side jobs for the live site and use production.
export const PROJECTS={
 production:{url:'https://wlrwlqchlxehlvkyesnj.supabase.co',publishableKey:'sb_publishable_yfVgQ8YVflrNwgaS9itjEQ__caQM9vS'},
 test:{url:'https://qhebuuydevjgpjhqeoxm.supabase.co',publishableKey:'sb_publishable_CS3GNkK33DqOdbbgR3Rw7g_GjAemFLV'}
};
// wujacky.com is the planned custom domain; listed ahead of the switch so both addresses use production.
export const PRODUCTION_HOSTS=['wujackypokemongo.github.io','wujacky.com','www.wujacky.com'];
export const isProductionOrigin=origin=>{try{const u=new URL(origin);return u.protocol==='https:'&&!u.port&&PRODUCTION_HOSTS.includes(u.hostname)}catch{return false}};
export function environmentFor(hostname){return hostname==null||PRODUCTION_HOSTS.includes(hostname)?'production':'test'}
export const ENVIRONMENT=environmentFor(typeof location==='undefined'?null:location.hostname);
export const SUPABASE_URL=PROJECTS[ENVIRONMENT].url;
export const SUPABASE_PUBLISHABLE_KEY=PROJECTS[ENVIRONMENT].publishableKey;
