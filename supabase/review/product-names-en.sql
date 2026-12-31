-- 商品英文名修正 4 件：WJ-0047、0079、0112、0115（2026-12-31 草稿，尚未在任何資料庫執行；需 Jacky 同意）。
-- 只改英文名；中文名、價格、庫存、SKU、排序不動。可以重跑。和 product-official-names.sql 互不重疊，先後都可以。前 -precheck、後 -verify、退回 -rollback。
begin;
set local lock_timeout='5s';
create temp table plan on commit drop as select * from jsonb_to_recordset($j$[
{"sku": "WJ-0047", "id": "aa9b4b17-51c6-42f4-b1c3-4bd1098f88b9", "en0": "Eevee - Delightful Days (8 Evolutions)", "en1": "Eevee - Delightful Days (8 Evolutions) (July 2025)"},
{"sku": "WJ-0079", "id": "af6b226d-a462-4ddb-ab66-0b46f0d72a24", "en0": "Sobble - Dynamax Community Special Background", "en1": "Sobble - Dynamax Community Day Special Background"},
{"sku": "WJ-0112", "id": "aec9139e-7d87-4fe3-97e4-2c4ddcc5490f", "en0": "Pikachu (Saree) - India Festival of Lights 2026", "en1": "Pikachu (Saree) - India Festival of Lights 2026 (Animated Fireworks)"},
{"sku": "WJ-0115", "id": "c51e266d-4f9a-4930-b8a1-d7cd76e0ba84", "en0": "Pikachu (Kurta) - India Festival of Lights 2026", "en1": "Pikachu (Kurta) - India Festival of Lights 2026 (Animated Fireworks)"}
]$j$::jsonb) as x(sku text,id uuid,en0 text,en1 text);
do $$ declare bad text;n integer;begin
 perform 1 from public.products p join plan t on t.id=p.id order by p.id for update of p;
 select count(*) into n from plan t join public.products p on p.id=t.id and p.sku=t.sku and p.name_en=t.en1;
 if n=4 then raise notice 'names-en：已經套用過，沒有要改的';return;end if;
 -- 任何一件的現況和預期不同，整批不改。
 select string_agg(t.sku,'、' order by t.sku) into bad from plan t left join public.products p on p.id=t.id and p.sku=t.sku where p.name_en is distinct from t.en0;
 if bad is not null then raise exception 'names-en：現況和預期不同，整批不改：%',bad;end if;
 insert into public.audit_logs(entity_type,entity_id,action,reason,before_data,after_data)
  select 'product',t.id::text,'names_en','product-names-en',jsonb_build_object('name_en',t.en0),jsonb_build_object('name_en',t.en1) from plan t;
 update public.products p set name_en=t.en1 from plan t where t.id=p.id;
 get diagnostics n=row_count;if n<>4 then raise exception 'names-en：應改 4 件，實際 % 件',n;end if;
end $$;
commit;
