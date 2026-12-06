-- 8591 分台灣區／香港區（Jacky 12/06）。正式套用：migration p8591_region_20261206。canonical 在 supabase/review/self-checkout.sql。
-- 兩區會員編號可能同號，訂單要記區別才不會開錯區。付款方式仍是 'p8591'，另存 p8591.region（'tw'／'hk'）；沒送或舊訂單＝台灣區。
-- self_checkout：下單時檢查區別並存進訂單；checkout_notify：通知帶 p8591_region。可重跑。
do $patch$
declare src text;
 g1 text:=$g$  if p_payload->>'payment_method'='p8591' and coalesce(p_payload->>'p8591_member','')!~'^[0-9]{1,12}$' then raise sqlstate 'PT423' using message='8591 member number must be digits';end if;$g$;
 g2 text:=$g$jsonb_build_object('member',p_payload->>'p8591_member','opened_at',null$g$;
 g3 text:=$g$'p8591_member',m#>>'{p8591,member}',$g$;
begin
 src:=pg_get_functiondef('private.self_checkout(text,jsonb,text)'::regprocedure);
 if position('p8591_region' in src)=0 then
  if position(g1 in src)=0 or position(g2 in src)=0 then raise exception 'self_checkout anchor not found';end if;
  src:=replace(src,g1,g1||$a$
  if p_payload->>'payment_method'='p8591' and coalesce(nullif(p_payload->>'p8591_region',''),'tw') not in('tw','hk') then raise sqlstate 'PT423' using message='8591 region must be tw or hk';end if;$a$);
  src:=replace(src,g2,$a$jsonb_build_object('member',p_payload->>'p8591_member','region',coalesce(nullif(p_payload->>'p8591_region',''),'tw'),'opened_at',null$a$);
  execute src;
 end if;
 src:=pg_get_functiondef('private.checkout_notify(text,uuid)'::regprocedure);
 if position('p8591_region' in src)=0 then
  if position(g3 in src)=0 then raise exception 'checkout_notify anchor not found';end if;
  src:=replace(src,g3,g3||$a$'p8591_region',coalesce(m#>>'{p8591,region}','tw'),$a$);
  execute src;
 end if;
end $patch$;
