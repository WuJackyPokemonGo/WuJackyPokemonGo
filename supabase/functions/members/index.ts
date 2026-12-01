import {createClient} from 'npm:@supabase/supabase-js@2.118.0';
import {createMembersHandler} from './worker.mjs';
// Service role stays inside this function; callers are verified per request.
const client=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,{auth:{persistSession:false,autoRefreshToken:false}});
Deno.serve(createMembersHandler({client,origins:(Deno.env.get('CHECKOUT_ALLOWED_ORIGINS')||'').split(',').filter(Boolean)}));
