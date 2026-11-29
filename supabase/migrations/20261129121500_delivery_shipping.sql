-- Delivery fees are configured by administrators; international shipping is
-- quoted and paid separately from the initial product payment.

alter table public.company_settings
  add column if not exists delta_delivery_fee numeric(12, 2),
  add column if not exists other_nigeria_delivery_fee numeric(12, 2),
  add column if not exists domestic_free_delivery_enabled boolean not null default false,
  add column if not exists domestic_free_delivery_minimum numeric(12, 2),
  add column if not exists international_shipping_enabled boolean not null default false,
  add column if not exists international_shipping_countries text[] not null default '{}';

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.company_settings'::regclass
      and conname = 'company_settings_delta_delivery_fee_check'
  ) then
    alter table public.company_settings
      add constraint company_settings_delta_delivery_fee_check
      check (delta_delivery_fee is null or delta_delivery_fee >= 0);
  end if;
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.company_settings'::regclass
      and conname = 'company_settings_other_nigeria_delivery_fee_check'
  ) then
    alter table public.company_settings
      add constraint company_settings_other_nigeria_delivery_fee_check
      check (other_nigeria_delivery_fee is null or other_nigeria_delivery_fee >= 0);
  end if;
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.company_settings'::regclass
      and conname = 'company_settings_domestic_free_delivery_minimum_check'
  ) then
    alter table public.company_settings
      add constraint company_settings_domestic_free_delivery_minimum_check
      check (domestic_free_delivery_minimum is null or domestic_free_delivery_minimum >= 0);
  end if;
end;
$$;

alter table public.orders
  add column if not exists delivery_zone text not null default 'legacy',
  add column if not exists delivery_country text not null default 'Nigeria',
  add column if not exists delivery_city text not null default '',
  add column if not exists delivery_region text not null default '',
  add column if not exists delivery_postal_code text not null default '',
  add column if not exists product_subtotal numeric(12, 2) not null default 0,
  add column if not exists product_payment_amount numeric(12, 2) not null default 0,
  add column if not exists final_order_amount numeric(12, 2),
  add column if not exists final_order_currency text,
  add column if not exists shipping_status text not null default 'NOT_APPLICABLE',
  add column if not exists shipping_fee numeric(12, 2),
  add column if not exists shipping_fee_currency text,
  add column if not exists shipping_quote_message text,
  add column if not exists shipping_payment_instructions text,
  add column if not exists shipping_quote_sent_at timestamptz,
  add column if not exists shipping_payment_status text not null default 'NOT_REQUIRED',
  add column if not exists shipping_payment_reference text,
  add column if not exists shipping_transaction_reference text,
  add column if not exists shipping_checkout_url text,
  add column if not exists shipping_payment_initialization_started_at timestamptz;

update public.orders
set product_subtotal = subtotal,
    product_payment_amount = total,
    final_order_amount = total,
    final_order_currency = currency
where product_subtotal = 0
  and subtotal <> 0;

alter table public.orders
  alter column delivery_fee drop not null;

alter table public.orders
  drop constraint if exists orders_delivery_fee_check,
  drop constraint if exists orders_total_check,
  drop constraint if exists orders_delivery_status_check;

alter table public.orders
  add constraint orders_delivery_fee_check
    check (delivery_fee is null or delivery_fee >= 0),
  add constraint orders_total_check
    check (
      (delivery_zone = 'international' and delivery_fee is null and total = subtotal)
      or (
        delivery_zone in ('delta_nigeria', 'other_nigeria', 'legacy')
        and delivery_fee is not null
        and total = subtotal + delivery_fee
      )
    ),
  add constraint orders_delivery_status_check
    check (delivery_status in (
      'Awaiting store confirmation', 'Processing', 'Dispatched', 'Delivered', 'Cancelled',
      'Pending International Shipping Quote', 'Shipping Quote Sent',
      'Ready for International Dispatch'
    ));

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.orders'::regclass
      and conname = 'orders_delivery_zone_check'
  ) then
    alter table public.orders
      add constraint orders_delivery_zone_check
      check (delivery_zone in ('delta_nigeria', 'other_nigeria', 'international', 'legacy'));
  end if;
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.orders'::regclass
      and conname = 'orders_shipping_status_check'
  ) then
    alter table public.orders
      add constraint orders_shipping_status_check
      check (shipping_status in (
        'NOT_APPLICABLE', 'PENDING_QUOTE', 'QUOTE_SENT', 'PAID', 'READY_FOR_DISPATCH'
      ));
  end if;
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.orders'::regclass
      and conname = 'orders_shipping_payment_status_check'
  ) then
    alter table public.orders
      add constraint orders_shipping_payment_status_check
      check (shipping_payment_status in (
        'NOT_REQUIRED', 'PENDING', 'PAID', 'FAILED', 'CANCELLED', 'EXPIRED'
      ));
  end if;
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.orders'::regclass
      and conname = 'orders_shipping_fee_check'
  ) then
    alter table public.orders
      add constraint orders_shipping_fee_check
      check (shipping_fee is null or shipping_fee >= 0);
  end if;
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.orders'::regclass
      and conname = 'orders_product_subtotal_check'
  ) then
    alter table public.orders
      add constraint orders_product_subtotal_check
      check (product_subtotal >= 0 and product_payment_amount >= 0);
  end if;
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.orders'::regclass
      and conname = 'orders_final_order_amount_check'
  ) then
    alter table public.orders
      add constraint orders_final_order_amount_check
      check (final_order_amount is null or final_order_amount >= 0);
  end if;
end;
$$;

create unique index if not exists orders_shipping_payment_reference_key
  on public.orders (shipping_payment_reference)
  where shipping_payment_reference is not null;

create table if not exists public.customer_notifications (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.profiles (id) on delete cascade,
  order_id uuid references public.orders (id) on delete cascade,
  event_key text not null unique,
  title text not null,
  body text not null,
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists customer_notifications_customer_created_idx
  on public.customer_notifications (customer_id, created_at desc);
alter table public.customer_notifications enable row level security;
revoke all on public.customer_notifications from public, anon, authenticated;
grant select on public.customer_notifications to authenticated;

drop policy if exists "Customers read own notifications" on public.customer_notifications;
create policy "Customers read own notifications"
on public.customer_notifications for select to authenticated
using (customer_id = (select auth.uid()));

create table if not exists public.email_notification_outbox (
  event_key text primary key,
  recipient text not null,
  event_type text not null check (event_type in (
    'international_product_paid', 'international_shipping_quote'
  )),
  payload jsonb not null,
  status text not null default 'pending'
    check (status in ('pending', 'sending', 'sent', 'failed')),
  attempts integer not null default 0 check (attempts >= 0),
  last_error text,
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
alter table public.email_notification_outbox enable row level security;
revoke all on public.email_notification_outbox from public, anon, authenticated;
grant select, update on public.email_notification_outbox to service_role;

create or replace function public.notify_international_order_events()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_event_key text;
  v_payload jsonb;
begin
  if new.delivery_zone <> 'international' then
    return new;
  end if;

  if new.payment_status = 'PAID'
    and old.payment_status is distinct from 'PAID' then
    v_event_key := 'international-product-paid:' || new.id::text;
    insert into public.customer_notifications (
      customer_id, order_id, event_key, title, body
    ) values (
      new.customer_id,
      new.id,
      v_event_key,
      'Product payment received',
      'Your product payment has been received. International delivery will be calculated separately for ' ||
        new.delivery_country || '. We will send a separate shipping quote and payment instructions.'
    ) on conflict (event_key) do nothing;
    v_payload := jsonb_build_object(
      'order_number', new.order_number,
      'customer_name', new.customer_name,
      'product_payment_amount', new.product_payment_amount,
      'product_currency', new.currency,
      'delivery_country', new.delivery_country
    );
    insert into public.email_notification_outbox (
      event_key, recipient, event_type, payload
    ) values (
      v_event_key, new.customer_email, 'international_product_paid', v_payload
    ) on conflict (event_key) do nothing;
  end if;

  if new.shipping_status = 'QUOTE_SENT'
    and old.shipping_status is distinct from 'QUOTE_SENT' then
    v_event_key := 'international-shipping-quote:' || new.id::text;
    v_payload := jsonb_build_object(
      'order_number', new.order_number,
      'customer_name', new.customer_name,
      'delivery_country', new.delivery_country,
      'shipping_fee', new.shipping_fee,
      'shipping_fee_currency', new.shipping_fee_currency,
      'shipping_quote_message', new.shipping_quote_message,
      'shipping_payment_instructions', new.shipping_payment_instructions
    );
    insert into public.customer_notifications (
      customer_id, order_id, event_key, title, body
    ) values (
      new.customer_id,
      new.id,
      v_event_key,
      'International shipping quote ready',
      'Separate shipping charge: ' || new.shipping_fee::text || ' ' ||
        new.shipping_fee_currency || '. ' ||
        coalesce(nullif(new.shipping_quote_message, ''), 'Review your order for payment instructions.')
    ) on conflict (event_key) do nothing;
    insert into public.email_notification_outbox (
      event_key, recipient, event_type, payload
    ) values (
      v_event_key, new.customer_email, 'international_shipping_quote', v_payload
    ) on conflict (event_key) do nothing;
  end if;

  if new.shipping_payment_status = 'PAID'
    and old.shipping_payment_status is distinct from 'PAID' then
    v_event_key := 'international-shipping-paid:' || new.id::text;
    insert into public.customer_notifications (
      customer_id, order_id, event_key, title, body
    ) values (
      new.customer_id,
      new.id,
      v_event_key,
      'Shipping payment confirmed',
      'Your separate international shipping payment has been verified. Your order is ready for international dispatch.'
    ) on conflict (event_key) do nothing;
  end if;

  return new;
end;
$$;

drop trigger if exists notify_international_order_events on public.orders;
create trigger notify_international_order_events
after update of payment_status, shipping_status, shipping_payment_status on public.orders
for each row execute function public.notify_international_order_events();
revoke all on function public.notify_international_order_events() from public, anon, authenticated;

create or replace function public.create_pending_order_v2(
  p_customer_name text,
  p_customer_email text,
  p_customer_phone text,
  p_delivery_address text,
  p_delivery_city text,
  p_delivery_region text,
  p_delivery_postal_code text,
  p_delivery_country text,
  p_delivery_method text,
  p_items jsonb,
  p_idempotency_key uuid
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  v_customer_id uuid := auth.uid();
  v_settings public.company_settings%rowtype;
  v_base_order jsonb;
  v_order public.orders%rowtype;
  v_zone text;
  v_country text := lower(trim(coalesce(p_delivery_country, '')));
  v_region text := lower(trim(coalesce(p_delivery_region, '')));
  v_full_address text;
  v_base_delivery_method text;
  v_delivery_fee numeric(12, 2);
  v_final_amount numeric(12, 2);
begin
  if v_customer_id is null or public.is_admin() then
    raise exception 'Sign in with a customer account before placing an order.';
  end if;
  if length(trim(coalesce(p_customer_name, ''))) < 2
    or lower(trim(coalesce(p_customer_email, ''))) !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
    or length(trim(coalesce(p_customer_phone, ''))) < 5
    or length(trim(coalesce(p_delivery_address, ''))) < 5
    or length(trim(coalesce(p_delivery_city, ''))) < 2
    or length(trim(coalesce(p_delivery_region, ''))) < 2
    or length(trim(coalesce(p_delivery_country, ''))) < 2
    or length(coalesce(p_delivery_postal_code, '')) > 50 then
    raise exception 'Enter complete and valid delivery and contact details.';
  end if;
  if p_idempotency_key is null then
    raise exception 'A checkout request key is required.';
  end if;

  if v_country in ('nigeria', 'federal republic of nigeria') then
    v_zone := case when v_region in ('delta', 'delta state')
      then 'delta_nigeria' else 'other_nigeria' end;
    if p_delivery_method not in ('Standard delivery', 'Express delivery') then
      raise exception 'Choose a supported domestic delivery method.';
    end if;
    v_base_delivery_method := p_delivery_method;
  else
    v_zone := 'international';
    if p_delivery_method <> 'International shipping' then
      raise exception 'International orders must use the international shipping method.';
    end if;
    v_base_delivery_method := 'Standard delivery';
  end if;

  v_full_address := concat_ws(', ',
    trim(p_delivery_address),
    trim(p_delivery_city),
    trim(p_delivery_region),
    nullif(trim(coalesce(p_delivery_postal_code, '')), ''),
    trim(p_delivery_country)
  );

  v_base_order := public.create_pending_order(
    trim(p_customer_name),
    lower(trim(p_customer_email)),
    trim(p_customer_phone),
    v_full_address,
    v_base_delivery_method,
    p_items,
    p_idempotency_key
  );

  select * into v_order
  from public.orders
  where id = (v_base_order ->> 'id')::uuid
    and customer_id = v_customer_id
  for update;
  if not found then
    raise exception 'The pending order could not be loaded.';
  end if;

  if v_order.delivery_zone <> 'legacy' then
    return v_base_order || jsonb_build_object(
      'subtotal', v_order.subtotal,
      'product_subtotal', v_order.product_subtotal,
      'product_payment_amount', v_order.product_payment_amount,
      'delivery_fee', v_order.delivery_fee,
      'total', v_order.total,
      'delivery_zone', v_order.delivery_zone,
      'delivery_country', v_order.delivery_country,
      'shipping_status', v_order.shipping_status,
      'delivery_status', v_order.delivery_status
    );
  end if;

  select * into v_settings
  from public.company_settings
  where id = 1 and store_open = true;
  if not found then
    raise exception 'The store is closed or its settings are unavailable.';
  end if;

  if v_zone = 'international' then
    if not v_settings.international_shipping_enabled
      or not exists (
        select 1
        from unnest(v_settings.international_shipping_countries) as supported(country_name)
        where lower(trim(supported.country_name)) = v_country
      ) then
      raise exception 'International delivery is not currently available to this destination.';
    end if;
    v_delivery_fee := null;
    v_final_amount := null;
  else
    if v_zone = 'delta_nigeria' then
      v_delivery_fee := v_settings.delta_delivery_fee;
    else
      v_delivery_fee := v_settings.other_nigeria_delivery_fee;
    end if;
    if v_delivery_fee is null then
      raise exception 'Delivery fee is not configured for this Nigerian delivery zone.';
    end if;
  end if;

  if v_zone = 'international' then
    v_delivery_fee := null;
    v_final_amount := null;
  else
    v_delivery_fee := case
      when v_settings.domestic_free_delivery_enabled
        and v_settings.domestic_free_delivery_minimum is not null
        and v_order.subtotal >= v_settings.domestic_free_delivery_minimum then 0
      else v_delivery_fee
    end;
    v_final_amount := v_order.subtotal + v_delivery_fee;
  end if;

  update public.orders
  set delivery_zone = v_zone,
      delivery_country = trim(p_delivery_country),
      delivery_city = trim(p_delivery_city),
      delivery_region = trim(p_delivery_region),
      delivery_postal_code = trim(coalesce(p_delivery_postal_code, '')),
      delivery_address = v_full_address,
      delivery_method = p_delivery_method,
      subtotal = v_order.subtotal,
      product_subtotal = v_order.subtotal,
      delivery_fee = v_delivery_fee,
      total = case when v_zone = 'international' then v_order.subtotal else v_final_amount end,
      product_payment_amount = case when v_zone = 'international' then v_order.subtotal else v_final_amount end,
      final_order_amount = v_final_amount,
      final_order_currency = case when v_zone = 'international' then null else v_settings.currency end,
      shipping_status = case when v_zone = 'international' then 'PENDING_QUOTE' else 'NOT_APPLICABLE' end,
      shipping_payment_status = 'NOT_REQUIRED',
      delivery_status = case when v_zone = 'international'
        then 'Pending International Shipping Quote'
        else 'Awaiting store confirmation'
      end
  where id = v_order.id;

  return v_base_order || jsonb_build_object(
    'subtotal', v_order.subtotal,
    'product_subtotal', v_order.subtotal,
    'product_payment_amount', case when v_zone = 'international' then v_order.subtotal else v_final_amount end,
    'delivery_fee', v_delivery_fee,
    'total', case when v_zone = 'international' then v_order.subtotal else v_final_amount end,
    'delivery_zone', v_zone,
    'delivery_country', trim(p_delivery_country),
    'shipping_status', case when v_zone = 'international' then 'PENDING_QUOTE' else 'NOT_APPLICABLE' end,
    'delivery_status', case when v_zone = 'international'
      then 'Pending International Shipping Quote'
      else 'Awaiting store confirmation'
    end
  );
end;
$$;

revoke all on function public.create_pending_order_v2(
  text, text, text, text, text, text, text, text, text, jsonb, uuid
) from public, anon, authenticated;
grant execute on function public.create_pending_order_v2(
  text, text, text, text, text, text, text, text, text, jsonb, uuid
) to authenticated;

-- Disable the legacy RPC so customers cannot bypass country-based fee rules.
revoke all on function public.create_pending_order(
  text, text, text, text, text, jsonb, uuid
) from public, anon, authenticated;

create or replace function public.mark_customer_notifications_read()
returns void
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
begin
  if auth.uid() is null then
    raise exception 'Sign in to update notifications.' using errcode = '42501';
  end if;
  update public.customer_notifications
  set is_read = true
  where customer_id = auth.uid() and not is_read;
end;
$$;
revoke all on function public.mark_customer_notifications_read() from public, anon, authenticated;
grant execute on function public.mark_customer_notifications_read() to authenticated;

create or replace function public.issue_international_shipping_quote(
  p_order_id uuid,
  p_shipping_fee numeric,
  p_currency text,
  p_message text,
  p_payment_instructions text
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  v_order public.orders%rowtype;
  v_currency text := upper(trim(coalesce(p_currency, '')));
  v_payment_reference text;
begin
  if auth.uid() is null or not public.is_admin() then
    raise exception 'Only an authenticated administrator can issue shipping quotes.'
      using errcode = '42501';
  end if;
  if p_shipping_fee is null or p_shipping_fee <= 0
    or p_shipping_fee > 9999999999.99
    or v_currency !~ '^[A-Z]{3}$'
    or length(trim(coalesce(p_message, ''))) > 2000
    or length(trim(coalesce(p_payment_instructions, ''))) not between 5 and 2000 then
    raise exception 'Enter a valid shipping amount, currency, message and payment instructions.';
  end if;

  select * into v_order
  from public.orders
  where id = p_order_id
  for update;
  if not found or v_order.delivery_zone <> 'international' then
    raise exception 'This is not an international order.';
  end if;
  if v_currency <> upper(v_order.currency) then
    raise exception 'Shipping quotes must use the order currency supported by the payment provider.';
  end if;
  if v_order.payment_status <> 'PAID' then
    raise exception 'The product payment must be verified before sending a shipping quote.';
  end if;

  if v_order.shipping_status = 'QUOTE_SENT' then
    if v_order.shipping_fee = p_shipping_fee
      and v_order.shipping_fee_currency = v_currency
      and v_order.shipping_quote_message = trim(coalesce(p_message, ''))
      and v_order.shipping_payment_instructions = trim(p_payment_instructions) then
      return jsonb_build_object('id', v_order.id, 'order_number', v_order.order_number);
    end if;
    raise exception 'A shipping quote has already been sent for this order.';
  end if;
  if v_order.shipping_status <> 'PENDING_QUOTE' then
    raise exception 'This order is not awaiting a shipping quote.';
  end if;

  v_payment_reference := 'AURSHIP-' || upper(replace(gen_random_uuid()::text, '-', ''));
  update public.orders
  set shipping_fee = p_shipping_fee,
      shipping_fee_currency = v_currency,
      shipping_quote_message = trim(coalesce(p_message, '')),
      shipping_payment_instructions = trim(p_payment_instructions),
      shipping_quote_sent_at = now(),
      shipping_status = 'QUOTE_SENT',
      shipping_payment_status = 'PENDING',
      shipping_payment_reference = v_payment_reference,
      shipping_transaction_reference = null,
      shipping_checkout_url = null,
      shipping_payment_initialization_started_at = null,
      final_order_amount = case
        when v_currency = v_order.currency then v_order.product_payment_amount + p_shipping_fee
        else null
      end,
      final_order_currency = case when v_currency = v_order.currency then v_currency else null end,
      delivery_status = 'Shipping Quote Sent'
  where id = p_order_id;

  return jsonb_build_object('id', v_order.id, 'order_number', v_order.order_number);
end;
$$;
revoke all on function public.issue_international_shipping_quote(uuid, numeric, text, text, text)
  from public, anon, authenticated;
grant execute on function public.issue_international_shipping_quote(uuid, numeric, text, text, text)
  to authenticated;

create or replace function public.claim_shipping_payment_initialization(p_order_id uuid)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
begin
  update public.orders
  set shipping_payment_initialization_started_at = now(),
      shipping_payment_reference = 'AURSHIP-' || upper(replace(gen_random_uuid()::text, '-', '')),
      shipping_transaction_reference = null,
      shipping_checkout_url = null
  where id = p_order_id
    and delivery_zone = 'international'
    and payment_status = 'PAID'
    and shipping_status = 'QUOTE_SENT'
    and shipping_payment_status in ('PENDING', 'FAILED', 'CANCELLED', 'EXPIRED')
    and shipping_fee is not null
    and (
      shipping_payment_initialization_started_at is null
      or shipping_payment_initialization_started_at < now() - interval '2 minutes'
    )
    and (
      shipping_checkout_url is null
      or shipping_payment_status in ('FAILED', 'CANCELLED', 'EXPIRED')
    );
  return found;
end;
$$;

create or replace function public.save_shipping_monnify_checkout(
  p_order_id uuid,
  p_payment_reference text,
  p_transaction_reference text,
  p_checkout_url text
)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
begin
  update public.orders
  set shipping_transaction_reference = p_transaction_reference,
      shipping_checkout_url = p_checkout_url,
      shipping_payment_initialization_started_at = null
  where id = p_order_id
    and shipping_status = 'QUOTE_SENT'
    and shipping_payment_status in ('PENDING', 'FAILED', 'CANCELLED', 'EXPIRED')
    and shipping_payment_reference = p_payment_reference
    and shipping_checkout_url is null;
  return found;
end;
$$;

create or replace function public.release_shipping_monnify_initialization(p_order_id uuid)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
begin
  update public.orders
  set shipping_payment_initialization_started_at = null
  where id = p_order_id and shipping_checkout_url is null;
end;
$$;

create or replace function public.record_shipping_payment_verification(
  p_order_id uuid,
  p_payment_reference text,
  p_transaction_reference text,
  p_payment_status text,
  p_amount numeric,
  p_currency text,
  p_failure_reason text default null
)
returns text
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  v_order public.orders%rowtype;
  v_status text := upper(p_payment_status);
begin
  if v_status not in ('PENDING', 'PAID', 'FAILED', 'CANCELLED', 'EXPIRED')
    or p_transaction_reference is null
    or length(trim(p_transaction_reference)) = 0 then
    raise exception 'The verified shipping transaction is invalid.';
  end if;

  select * into v_order from public.orders where id = p_order_id for update;
  if not found
    or v_order.delivery_zone <> 'international'
    or v_order.shipping_payment_reference is distinct from p_payment_reference
    or (
      v_order.shipping_transaction_reference is not null
      and v_order.shipping_transaction_reference is distinct from p_transaction_reference
    ) then
    raise exception 'The verified shipping transaction does not match this order.';
  end if;

  if v_status = 'PAID'
    and (
      p_amount is null
      or round(p_amount, 2) <> round(v_order.shipping_fee, 2)
      or upper(coalesce(p_currency, '')) <> upper(v_order.shipping_fee_currency)
    ) then
    v_status := 'FAILED';
    p_failure_reason := 'Verified shipping amount or currency did not match the quote.';
  end if;

  if v_order.shipping_payment_status <> 'PAID'
    and (
      v_order.shipping_payment_status in ('PENDING', 'FAILED', 'CANCELLED', 'EXPIRED')
    ) then
    update public.orders
    set shipping_payment_status = v_status,
        shipping_transaction_reference = p_transaction_reference,
        shipping_payment_initialization_started_at = null,
        shipping_checkout_url = case when v_status = 'PAID' then shipping_checkout_url else null end,
        shipping_status = case when v_status = 'PAID' then 'READY_FOR_DISPATCH' else shipping_status end,
        delivery_status = case when v_status = 'PAID'
          then 'Ready for International Dispatch' else delivery_status end
    where id = p_order_id;
  end if;

  return (select shipping_payment_status from public.orders where id = p_order_id);
end;
$$;

create or replace function public.protect_international_delivery_status()
returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
begin
  if new.delivery_zone = 'international'
    and new.delivery_status in ('Processing', 'Dispatched', 'Delivered')
    and new.shipping_payment_status <> 'PAID' then
    raise exception 'International orders can only be processed after shipping payment is verified.'
      using errcode = '42501';
  end if;

  if new.delivery_status in (
    'Pending International Shipping Quote', 'Shipping Quote Sent',
    'Ready for International Dispatch'
  ) then
    if new.delivery_zone <> 'international'
      or (new.delivery_status = 'Pending International Shipping Quote'
        and new.shipping_status <> 'PENDING_QUOTE')
      or (new.delivery_status = 'Shipping Quote Sent'
        and new.shipping_status <> 'QUOTE_SENT')
      or (new.delivery_status = 'Ready for International Dispatch'
        and new.shipping_payment_status <> 'PAID') then
      raise exception 'International order status must be advanced through its verified shipping workflow.'
        using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists protect_international_delivery_status on public.orders;
create trigger protect_international_delivery_status
before insert or update of delivery_status, delivery_zone, shipping_status, shipping_payment_status
on public.orders
for each row execute function public.protect_international_delivery_status();
revoke all on function public.protect_international_delivery_status() from public, anon, authenticated;

revoke all on function public.claim_shipping_payment_initialization(uuid)
  from public, anon, authenticated;
revoke all on function public.save_shipping_monnify_checkout(uuid, text, text, text)
  from public, anon, authenticated;
revoke all on function public.release_shipping_monnify_initialization(uuid)
  from public, anon, authenticated;
revoke all on function public.record_shipping_payment_verification(
  uuid, text, text, text, numeric, text, text
) from public, anon, authenticated;
grant execute on function public.claim_shipping_payment_initialization(uuid) to service_role;
grant execute on function public.save_shipping_monnify_checkout(uuid, text, text, text)
  to service_role;
grant execute on function public.release_shipping_monnify_initialization(uuid) to service_role;
grant execute on function public.record_shipping_payment_verification(
  uuid, text, text, text, numeric, text, text
) to service_role;

create or replace function public.claim_email_notification(p_event_key text)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  v_job public.email_notification_outbox%rowtype;
begin
  update public.email_notification_outbox
  set status = 'sending',
      attempts = attempts + 1,
      updated_at = now()
  where event_key = p_event_key
    and attempts < 8
    and (
      status in ('pending', 'failed')
      or (status = 'sending' and updated_at < now() - interval '10 minutes')
    )
  returning * into v_job;
  if not found then
    return null;
  end if;
  return to_jsonb(v_job);
end;
$$;

revoke all on function public.claim_email_notification(text) from public, anon, authenticated;
grant execute on function public.claim_email_notification(text) to service_role;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
    and not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'customer_notifications'
    ) then
    alter publication supabase_realtime add table public.customer_notifications;
  end if;
end;
$$;
