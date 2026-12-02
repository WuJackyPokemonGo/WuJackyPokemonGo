-- 尚未套用。不要在這份草稿合併前對正式 Supabase 執行。
-- 商品↔背景的正式資料在 public.app_settings，鍵 background_catalog_overrides。
-- data/background-overrides-snapshot.json 是 scripts/snapshot-catalog.mjs 從正式 RPC 抄下的備援。
-- 網站先讀 Supabase；只有讀不到時才用快照。手改快照不算寫入，下次成功的快照也會蓋掉，所以本檔不改快照。
-- 對照名單：supabase/pending/background-product-links-2026-12-02.json
--
-- 怎麼套用：在正式專案用單一交易執行本檔。可以重跑。
-- 同一組商品 id 已經是生效名單時，不會再把 version 加 1。
--
-- 套用前先確認：
-- 1. 這 34 件仍在、仍有「背景」標籤。WJ-0244、WJ-0245、WJ-0246 不要連。
-- 2. 下面 12 個 BG 的雲端 related_product_ids。本檔把 keep（repo 與 2026-11-26 快照裡已有的 id）、
--    add（這次要加的 id）和套用當下已經生效的 id 取聯集，不刪既有連結。
--    若管理員在快照之後刻意拿掉 keep 裡的某件，重跑會把它加回來。
-- 3. 套用後用 background_catalog_overrides 看這 12 個 BG：新 id 都在、舊的還在。
--    確認後再跑 snapshot 腳本，備援才會跟上。在那之前不要手改快照。

begin;

do $wj$
declare
  doc jsonb;
  entries jsonb;
  spec jsonb := $spec${"BG-0284":{"keep":["09e5c935-0652-4b33-9f85-74a5913b406e","15eddfcb-c04a-43c3-b911-8114e80fbd46","249eb03e-0340-4797-99c3-5d2b6139472a","3e8b8855-536c-44d1-b105-af0ec83b7cfb","4d0420a5-3f10-49df-ab65-efc61b1a46a3","5940fdac-ac9c-4eb5-bdef-15652fc86e5d","59b97884-6ce4-4af0-a020-21901acaecc8","629cb69f-8558-49d6-8fe2-2cc7a84eb088","63c004b2-337c-4c64-b975-d5384cfd3ce2","7ff020b2-3d11-4f3f-bb76-d5311fe13495","acde8a79-ba7e-471c-a66b-515450152fb4","bd0137df-5398-4465-96dc-b50704ba6a19","d8490bed-ac47-4180-9e44-4771e4548697","dfd84f94-d272-4b1e-a545-cc0592fff8de","ea8a37e5-ec7a-4e5a-a9de-757571e0fb87","ec9f5e8c-7494-42dc-ae22-2097ba00c223"],"add":["0a019a81-2e9a-452a-8adf-e56c66da704c","0d97e986-7dc8-416f-9137-27d0a16615f0","1f481f64-ce58-409b-bbeb-6b8779df96fb","274f38b5-68ac-4a84-90c2-c4769375215f","2cfa33fe-1644-4b64-a653-5c0c240c6316","5d8fe434-34de-4c2b-b459-1a8fd0c8cc1c","602b45a7-97ed-4214-9109-c5c5f0595464","6151e136-9d7d-4fd5-ac17-0526d635a2a1","651a5056-6f60-40c4-8296-5c6e21ce8d05","6875f7e0-c43f-4fbd-8040-1d5438146624","6dcddb12-292c-4bbc-a471-c19c1b698d6c","86cafd21-4a99-495e-9658-03c7619ebe20","963bcd58-ea19-45b7-88b1-aff6e065174c","a2604731-da49-43df-899c-c98bc1795c7e","bea70071-bd24-453a-bb5d-7eb464ef96b4","c0f2ee45-7303-4dd5-95c0-6979b5d9700f","c4b9a43a-0515-4373-ab4a-e2c612e996b1","cc479ca2-19e3-4e2d-8cbb-8050b16c2c3f","d7ad769f-939a-429f-92b3-7eb19b5e8a42","fbe0e896-ec22-43ee-a58c-23d5aa64f90b"]},"BG-0042":{"keep":[],"add":["5aff3ff7-62d9-4cd2-b813-b03348d79fef","967ba0dd-1dbc-495f-ab89-1fd71857ae93"]},"BG-0045":{"keep":[],"add":["5aff3ff7-62d9-4cd2-b813-b03348d79fef","f94f7b8e-f9d5-4266-ba41-e54807787d8c"]},"BG-0055":{"keep":[],"add":["4b928ea2-3d91-40ae-9f39-e85833da82ca","5aff3ff7-62d9-4cd2-b813-b03348d79fef"]},"BG-0049":{"keep":[],"add":["5aff3ff7-62d9-4cd2-b813-b03348d79fef","a66f6d3f-6703-4797-9992-5804bfd3070a"]},"BG-0047":{"keep":[],"add":["096e3806-06fa-466e-b502-676cc5eadab7","5aff3ff7-62d9-4cd2-b813-b03348d79fef"]},"BG-0040":{"keep":[],"add":["19035295-8757-481d-ad7f-4ca9f75a516c","5aff3ff7-62d9-4cd2-b813-b03348d79fef"]},"BG-0056":{"keep":[],"add":["5aff3ff7-62d9-4cd2-b813-b03348d79fef","efff248f-5e4b-49f3-bab1-0b205a60a67f"]},"BG-0280":{"keep":["2a8a262f-c19d-4631-ba21-e6a5b5ecafde","7a2408b1-90c3-49d2-8187-8639cc6ff10e"],"add":["4a1e0064-53f5-4dbe-a632-39d7eb245afa","61592b60-61c4-4634-929d-23228e8dcdb9"]},"BG-0250":{"keep":["363df33c-f836-4bf9-8cfe-f7ddb527ad31"],"add":["dd338b3f-540d-4943-ab64-5761186fb333"]},"BG-0262":{"keep":["00287ad9-85f5-4647-832b-2ddaecfff3c5","30582688-475e-4ae4-baec-d2e3a34475c7","63217c3b-7430-4101-85d1-d9a7aebbac9b","7ab1f0f5-2518-48c9-b397-f1445f0b2de8","a1923add-16a3-4eae-850e-2aa84bd943e2","e30da33e-cae3-4dfc-ae60-d460d370aad0"],"add":["2d515785-961a-45cb-b5d6-d939e938920f"]},"BG-0190":{"keep":[],"add":["500e3e31-5d82-4a96-8b1b-343729e98661","5fb9c4f8-eec8-416c-ba77-20c425f6849f"]}}$spec$::jsonb;
  bid text;
  item jsonb;
  entry jsonb;
  fields jsonb;
  applied boolean;
  current_ids jsonb;
  current_sorted jsonb;
  desired jsonb;
  combined jsonb;
  record jsonb;
begin
  if exists (
    select 1
    from jsonb_each(spec) s
    cross join lateral jsonb_array_elements_text(coalesce(s.value->'keep','[]'::jsonb) || coalesce(s.value->'add','[]'::jsonb)) u(id)
    where s.key !~ '^BG-[0-9]{4}$'
       or u.id !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  ) then
    raise exception 'invalid background or product id in pending link spec';
  end if;

  insert into public.app_settings(key, value)
  values ('background_catalog_overrides', '{"entries":{},"receipts":{}}'::jsonb)
  on conflict (key) do nothing;

  select value into doc
  from public.app_settings
  where key = 'background_catalog_overrides'
  for update;

  if doc is null or jsonb_typeof(doc) <> 'object' then
    raise exception 'background_catalog_overrides is not an object';
  end if;
  entries := coalesce(doc->'entries', '{}'::jsonb);
  if jsonb_typeof(entries) <> 'object' then
    raise exception 'background_catalog_overrides.entries is not an object';
  end if;

  for bid, item in select key, value from jsonb_each(spec) loop
    entry := entries->bid;
    fields := case when entry is null then null else entry->'fields' end;
    applied := entry is not null
      and (jsonb_typeof(fields) is distinct from 'array' or fields ? 'related_product_ids');
    current_ids := case
      when applied then coalesce(entry #> '{record,related_product_ids}', '[]'::jsonb)
      else '[]'::jsonb
    end;
    if jsonb_typeof(current_ids) is distinct from 'array' then
      raise exception 'related_product_ids is not an array for %', bid;
    end if;

    select coalesce(jsonb_agg(id order by id), '[]'::jsonb) into current_sorted
    from (select distinct value as id from jsonb_array_elements_text(current_ids)) s;

    combined := coalesce(item->'keep', '[]'::jsonb) || coalesce(item->'add', '[]'::jsonb) || current_ids;
    select coalesce(jsonb_agg(id order by id), '[]'::jsonb) into desired
    from (select distinct value as id from jsonb_array_elements_text(combined)) s;

    if applied and current_sorted = desired then
      continue;
    end if;

    if entry is null then
      entry := jsonb_build_object(
        'background_id', bid,
        'is_visible', true,
        'version', 1,
        'updated_at', clock_timestamp(),
        'fields', jsonb_build_array('related_product_ids'),
        'record', jsonb_build_object('related_product_ids', desired)
      );
    else
      record := coalesce(entry->'record', '{}'::jsonb);
      if jsonb_typeof(record) <> 'object' then
        raise exception 'override record is not an object for %', bid;
      end if;
      record := jsonb_set(record, '{related_product_ids}', desired, true);
      entry := jsonb_set(entry, '{record}', record, true);
      if jsonb_typeof(fields) = 'array' then
        if not (fields ? 'related_product_ids') then
          entry := jsonb_set(entry, '{fields}', fields || jsonb_build_array('related_product_ids'), true);
        end if;
      elsif entry ? 'fields' then
        raise exception 'override fields is not an array for %', bid;
      end if;
      entry := jsonb_set(entry, '{version}', to_jsonb(coalesce((entry->>'version')::bigint, 0) + 1), true);
      entry := jsonb_set(entry, '{updated_at}', to_jsonb(clock_timestamp()), true);
      entry := jsonb_set(entry, '{background_id}', to_jsonb(bid), true);
      if not (entry ? 'is_visible') then
        entry := jsonb_set(entry, '{is_visible}', 'true'::jsonb, true);
      end if;
    end if;

    entries := jsonb_set(entries, array[bid], entry, true);
  end loop;

  doc := jsonb_set(doc, '{entries}', entries, true);
  update public.app_settings
  set value = doc, updated_at = clock_timestamp()
  where key = 'background_catalog_overrides';
end
$wj$;

commit;
