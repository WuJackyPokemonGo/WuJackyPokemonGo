-- REVIEW, apply only with Jacky's consent. Egress saver (12/2026: storefront_catalog ~900 calls/day is most of
-- the non-cached egress). Returns a content fingerprint of what the public pages read from Supabase:
--   catalog   = md5 over every storefront_catalog row, in order
--   overrides = md5 of background_catalog_overrides
-- scripts/snapshot-catalog.mjs stores it in the published snapshots as source_version; the pages
-- (snapshot-version.mjs) fetch only this ~100-byte answer and use the GitHub copy while it matches.
-- Security invoker: anon already executes both underlying functions; nothing new becomes readable.
create or replace function public.storefront_snapshot_version() returns jsonb
language plpgsql stable set search_path='' as $$
declare h text:='';o int:=0;n int;part text;
begin
 loop
  select string_agg(x::text,E'\n' order by ord),count(*) into part,n
   from private.storefront_catalog(o,100) with ordinality t(x,ord);
  h:=md5(h||coalesce(part,''));
  exit when n<100 or o>=20000;
  o:=o+100;
 end loop;
 return jsonb_build_object('catalog',h,'overrides',md5(coalesce(public.background_catalog_overrides()::text,'')));
end $$;
revoke all on function public.storefront_snapshot_version() from public;
grant execute on function public.storefront_snapshot_version() to anon,authenticated;
