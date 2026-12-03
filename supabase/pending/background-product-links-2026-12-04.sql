-- Pending Jacky's approval. Run the whole file as one transaction.
-- Only the related_product_ids override is changed. If a live link override
-- exists, keep its order and membership. Otherwise start from the repo list
-- on 583f4486b8d41bfe3e464111dbeeb24fc41d3c59 (including the ESA bundle and Dark Skies products).
-- Refresh the public overrides snapshot after approval and application.
begin;

create temporary table requested_background_links (
  background_id text not null,
  sku text not null,
  product_id uuid not null,
  primary key (background_id, product_id)
) on commit drop;

insert into requested_background_links values
  ('BG-0274', 'WJ-0270', '7ea40ce0-6ccc-4253-8247-0d2117c11e58'),
  ('BG-0274', 'WJ-0276', 'a5104381-a874-4213-97a7-9fddef72a896'),
  ('BG-0273', 'WJ-0271', 'de331b58-2ece-44af-86e8-b800337c68a3'),
  ('BG-0273', 'WJ-0276', 'a5104381-a874-4213-97a7-9fddef72a896'),
  ('BG-0271', 'WJ-0272', 'a9e27c04-ae00-4ebc-8e41-1eb15a9423cf'),
  ('BG-0271', 'WJ-0276', 'a5104381-a874-4213-97a7-9fddef72a896'),
  ('BG-0272', 'WJ-0273', '61374bb7-ba82-4e53-b8b9-55c05db1babe'),
  ('BG-0272', 'WJ-0276', 'a5104381-a874-4213-97a7-9fddef72a896'),
  ('BG-0265', 'WJ-0274', '8e16f88f-dac2-4827-837d-650941537915'),
  ('BG-0265', 'WJ-0276', 'a5104381-a874-4213-97a7-9fddef72a896'),
  ('BG-0275', 'WJ-0275', 'f15e7b0e-f7d3-4e0c-8afb-71a1428d42df'),
  ('BG-0275', 'WJ-0276', 'a5104381-a874-4213-97a7-9fddef72a896'),
  ('BG-0202', 'WJ-0257', '42e78276-98a9-4c9f-a44d-281f732e8002'),
  ('BG-0206', 'WJ-0258', 'ab4dd213-d21f-4cf4-95ce-54afa6a3e9b2'),
  ('BG-0203', 'WJ-0259', '344dc32d-4d47-482a-bde9-fd9191289ac1'),
  ('BG-0207', 'WJ-0260', '733014ed-4ee4-49e6-a05a-a84b29945e9c'),
  ('BG-0205', 'WJ-0261', '053cfefd-62f4-4fa6-bd39-45ed5e85029f'),
  ('BG-0204', 'WJ-0262', '848ba67a-7836-45bd-a0c0-e64bd4b4266a'),
  ('BG-0235', 'WJ-0266', 'f9cce251-1825-4ed7-aa31-55063752af19'),
  ('BG-0235', 'WJ-0267', '4387a005-255f-471c-a329-662270525831');

create temporary table repo_link_defaults (
  background_id text primary key,
  ids jsonb not null
) on commit drop;

insert into repo_link_defaults values
  ('BG-0202', '[
    "4bc4658d-3532-482a-a11b-20eebe4c2e55"
  ]'::jsonb),
  ('BG-0206', '[
    "4bc4658d-3532-482a-a11b-20eebe4c2e55"
  ]'::jsonb),
  ('BG-0203', '[
    "4bc4658d-3532-482a-a11b-20eebe4c2e55"
  ]'::jsonb),
  ('BG-0207', '[
    "4bc4658d-3532-482a-a11b-20eebe4c2e55"
  ]'::jsonb),
  ('BG-0205', '[
    "4bc4658d-3532-482a-a11b-20eebe4c2e55"
  ]'::jsonb),
  ('BG-0204', '[
    "4bc4658d-3532-482a-a11b-20eebe4c2e55"
  ]'::jsonb),
  ('BG-0235', '[
    "72d40e23-fa06-44c7-8d6a-caa662364e1a",
    "20df8d2e-5ca5-44c1-a476-c120e1d72c46",
    "d82ed455-f06a-40bc-98b2-a220c54004fa",
    "0a4245dc-df1a-4225-a416-2156ffe2e3b0",
    "657b5d37-5012-4e37-a7d4-4bae59e3fc74",
    "653d4945-66d0-4be8-a645-baacf1032366",
    "ed6dcd5b-f3db-46df-bb82-1f1b5a4e6acd",
    "3d44fa8f-5de2-4728-a0af-cd04431ff8d4",
    "1dab4142-b83b-4c9c-8ffa-76b891e6fd42",
    "f7d872b4-177c-48f8-9703-4c0c0b520dae",
    "c096821f-2b23-4d4c-a456-d1fbf51d6721",
    "b7a46db8-da85-4b1b-8b40-94e36a0f7707",
    "67cd825f-cec7-4763-910b-1c9e682a14ef",
    "7403eb97-0650-4e92-a7e3-d5ecd663783d",
    "64dee5b5-7609-489d-a9bf-71c7aa6c4fb6",
    "e0c5463a-9bc3-4573-9af2-3a5e2e29c675",
    "d061fdfa-61c6-46fa-be7c-2df46d6eda03",
    "16400d8f-bc1a-4783-97d0-77db224c8b28",
    "7ded568d-2ee5-4168-96da-f273c8e7f0c5",
    "58ecb86e-9fc8-4f1a-a484-3135aa2bd810",
    "5b7f2c23-c860-48fe-8962-6bb044fbf634",
    "d747c2f1-1cc4-4663-b068-2fe00f35bf3c",
    "9b1b13ca-e518-44d0-aeb0-32d6bc157648",
    "52da3dd6-ceba-4850-ab16-73a86a1db690",
    "c4a4ff38-5ced-4aea-aee4-a12193ca1b89",
    "f185c6ae-34a2-48cd-b45b-74dc66954e34",
    "941e95f0-ee0a-4b2a-b41a-6895c0faaa74",
    "5ef6cef3-831b-4d39-858a-e4fd40493599",
    "2e1605b9-5a53-49ae-bb41-49188ddb33c5",
    "3db0ef94-c088-4a2c-b2ff-80c1f0d81390",
    "18d94cb8-8583-4d17-a74a-4ceab7613522",
    "e32c0bcf-c308-4173-ab96-3b9f57fbad43",
    "b1361e07-528d-4f5e-b302-d0e63190c7cc",
    "004692c5-deea-4371-854f-f6dba6f66ad8",
    "06de1c1b-e248-4daa-98e6-d09b193a49d2",
    "cbe5e7d7-98b8-4ba9-aa47-814ef548f538",
    "9cc0cb4b-7fb3-44b8-9f6f-9550d700d95e",
    "00afe0fb-7a38-4bb1-aa24-994245a1571a",
    "3d720cf9-f2a5-47e3-85f4-a233d528d572",
    "ce9a53e7-c740-44ce-aeb2-9c4ef93ac224",
    "55c7569a-5551-491e-bdf2-08ee5fd07a0f",
    "371df289-9bc3-4b5d-8855-6308b60e3c6a",
    "42e5428a-2743-439a-922f-9c743a2b2ae5",
    "0f115387-5f73-4e7b-8667-1d9b8a2114d5",
    "4ff19150-96f5-4bcd-8c25-de832195ae1d",
    "b01649e6-16e7-488a-bc7e-631f048a40c7",
    "af5700dc-457c-4aeb-bf1c-7f9a26448b9a",
    "a958e216-79f9-4eb4-a4e8-1f0e24e3f24b",
    "4cf4ced1-adc5-43f4-882f-535aa83c8835",
    "178bb660-32d7-4703-8bde-4bd588b773d2",
    "587a97aa-b0f7-44fa-9b5a-1f138bd2b36a",
    "3142e815-3aa3-4315-96c0-373b3393631a",
    "a40115ad-1426-4982-835a-f22289f8030a",
    "e1d1248a-ffa7-4ef4-aa99-e517eb5ffb2d",
    "5f172209-0b6f-4f66-ad9a-2dece76d2d59",
    "821a1e15-8b04-4cc0-abb1-4c7115155e78",
    "e90cb64b-ddee-4ace-8870-5767ad5901b2",
    "246f271c-78cf-4e67-90f7-df721e836bd9",
    "792f0696-ab02-40fb-8e00-9856dc3d1ebc",
    "67a71ebf-98fc-47ef-9d29-7137fb0ff495",
    "f852fdcb-250c-40bc-957a-d8a9f66e9839",
    "ebf1276e-54d1-4af2-90a9-96189b683a86",
    "f848e5b8-15fc-486d-8da0-a44855517291",
    "d55db673-0abb-4833-ab0c-7468729d73bc",
    "df4d41b2-07e9-4584-ad91-e21be8617df6",
    "86e12fff-9345-4095-8ef9-f711ccc013b5",
    "ee5daa03-1811-43ec-b255-76ee96464e4a",
    "3e5b5bb9-a68a-457c-a8e6-ae030a59193b",
    "2a3b4823-8d9c-47e0-a36a-dc273534375d",
    "9a560e45-70ea-4cf5-ad43-8b4ce35d3e64",
    "7e2b426d-c468-4ec4-b233-d558cfdaca9d",
    "309ca554-e71c-4310-afbb-6a617d02041d",
    "b8af5356-fe1b-46d5-958f-b211f86f51f2",
    "6af1a76b-251e-4749-8023-1eb30cb57b55",
    "90d68c23-ead1-4708-a43e-96b504e2cfa5"
  ]'::jsonb);

do $links$
declare
  doc jsonb;
  original jsonb;
  target record;
  entry jsonb;
  ids jsonb;
  missing jsonb;
begin
  if exists (
    select 1 from requested_background_links r
    left join public.products p on p.id = r.product_id and p.sku = r.sku
    where p.id is null
  ) then
    raise exception 'A requested product UUID/SKU does not match the catalog';
  end if;

  select value into strict doc from public.app_settings
    where key = 'background_catalog_overrides' for update;
  original := doc;
  if jsonb_typeof(doc->'entries') is distinct from 'object' then
    raise exception 'Invalid background override document';
  end if;

  for target in
    select background_id, jsonb_agg(product_id order by sku) as additions
    from requested_background_links group by background_id
  loop
    entry := doc->'entries'->target.background_id;
    if entry is null then
      entry := jsonb_build_object('background_id', target.background_id,
        'record', '{}'::jsonb, 'fields', '[]'::jsonb, 'is_visible', true, 'version', 0);
    end if;
    if jsonb_typeof(entry->'record') is distinct from 'object'
       or (entry ? 'fields' and jsonb_typeof(entry->'fields') is distinct from 'array') then
      raise exception 'Malformed override for %', target.background_id;
    end if;

    -- Older entries without a fields array override the entire record.
    if not (entry ? 'fields') or (entry->'fields') ? 'related_product_ids' then
      ids := entry #> '{record,related_product_ids}';
    else
      select coalesce((select d.ids from repo_link_defaults d
        where d.background_id = target.background_id), '[]'::jsonb) into ids;
    end if;
    if jsonb_typeof(ids) is distinct from 'array' then
      raise exception 'Invalid product list for %', target.background_id;
    end if;
    select jsonb_agg(value order by ord) into missing
      from jsonb_array_elements_text(target.additions) with ordinality as a(value, ord)
      where not (ids ? value);
    if missing is null then continue; end if;

    entry := jsonb_set(entry, '{record,related_product_ids}', ids || missing);
    if entry ? 'fields' and not ((entry->'fields') ? 'related_product_ids') then
      entry := jsonb_set(entry, '{fields}', entry->'fields' || '["related_product_ids"]'::jsonb);
    end if;
    entry := entry || jsonb_build_object('version', (entry->>'version')::bigint + 1,
                                         'updated_at', clock_timestamp());
    doc := jsonb_set(doc, array['entries', target.background_id], entry);
  end loop;
  if doc is distinct from original then
    update public.app_settings set value = doc, updated_at = clock_timestamp()
      where key = 'background_catalog_overrides';
  end if;
end
$links$;

commit;
