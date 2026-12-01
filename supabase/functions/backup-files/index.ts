import {createClient} from 'npm:@supabase/supabase-js@2.118.0';
import {createBackupFilesHandler} from './worker.mjs';
import {r2FromEnv} from '../_shared/r2-store.mjs';
// Read-only, admin-only access to backups in R2. The caller's own login is passed to the database,
// which decides whether they are a store admin; no service-role key is used here.
const url=Deno.env.get('SUPABASE_URL')!,anon=Deno.env.get('SUPABASE_ANON_KEY')!;
const userClient=(bearer:string)=>createClient(url,anon,{auth:{persistSession:false,autoRefreshToken:false},global:{headers:{Authorization:'Bearer '+bearer}}});
const store=r2FromEnv(name=>Deno.env.get(name));
Deno.serve(createBackupFilesHandler({userClient,store:store&&store.kind==='r2'?store:null,origins:(Deno.env.get('CHECKOUT_ALLOWED_ORIGINS')||'').split(',').filter(Boolean)}));
