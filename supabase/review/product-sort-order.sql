-- 後台「商品排序」儲存（2026-12-04，Jacky 要的簡易排序工具）。
-- 只寫 products.manual_sort_order（每件間隔 10），只限商店管理員；一次一筆 audit_logs 記下前後順序。
-- 尚未套用到正式專案：要 Jacky 同意後再套。
create or replace function private.admin_set_product_sort_order(p_ids uuid[])
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); n int; before jsonb;
begin
 if not private.is_store_admin() then raise insufficient_privilege using message='Administrator required'; end if;
 if p_ids is null or cardinality(p_ids)=0 or cardinality(p_ids)>2000 then raise check_violation using message='Invalid sort list'; end if;
 if (select count(distinct x) from unnest(p_ids) x)<>cardinality(p_ids) then raise check_violation using message='Duplicate product in sort list'; end if;
 if (select count(*) from public.products where id=any(p_ids))<>cardinality(p_ids) then raise check_violation using message='Unknown product in sort list'; end if;
 select jsonb_object_agg(coalesce(sku,id::text),manual_sort_order) into before from public.products where id=any(p_ids);
 update public.products p set manual_sort_order=o.i*10 from unnest(p_ids) with ordinality o(id,i)
  where p.id=o.id and p.manual_sort_order is distinct from o.i*10;
 get diagnostics n=row_count;
 insert into public.audit_logs(actor_user_id,entity_type,entity_id,action,reason,before_data,after_data)
  values(actor,'product_sort','all','product_sort_saved','後台商品排序',before,jsonb_build_object('updated',n,'count',cardinality(p_ids)));
 return jsonb_build_object('updated',n,'count',cardinality(p_ids));
end $$;

create or replace function public.admin_set_product_sort_order(p_ids uuid[])
returns jsonb language sql security invoker set search_path='' as $$
 select private.admin_set_product_sort_order(p_ids);
$$;

revoke all on function private.admin_set_product_sort_order(uuid[]),public.admin_set_product_sort_order(uuid[]) from public,anon;
grant execute on function private.admin_set_product_sort_order(uuid[]),public.admin_set_product_sort_order(uuid[]) to authenticated;
comment on function public.admin_set_product_sort_order(uuid[]) is 'Store administrators only: writes manual_sort_order (step 10) in the given order, one audit log row.';
