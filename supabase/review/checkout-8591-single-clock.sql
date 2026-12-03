-- Production patch for private.admin_checkout('open_store'): read the clock once so
-- p8591.store_until and hold_until are identical. Previously three clock_timestamp()
-- calls could differ by a few microseconds, which made a CI assertion fail at random
-- and blocked the image/share sync. Only the expression changes; ACLs are kept.
do $$
declare def text; fixed text;
begin
 select pg_get_functiondef('private.admin_checkout(text,jsonb)'::regprocedure) into def;
 fixed:=replace(def,
  $o$jsonb_build_object('opened_at',clock_timestamp(),'store_until',clock_timestamp()+interval '24 hours'))
   ||jsonb_build_object('hold_until',clock_timestamp()+interval '24 hours'),updated_at=now() where key=s.key;$o$,
  $n$jsonb_build_object('opened_at',c.t,'store_until',c.t+interval '24 hours'))
   ||jsonb_build_object('hold_until',c.t+interval '24 hours'),updated_at=now() from (select clock_timestamp() t) c where key=s.key;$n$);
 if fixed=def then raise exception 'admin_checkout open_store expression not found; patch not applied';end if;
 execute fixed;
end $$;
