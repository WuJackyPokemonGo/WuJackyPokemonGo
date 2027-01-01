-- discount-minimum.sql 套用前檢查。只讀，不改任何東西。每一列的 ok 都要是 true 才能套用。
select '已套用 discounts.sql' item,to_regclass('private.member_discounts') is not null and to_regclass('private.site_discount') is not null ok
union all select f||' 存在',to_regprocedure(f) is not null from unnest(array['private.site_discount_now()','private.checkout_discounts(uuid)','private.checkout_take_discount(uuid,uuid,bigint,jsonb)','private.admin_discounts(text,jsonb)','private.discount_payable(text,integer,bigint)']) f
union all select '還沒套用過本檔',to_regprocedure('private.discount_minimum(text,integer,text)') is null
union all select '沒有超過 1 分鐘還沒結束的交易',count(*)=0 from pg_stat_activity where datname=current_database() and pid<>pg_backend_pid() and state<>'idle' and xact_start<now()-interval '1 minute';
