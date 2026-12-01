-- TEST PROJECT ONLY (wujacky-staging, qhebuuydevjgpjhqeoxm). Never run against production.
-- Applied after staging-base.sql and self-checkout.sql. Adds what the preview pages need that the
-- production project already has (catalogue wrapper, admin check), locks every remaining table
-- behind row-level security, and loads fake products and fake checkout settings.

-- Public catalogue, same wrapper and grants as supabase/production/public-storefront.sql.
revoke all on function private.storefront_catalog(integer,integer) from public,anon,authenticated;
grant usage on schema private to anon;
grant execute on function private.storefront_catalog(integer,integer) to anon,authenticated;
create function public.storefront_catalog(p_offset integer default 0,p_limit integer default 100)
returns setof jsonb language sql stable security invoker set search_path='' as $$select * from private.storefront_catalog(p_offset,p_limit);$$;
revoke all on function public.storefront_catalog(integer,integer) from public,anon,authenticated;
grant execute on function public.storefront_catalog(integer,integer) to anon,authenticated;

-- The admin page asks this before showing anything (production has its own version).
create function public.store_admin_status() returns boolean language sql stable security invoker set search_path='' as $$select private.is_store_admin()$$;
revoke all on function public.store_admin_status() from public,anon;
grant execute on function public.store_admin_status() to authenticated;

-- Every table in public is behind row-level security; admins may read the catalogue tables.
alter table public.admin_profiles enable row level security;
alter table public.products enable row level security;
alter table public.inventory_balances enable row level security;
alter table public.inventory_valuations enable row level security;
alter table public.audit_logs enable row level security;
alter table public.inventory_movements enable row level security;
alter table public.product_categories enable row level security;
alter table public.category_assignments enable row level security;
alter table public.product_images enable row level security;
create policy products_admin_read on public.products for select to authenticated using (private.is_store_admin());
create policy balances_admin_read on public.inventory_balances for select to authenticated using (private.is_store_admin());

-- The fixture's fake admin id is not a real account here; Jacky adds his test admin's id instead.
delete from public.admin_profiles where user_id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

-- Fake products (clearly marked) for the preview.
insert into public.products(id,sku,name_zh,name_en,public_price_twd,is_live,publication_status,supply_status,manual_sort_order) values
 ('50000000-0000-4000-8000-000000000001','TEST-80','測試商品 NT$80（假資料）','Test item NT$80 (fake)',80,true,'published','available',1),
 ('50000000-0000-4000-8000-000000000002','TEST-120','測試商品 NT$120（假資料）','Test item NT$120 (fake)',120,true,'published','available',2),
 ('50000000-0000-4000-8000-000000000003','TEST-350','測試商品 NT$350（假資料）','Test item NT$350 (fake)',350,true,'published','available',3);
insert into public.inventory_balances(product_id,quantity_on_hand) select id,50 from public.products where sku like 'TEST-%';
insert into public.inventory_valuations(product_id,unit_cost_twd) select id,10 from public.products where sku like 'TEST-%';

-- Fake checkout settings. Turnstile site key stays empty until Jacky enters his own in the admin.
update public.app_settings set value=value||jsonb_build_object('enabled',true,
 'payment_methods',(value->'payment_methods')||jsonb_build_object(
  'bank',jsonb_build_object('bank_name','測試銀行（假資料）','bank_code','000','bank_account','0000012345','account_name','測試戶名（假資料）'),
  'p8591',jsonb_build_object('enabled',true,'fee_percent',6,'min_fee',6))),updated_at=now()
 where key='self_checkout';
