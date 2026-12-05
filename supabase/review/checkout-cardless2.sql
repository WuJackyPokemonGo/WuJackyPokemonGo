-- Production patch (2026-12-05): a second cardless-deposit bank ('cardless2'), shown to buyers as its own button.
-- 1) private.checkout_methods also accepts payment_methods.cardless2 with the same rules as cardless
--    (body identical to supabase/review/self-checkout.sql; tests/cardless-second-bank.test.mjs checks this).
-- 2) private.self_checkout('config') adds cardless_banks: the bank NAME of each open cardless method (no account numbers).
-- The account details are filled in the admin settings; until then the second button stays hidden.
begin;
create or replace function private.checkout_methods(p_cfg jsonb) returns text[] language sql immutable set search_path='' as $$
 select array_remove(array[
  case when length(btrim(coalesce(p_cfg#>>'{payment_methods,bank,bank_name}',''))) between 1 and 100 and coalesce(p_cfg#>>'{payment_methods,bank,bank_code}','')~'^[0-9]{3}$' and coalesce(p_cfg#>>'{payment_methods,bank,bank_account}','')~'^[0-9]{5,20}$' and length(btrim(coalesce(p_cfg#>>'{payment_methods,bank,account_name}','')))<=100 then 'bank' end,
  case when length(btrim(coalesce(p_cfg#>>'{payment_methods,cardless,bank_name}',''))) between 1 and 100 and coalesce(p_cfg#>>'{payment_methods,cardless,bank_code}','')~'^[0-9]{3}$' and coalesce(p_cfg#>>'{payment_methods,cardless,bank_account}','')~'^[0-9]{5,20}$' and length(btrim(coalesce(p_cfg#>>'{payment_methods,cardless,account_name}',''))) between 1 and 100 then 'cardless' end,
  case when length(btrim(coalesce(p_cfg#>>'{payment_methods,cardless2,bank_name}',''))) between 1 and 100 and coalesce(p_cfg#>>'{payment_methods,cardless2,bank_code}','')~'^[0-9]{3}$' and coalesce(p_cfg#>>'{payment_methods,cardless2,bank_account}','')~'^[0-9]{5,20}$' and length(btrim(coalesce(p_cfg#>>'{payment_methods,cardless2,account_name}',''))) between 1 and 100 then 'cardless2' end,
  case when coalesce(p_cfg#>>'{payment_methods,p8591,enabled}','')='true' then 'p8591' end,
  case when coalesce(p_cfg#>>'{payment_methods,linepay,linepay_id}','')~'^[A-Za-z0-9._-]{1,50}$' and length(btrim(coalesce(p_cfg#>>'{payment_methods,linepay,linepay_name}',''))) between 1 and 50 then 'linepay' end
 ],null);
$$;
revoke all on function private.checkout_methods(jsonb) from public,anon,authenticated;
do $patch$
declare def text;fixed text;
begin
 select pg_get_functiondef('private.self_checkout(text,jsonb,text)'::regprocedure) into def;
 fixed:=replace(def,$o$'payment_methods',to_jsonb(private.checkout_methods(cfg)),$o$,
  $n$'payment_methods',to_jsonb(private.checkout_methods(cfg)),
   'cardless_banks',(select jsonb_object_agg(m,btrim(cfg#>>array['payment_methods',m,'bank_name'])) from unnest(private.checkout_methods(cfg)) m where m in('cardless','cardless2')),$n$);
 if fixed=def then raise exception 'self_checkout config line not found; patch not applied';end if;
 execute fixed;
end $patch$;
commit;
