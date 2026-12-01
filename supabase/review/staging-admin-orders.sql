-- TEST PROJECT ONLY (wujacky-staging, qhebuuydevjgpjhqeoxm). Never run against production.
-- Lets the admin page open an order's detail on the test project. Production has the full order
-- system (created in the Supabase dashboard, not in this repo); this is a stand-in written from how
-- the admin page uses it (operations-service.mjs, operations-ui.mjs, finance-ui.mjs,
-- catalog-service.mjs), with only what self-checkout orders need:
--   * the reads behind "open order": product list, purchase list, order list, payments, history;
--   * admin_store_operation actions: transition_order (to awaiting_payment, paid_awaiting_purchase
--     or cancelled), record_payment (receipts only) and complete_order.
-- Screenshot links (admin_checkout + storage) and "opened the 8591 listing" (admin_checkout
-- open_store) already work through self-checkout.sql. Everything here is admin-only.
-- Applied after staging-base.sql, self-checkout.sql and staging-extra.sql.

-- ---------- columns and links the admin page reads ----------
alter table public.products add column if not exists created_at timestamptz not null default now(),
 add column if not exists updated_at timestamptz not null default now();
alter table public.inventory_valuations add column if not exists updated_at timestamptz not null default now();
alter table public.inventory_valuations add constraint inventory_valuations_product_fk foreign key(product_id) references public.products(id);
alter table public.product_images add column if not exists storage_path text, add column if not exists thumbnail_path text;
alter table public.product_images add constraint product_images_product_fk foreign key(product_id) references public.products(id);
alter table public.category_assignments add constraint category_assignments_product_fk foreign key(product_id) references public.products(id),
 add constraint category_assignments_category_fk foreign key(category_id) references public.product_categories(id);
alter table public.audit_logs add column if not exists created_at timestamptz not null default now();
alter table public.orders add column if not exists fee_twd integer not null default 0,
 add column if not exists other_cost_twd integer not null default 0,
 add column if not exists received_at timestamptz,
 add column if not exists refund_recorded_at timestamptz,
 add column if not exists payment_reference_private text,
 add column if not exists supplier_reference_private text,
 add column if not exists refund_reference_private text,
 add column if not exists refund_resume_status public.order_status;

create table public.purchase_batches(id uuid primary key default gen_random_uuid(),product_id uuid references public.products(id),purchased_at date not null,
 quantity integer not null check(quantity>0),unit_cost_twd numeric(12,2) not null default 0,extra_cost_twd numeric(12,2) not null default 0,
 supplier_name text,source_url text,notes_private text,created_at timestamptz not null default now(),received_at timestamptz,
 updated_at timestamptz not null default now(),cancelled_at timestamptz,cancellation_reason text);
create table public.order_payments(id uuid primary key default gen_random_uuid(),order_id uuid not null references public.orders(id),
 kind text not null check(kind in('receipt','refund')),amount_twd integer not null check(amount_twd>0),occurred_at timestamptz not null,
 reference_private text not null,reason text,receipt_id uuid references public.order_payments(id),affects_revenue boolean,voided_at timestamptz,
 created_by uuid,created_at timestamptz not null default now());

-- ---------- row-level security: admins read; nobody writes through the API ----------
alter table public.purchase_batches enable row level security;
alter table public.order_payments enable row level security;
revoke all on table public.purchase_batches,public.order_payments from anon;
grant select on table public.purchase_batches,public.order_payments to authenticated;
create policy purchase_batches_admin_read on public.purchase_batches for select to authenticated using (private.is_store_admin());
create policy order_payments_admin_read on public.order_payments for select to authenticated using (private.is_store_admin());
create policy audit_logs_admin_read on public.audit_logs for select to authenticated using (private.is_store_admin());
create policy valuations_admin_read on public.inventory_valuations for select to authenticated using (private.is_store_admin());
create policy categories_admin_read on public.product_categories for select to authenticated using (private.is_store_admin());
create policy category_assignments_admin_read on public.category_assignments for select to authenticated using (private.is_store_admin());
create policy product_images_admin_read on public.product_images for select to authenticated using (private.is_store_admin());

-- ---------- admin_store_operation (self-checkout subset) ----------
-- A retried request (same request id) returns the first result instead of acting twice.
create table private.staging_operation_requests(request_id uuid primary key,action text not null,actor uuid not null,result jsonb not null,created_at timestamptz not null default now());
revoke all on table private.staging_operation_requests from public,anon,authenticated;

create function private.admin_store_operation(p_action text,p_payload jsonb,p_request_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid();prior private.staging_operation_requests;ord public.orders;target text;amount integer;due bigint;result jsonb;r record;
begin
 if actor is null or not private.is_store_admin() then raise insufficient_privilege using message='Store admin only';end if;
 if p_request_id is null then raise invalid_parameter_value using message='Request id required';end if;
 perform pg_advisory_xact_lock(hashtextextended(p_request_id::text,77));
 select * into prior from private.staging_operation_requests where request_id=p_request_id;
 if found then
  if prior.action<>p_action or prior.actor<>actor then raise unique_violation using message='Request id already used for another operation';end if;
  return prior.result;
 end if;
 if p_action not in('transition_order','record_payment','complete_order') then
  raise feature_not_supported using message='Only the self-checkout order actions are available on the test project';end if;
 select * into ord from public.orders where id=(p_payload->>'id')::uuid for update;
 if not found then raise no_data_found using message='Order not found';end if;
 if p_payload ? 'expected_updated_at' and ord.updated_at is distinct from (p_payload->>'expected_updated_at')::timestamptz then
  raise sqlstate 'PT409' using message='This order changed; reload it before trying again';end if;

 if p_action='complete_order' then
  select * into r from private.admin_complete_order_and_deduct_stock(ord.id,p_request_id);
  result:=jsonb_build_object('id',ord.id,'status',r.resulting_status,'movements',r.movements_created);

 elsif p_action='transition_order' then
  target:=p_payload->>'status';
  if length(btrim(coalesce(p_payload->>'reason','')))<3 then raise check_violation using message='Reason needs at least 3 characters';end if;
  -- Same allowed moves as TRANSITIONS in operations-service.mjs, limited to the checkout ones.
  if not ((ord.status='pending_review' and target in('awaiting_payment','cancelled'))
       or (ord.status='awaiting_payment' and target in('paid_awaiting_purchase','cancelled'))) then
   raise feature_not_supported using message='This status change is not available on the test project';end if;
  if target='cancelled' then
   if ord.received_amount_twd>ord.refund_amount_twd then raise check_violation using message='Money was received; refund it before cancelling';end if;
   update public.orders set status='cancelled',cancelled_at=now(),cancellation_reason=btrim(p_payload->>'reason'),updated_at=clock_timestamp() where id=ord.id;
   -- Releases a self-checkout reservation at once (the hold check also ignores cancelled orders).
   update public.app_settings set value=jsonb_set(value,'{active}','false'),updated_at=now() where key='checkout_order:'||ord.id::text;
  elsif target='paid_awaiting_purchase' then
   if ord.received_amount_twd=0 then
    amount:=(p_payload->>'received_amount_twd')::integer;
    if amount is null or amount<greatest(0,ord.public_subtotal_twd+ord.private_adjustments_twd) then raise check_violation using message='Full payment has not been received';end if;
    if (p_payload->>'received_at')::timestamptz is null or length(btrim(coalesce(p_payload->>'payment_reference_private','')))=0 then raise check_violation using message='Payment time and reference are required';end if;
    insert into public.order_payments(order_id,kind,amount_twd,occurred_at,reference_private,reason,created_by)
     values(ord.id,'receipt',amount,(p_payload->>'received_at')::timestamptz,btrim(p_payload->>'payment_reference_private'),btrim(p_payload->>'reason'),actor);
    update public.orders set received_amount_twd=amount,received_at=(p_payload->>'received_at')::timestamptz,payment_reference_private=btrim(p_payload->>'payment_reference_private'),updated_at=clock_timestamp() where id=ord.id;
   end if;
   update public.orders set status='paid_awaiting_purchase',updated_at=clock_timestamp() where id=ord.id;
  else
   update public.orders set status=target::public.order_status,updated_at=clock_timestamp() where id=ord.id;
  end if;
  insert into public.audit_logs(actor_user_id,entity_type,entity_id,action,reason,before_data,after_data)
   values(actor,'order',ord.id::text,'order_status_changed',btrim(p_payload->>'reason'),jsonb_build_object('status',ord.status),jsonb_build_object('status',target));
  result:=jsonb_build_object('id',ord.id,'status',target);

 else -- record_payment
  if p_payload->>'kind' is distinct from 'receipt' then raise feature_not_supported using message='Refunds are not available on the test project';end if;
  if ord.status not in('awaiting_payment','paid_awaiting_purchase','ordered_from_supplier','arrived_for_check') then raise check_violation using message='Move the order to awaiting payment first';end if;
  amount:=(p_payload->>'amount_twd')::integer;
  if amount is null or amount<1 then raise check_violation using message='Amount must be at least 1';end if;
  if (p_payload->>'occurred_at')::timestamptz is null or (p_payload->>'occurred_at')::timestamptz>now()+interval '5 minutes' then raise check_violation using message='Enter when the money actually arrived';end if;
  if length(btrim(coalesce(p_payload->>'reference_private','')))=0 or length(btrim(coalesce(p_payload->>'reason','')))<3 then raise check_violation using message='Reference and reason are required';end if;
  due:=greatest(0,ord.public_subtotal_twd+ord.private_adjustments_twd-ord.received_amount_twd+ord.refund_amount_twd);
  if amount>due and coalesce((p_payload->>'allow_overpayment')::boolean,false) is not true then raise check_violation using message='This is more than is still due; confirm overpayment';end if;
  insert into public.order_payments(order_id,kind,amount_twd,occurred_at,reference_private,reason,created_by)
   values(ord.id,'receipt',amount,(p_payload->>'occurred_at')::timestamptz,btrim(p_payload->>'reference_private'),btrim(p_payload->>'reason'),actor);
  update public.orders set received_amount_twd=received_amount_twd+amount,received_at=coalesce(received_at,(p_payload->>'occurred_at')::timestamptz),
   payment_reference_private=coalesce(payment_reference_private,btrim(p_payload->>'reference_private')),updated_at=clock_timestamp() where id=ord.id;
  insert into public.audit_logs(actor_user_id,entity_type,entity_id,action,reason,after_data)
   values(actor,'order',ord.id::text,'payment_recorded',btrim(p_payload->>'reason'),jsonb_build_object('amount_twd',amount));
  result:=jsonb_build_object('id',ord.id,'received',ord.received_amount_twd+amount);
 end if;
 insert into private.staging_operation_requests(request_id,action,actor,result) values(p_request_id,p_action,actor,result);
 return result;
end $$;
revoke all on function private.admin_store_operation(text,jsonb,uuid) from public,anon;
grant execute on function private.admin_store_operation(text,jsonb,uuid) to authenticated;
create function public.admin_store_operation(p_action text,p_payload jsonb,p_request_id uuid) returns jsonb language sql security invoker set search_path='' as $$select private.admin_store_operation(p_action,p_payload,p_request_id);$$;
revoke all on function public.admin_store_operation(text,jsonb,uuid) from public,anon;
grant execute on function public.admin_store_operation(text,jsonb,uuid) to authenticated;
notify pgrst,'reload schema';
