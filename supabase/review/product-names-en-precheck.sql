-- 商品英文名修正 4 件：WJ-0047、0079、0112、0115（2026-12-31 草稿，尚未在任何資料庫執行；需 Jacky 同意）。
-- 套用前的唯讀檢查：每一列 ok 都要是 true；兩列指紋記下來，套用後要一樣。
with plan as (select * from jsonb_to_recordset($j$[
{"sku": "WJ-0047", "id": "aa9b4b17-51c6-42f4-b1c3-4bd1098f88b9", "en0": "Eevee - Delightful Days (8 Evolutions)", "en1": "Eevee - Delightful Days (8 Evolutions) (July 2025)"},
{"sku": "WJ-0079", "id": "af6b226d-a462-4ddb-ab66-0b46f0d72a24", "en0": "Sobble - Dynamax Community Special Background", "en1": "Sobble - Dynamax Community Day Special Background"},
{"sku": "WJ-0112", "id": "aec9139e-7d87-4fe3-97e4-2c4ddcc5490f", "en0": "Pikachu (Saree) - India Festival of Lights 2026", "en1": "Pikachu (Saree) - India Festival of Lights 2026 (Animated Fireworks)"},
{"sku": "WJ-0115", "id": "c51e266d-4f9a-4930-b8a1-d7cd76e0ba84", "en0": "Pikachu (Kurta) - India Festival of Lights 2026", "en1": "Pikachu (Kurta) - India Festival of Lights 2026 (Animated Fireworks)"}
]$j$::jsonb) as x(sku text,id uuid,en0 text,en1 text))
select '4 件的英文名都是改前內容' as item,(select count(*)=4 from plan t join public.products p on p.id=t.id and p.sku=t.sku and p.name_en=t.en0) as ok,
 coalesce((select '不同：'||string_agg(t.sku,'、' order by t.sku) from plan t left join public.products p on p.id=t.id and p.sku=t.sku where p.name_en is distinct from t.en0),'') as detail
union all select '指紋：英文名以外的商品資料',true,(select count(*)||' 件 '||md5(string_agg((to_jsonb(p)-'name_en'-'updated_at')::text,',' order by p.id)) from public.products p)
union all select '指紋：其他商品的英文名',true,(select md5(string_agg(p.id::text||p.name_en,',' order by p.id)) from public.products p where not exists(select 1 from plan t where t.id=p.id))
order by 1;
