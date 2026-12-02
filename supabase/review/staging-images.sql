-- TEST PROJECT ONLY (wujacky-staging, qhebuuydevjgpjhqeoxm). Never run against production.
-- Product image buckets and policies copied from production (read 2026-12-01), so the image
-- slimming script (scripts/image-slim.py) can be tried on the test project first.
-- Extra on the test project only: admins may delete product media and storefront thumbnails, so the
-- script's "delete the replaced files" step can be tried. Production has no such policy; deleting
-- there needs Jacky's consent (dashboard, or a policy added for that run).
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values
 ('product-images','product-images',false,10485760,array['image/jpeg','image/png','image/webp']),
 ('storefront-thumbnails','storefront-thumbnails',true,2097152,array['image/webp','image/png'])
on conflict(id) do nothing;

create policy "store admins read product media" on storage.objects for select to authenticated
 using (bucket_id='product-images' and (select private.is_store_admin()));
create policy "store admins upload product media" on storage.objects for insert to authenticated
 with check (bucket_id='product-images' and (select private.is_store_admin())
  and exists(select 1 from public.products p where p.id::text=(storage.foldername(objects.name))[1]));
create policy "admins inspect storefront thumbnails" on storage.objects for select to authenticated
 using (bucket_id='storefront-thumbnails' and (select private.is_store_admin()));
create policy "admins publish storefront thumbnails" on storage.objects for insert to authenticated
 with check (bucket_id='storefront-thumbnails' and (select private.is_store_admin())
  and name ~* '^[0-9a-f-]{36}/[0-9a-f-]{36}-thumb\.(webp|png)$'
  and exists(select 1 from public.products p where p.id::text=(storage.foldername(objects.name))[1]));

-- Test project only.
create policy "staging admins delete product media" on storage.objects for delete to authenticated
 using (bucket_id in ('product-images','storefront-thumbnails') and (select private.is_store_admin()));
