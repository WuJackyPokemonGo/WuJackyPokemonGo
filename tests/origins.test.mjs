import test from 'node:test';import assert from 'node:assert/strict';
import {originMatcher,hostnameMatcher,parseList} from '../supabase/functions/_shared/origins.mjs';
import {createCheckoutHandler} from '../supabase/functions/self-checkout/worker.mjs';
test('allowed origins forgive spaces, a trailing slash and upper case (hand-typed in the dashboard)',()=>{
 const ok=originMatcher(' https://Wujacky-Preview.pages.dev/ , https://wujackypokemongo.github.io');
 assert.equal(ok('https://wujacky-preview.pages.dev'),true);assert.equal(ok('https://wujackypokemongo.github.io'),true);
 assert.deepEqual(parseList('a/, B ,,c'),['a','b','c']);
});
test('a *. entry allows one subdomain level: every Cloudflare Pages preview address, nothing else',()=>{
 const ok=originMatcher('https://*.wujacky-preview.pages.dev,https://wujacky-preview.pages.dev,http://localhost:8080');
 for(const o of ['https://74a1215a.wujacky-preview.pages.dev','https://self-checkout-20261201.wujacky-preview.pages.dev','https://wujacky-preview.pages.dev','http://localhost:8080'])assert.equal(ok(o),true,o);
 for(const o of ['https://evilwujacky-preview.pages.dev','https://a.b.wujacky-preview.pages.dev','http://74a1215a.wujacky-preview.pages.dev','https://wujacky-preview.pages.dev.evil.com','https://74a1215a.wujacky-preview.pages.dev:444','http://localhost:9999','','null','https://-x.wujacky-preview.pages.dev'])assert.equal(ok(o),false,o);
 assert.equal(originMatcher('')('https://wujacky-preview.pages.dev'),false,'nothing set: everything refused');
 assert.equal(originMatcher('http://*.example.com')('http://a.example.com'),false,'wildcards need https');
});
test('Turnstile hostname check uses the same rule',()=>{
 const ok=hostnameMatcher('*.wujacky-preview.pages.dev, wujacky-preview.pages.dev');
 assert.equal(ok('74a1215a.wujacky-preview.pages.dev'),true);assert.equal(ok('wujacky-preview.pages.dev'),true);assert.equal(ok('evil.pages.dev'),false);assert.equal(ok(''),false);
});
test('self-checkout: a preview address passes the preflight with its own origin echoed; Turnstile hostname matches the wildcard',async()=>{
 const seen=[];const handler=createCheckoutHandler({client:{rpc:async(n,a)=>{seen.push(a.p_action);return {data:{ok:true}}}},origins:'https://*.wujacky-preview.pages.dev',turnstileSecret:'s',turnstileHostname:'*.wujacky-preview.pages.dev',
  fetcher:async()=>new Response(JSON.stringify({success:true,hostname:'74a1215a.wujacky-preview.pages.dev',action:'checkout'}))});
 const origin='https://74a1215a.wujacky-preview.pages.dev';
 const pre=await handler(new Request('https://x/functions/v1/self-checkout',{method:'OPTIONS',headers:{origin}}));
 assert.equal(pre.status,200);assert.equal(pre.headers.get('access-control-allow-origin'),origin);
 const r=await handler(new Request('https://x/functions/v1/self-checkout',{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify({action:'create',captcha:'tok',payload:{request_id:'r'}})}));
 assert.equal(r.status,200);assert.ok(seen.includes('create'));
 const bad=await handler(new Request('https://x/functions/v1/self-checkout',{method:'OPTIONS',headers:{origin:'https://evil.pages.dev'}}));assert.equal(bad.status,403);
});
test('allowed origins survive invisible characters, quotes and full-width commas pasted from a phone',()=>{
 const ok=originMatcher('https://wujackypokemongo.github.io,https://wujacky.com\u200b,\u00a0https://www.wujacky.com\ufeff');
 for(const o of ['https://wujacky.com','https://www.wujacky.com','https://wujackypokemongo.github.io'])assert.equal(ok(o),true,o);
 const ok2=originMatcher('`https://wujackypokemongo.github.io\uff0chttps://wujacky.com\u3001\u201chttps://www.wujacky.com\u201d`');
 for(const o of ['https://wujacky.com','https://www.wujacky.com','https://wujackypokemongo.github.io'])assert.equal(ok2(o),true,o);
 assert.equal(ok('https://wujacky.com\u200b.evil.com'),false);assert.equal(ok('http://wujacky.com'),false);assert.equal(ok('https://evil.example'),false);
 assert.equal(hostnameMatcher('wujacky.com\u200b, www.wujacky.com')('wujacky.com'),true);
});
test('an allowed origin missing its colon or one slash is still read as that https address',()=>{
 const ok=originMatcher('https://wujackypokemongo.github.io,https//wujacky.com,https:/www.wujacky.com');
 for(const o of ['https://wujacky.com','https://www.wujacky.com','https://wujackypokemongo.github.io'])assert.equal(ok(o),true,o);
 for(const o of ['http://wujacky.com','https//wujacky.com','https://evil.example','https://wujacky.com.evil.com'])assert.equal(ok(o),false,o);
});
