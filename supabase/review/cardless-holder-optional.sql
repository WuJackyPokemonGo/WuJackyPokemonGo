-- Production patch (2026-12-08, Jacky): cardless deposit no longer requires the account holder name (戶名),
-- same as bank transfer. Bank name, 3-digit code and 5-20 digit account are still required; a holder name, if given,
-- is capped at 100 chars. Only the two cardless lines of private.checkout_methods change. Safe to re-run.
do $patch$
declare src text;m text;old text;
begin
 src:=pg_get_functiondef('private.checkout_methods(jsonb)'::regprocedure);
 foreach m in array array['cardless','cardless2'] loop
  old:=format('length(btrim(coalesce(p_cfg#>>''{payment_methods,%s,account_name}'',''''))) between 1 and 100 then ''%s'' end',m,m);
  if strpos(src,old)>0 then
   src:=replace(src,old,format('length(btrim(coalesce(p_cfg#>>''{payment_methods,%s,account_name}'','''')))<=100 then ''%s'' end',m,m));
  elsif strpos(src,format('length(btrim(coalesce(p_cfg#>>''{payment_methods,%s,account_name}'','''')))<=100 then ''%s'' end',m,m))=0 then
   raise exception 'cardless holder anchor not found for %',m;
  end if;
 end loop;
 execute src;
end $patch$;
