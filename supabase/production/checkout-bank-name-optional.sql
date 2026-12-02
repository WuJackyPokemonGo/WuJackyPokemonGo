-- 2026-12-03: bank transfer no longer requires the account holder name (戶名).
-- Bank name, 3-digit code and 5-20 digit account are still required; a holder name, if given, is capped at 100 chars.
-- Only the bank line changes; cardless, 8591 and LINE Pay are byte-for-byte the previous production definition.
create or replace function private.checkout_methods(p_cfg jsonb) returns text[] language sql immutable set search_path='' as $$
 select array_remove(array[
  case when length(btrim(coalesce(p_cfg#>>'{payment_methods,bank,bank_name}',''))) between 1 and 100 and coalesce(p_cfg#>>'{payment_methods,bank,bank_code}','')~'^[0-9]{3}$' and coalesce(p_cfg#>>'{payment_methods,bank,bank_account}','')~'^[0-9]{5,20}$' and length(btrim(coalesce(p_cfg#>>'{payment_methods,bank,account_name}','')))<=100 then 'bank' end,
  case when length(btrim(coalesce(p_cfg#>>'{payment_methods,cardless,bank_name}',''))) between 1 and 100 and coalesce(p_cfg#>>'{payment_methods,cardless,bank_code}','')~'^[0-9]{3}$' and coalesce(p_cfg#>>'{payment_methods,cardless,bank_account}','')~'^[0-9]{5,20}$' and length(btrim(coalesce(p_cfg#>>'{payment_methods,cardless,account_name}',''))) between 1 and 100 then 'cardless' end,
  case when coalesce(p_cfg#>>'{payment_methods,p8591,enabled}','')='true' then 'p8591' end,
  case when coalesce(p_cfg#>>'{payment_methods,linepay,linepay_id}','')~'^[A-Za-z0-9._-]{1,50}$' and length(btrim(coalesce(p_cfg#>>'{payment_methods,linepay,linepay_name}',''))) between 1 and 50 then 'linepay' end
 ],null);
$$;
revoke all on function private.checkout_methods(jsonb) from public,anon,authenticated;
