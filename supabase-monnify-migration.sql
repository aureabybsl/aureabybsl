-- Run in Supabase SQL Editor after supabase-schema.sql.
-- Adds idempotent pending orders and server-only Monnify payment processing.

alter table public.orders
  add column if not exists idempotency_key uuid,
  add column if not exists checkout_payload jsonb,
  add column if not exists payment_reference text,
  add column if not exists transaction_reference text,
  add column if not exists checkout_url text,
  add column if not exists payment_initialization_started_at timestamptz,
  add column if not exists payment_failure_reason text;

update public.orders
set payment_status = case
  when lower(payment_status) in ('paid', 'successful', 'success') then 'PAID'
  when lower(payment_status) in ('failed', 'failure') then 'FAILED'
  when lower(payment_status) = 'cancelled' then 'CANCELLED'
  when lower(payment_status) = 'expired' then 'EXPIRED'
  else 'PENDING'
end;

alter table public.orders
  alter column payment_status set default 'PENDING';

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conrelid = 'public.orders'::regclass
      and conname = 'orders_payment_status_check'
  ) then
    alter table public.orders
      add constraint orders_payment_status_check
      check (payment_status in ('PENDING', 'PAID', 'FAILED', 'CANCELLED', 'EXPIRED'));
  end if;
end;
$$;

create unique index if not exists orders_customer_idempotency_key_idx
  on public.orders (customer_id, idempotency_key)
  where idempotency_key is not null;
create unique index if not exists orders_payment_reference_idx
  on public.orders (payment_reference)
  where payment_reference is not null;
create unique index if not exists orders_transaction_reference_idx
  on public.orders (transaction_reference)
  where transaction_reference is not null;

-- Customers and admins may not write any payment-related column directly.
revoke update on public.orders from public, anon, authenticated;
grant update (delivery_status) on public.orders to authenticated;

-- The previous order RPC could still create non-idempotent orders. Replace it
-- with a version that calculates all prices in the database and requires a
-- customer-scoped idempotency key.
revoke all on function public.place_order(text, text, text, text, text, jsonb)
  from public, anon, authenticated;

create or replace function public.create_pending_order(
  p_customer_name text,
  p_customer_email text,
  p_customer_phone text,
  p_delivery_address text,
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
  v_item jsonb;
  v_product public.products%rowtype;
  v_product_id text;
  v_size text;
  v_quantity integer;
  v_subtotal numeric(12, 2) := 0;
  v_delivery_fee numeric(12, 2);
  v_free_delivery_minimum numeric(12, 2);
  v_currency text;
  v_currency_symbol text;
  v_order_id uuid;
  v_order_number text;
  v_payment_reference text;
  v_created_at timestamptz := now();
  v_payload jsonb;
  v_order public.orders%rowtype;
  v_order_items jsonb;
begin
  if v_customer_id is null then
    raise exception 'Sign in before placing an order.';
  end if;
  if p_idempotency_key is null then
    raise exception 'A checkout request key is required.';
  end if;
  if length(trim(coalesce(p_customer_name, ''))) < 2
    or lower(trim(coalesce(p_customer_email, ''))) !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
    or length(trim(coalesce(p_customer_phone, ''))) < 5
    or length(trim(coalesce(p_delivery_address, ''))) < 8 then
    raise exception 'Enter valid customer and delivery details.';
  end if;
  if p_delivery_method is null
    or p_delivery_method not in ('Standard delivery', 'Express delivery') then
    raise exception 'Choose a supported delivery method.';
  end if;
  if p_items is null or jsonb_typeof(p_items) is distinct from 'array' then
    raise exception 'The order items must be a JSON array.';
  end if;
  if jsonb_array_length(p_items) < 1 or jsonb_array_length(p_items) > 50 then
    raise exception 'The order must contain between 1 and 50 items.';
  end if;

  v_payload := jsonb_build_object(
    'name', trim(p_customer_name),
    'email', lower(trim(p_customer_email)),
    'phone', trim(p_customer_phone),
    'address', trim(p_delivery_address),
    'delivery_method', p_delivery_method,
    'items', p_items
  );

  perform pg_advisory_xact_lock(hashtextextended(
    v_customer_id::text || ':' || p_idempotency_key::text, 0
  ));

  select * into v_order
  from public.orders
  where customer_id = v_customer_id
    and idempotency_key = p_idempotency_key;

  if found then
    if v_order.checkout_payload is distinct from v_payload then
      raise exception 'This checkout request key was already used for different order details.';
    end if;
    select coalesce(jsonb_agg(jsonb_build_object(
      'product_id', oi.product_id,
      'product_name', oi.product_name,
      'product_image', oi.product_image,
      'unit_price', oi.unit_price,
      'size', oi.size,
      'quantity', oi.quantity,
      'subtotal', oi.subtotal
    ) order by oi.id), '[]'::jsonb)
    into v_order_items
    from public.order_items oi
    where oi.order_id = v_order.id;
    return jsonb_build_object(
      'id', v_order.id,
      'order_number', v_order.order_number,
      'payment_reference', v_order.payment_reference,
      'created_at', v_order.created_at,
      'subtotal', v_order.subtotal,
      'delivery_fee', v_order.delivery_fee,
      'total', v_order.total,
      'currency', v_order.currency,
      'currency_symbol', v_order.currency_symbol,
      'payment_status', v_order.payment_status,
      'transaction_reference', v_order.transaction_reference,
      'items', v_order_items
    );
  end if;

  if exists (
    select 1
    from jsonb_array_elements(p_items) as entry(value)
    group by entry.value ->> 'id', entry.value ->> 'size'
    having count(*) > 1
  ) then
    raise exception 'Combine duplicate product sizes into one cart line.';
  end if;

  select delivery_fee, free_delivery_minimum, currency, currency_symbol
  into v_delivery_fee, v_free_delivery_minimum, v_currency, v_currency_symbol
  from public.company_settings
  where id = 1 and store_open = true;
  if not found then
    raise exception 'The store is closed or its settings are unavailable.';
  end if;

  for v_item in select value from jsonb_array_elements(p_items)
  loop
    v_product_id := v_item ->> 'id';
    v_size := v_item ->> 'size';
    if coalesce(v_item ->> 'quantity', '') !~ '^[1-9][0-9]{0,2}$' then
      raise exception 'An order item has an invalid quantity.';
    end if;
    v_quantity := (v_item ->> 'quantity')::integer;
    if v_quantity > 50 then
      raise exception 'A line item cannot exceed 50 units.';
    end if;

    select * into v_product
    from public.products
    where id = v_product_id
      and is_active = true
      and inventory >= v_quantity
    for update;
    if not found then
      raise exception 'A product is unavailable or has insufficient stock.';
    end if;
    if v_size is null or not (v_size = any(v_product.sizes)) then
      raise exception 'A product size is invalid.';
    end if;

    v_subtotal := v_subtotal + (v_product.price * v_quantity);
  end loop;

  if v_subtotal >= v_free_delivery_minimum then
    v_delivery_fee := 0;
  end if;
  v_order_id := gen_random_uuid();
  v_order_number := 'AUR-' || upper(substr(replace(v_order_id::text, '-', ''), 1, 12));
  v_payment_reference := 'AURPAY-' || upper(replace(v_order_id::text, '-', ''));

  insert into public.orders (
    id, order_number, customer_id, customer_name, customer_email,
    customer_phone, delivery_address, delivery_method, subtotal,
    delivery_fee, total, currency, currency_symbol, payment_status,
    idempotency_key, checkout_payload, payment_reference, created_at
  ) values (
    v_order_id, v_order_number, v_customer_id, trim(p_customer_name),
    lower(trim(p_customer_email)), trim(p_customer_phone),
    trim(p_delivery_address), p_delivery_method, v_subtotal,
    v_delivery_fee, v_subtotal + v_delivery_fee, v_currency, v_currency_symbol,
    'PENDING', p_idempotency_key, v_payload, v_payment_reference, v_created_at
  );

  for v_item in select value from jsonb_array_elements(p_items)
  loop
    v_product_id := v_item ->> 'id';
    v_size := v_item ->> 'size';
    v_quantity := (v_item ->> 'quantity')::integer;
    select * into v_product from public.products where id = v_product_id;

    insert into public.order_items (
      order_id, product_id, product_name, product_image, size,
      unit_price, quantity, subtotal
    ) values (
      v_order_id, v_product.id, v_product.name, v_product.image, v_size,
      v_product.price, v_quantity, v_product.price * v_quantity
    );

    update public.products
    set inventory = inventory - v_quantity,
        updated_at = now()
    where id = v_product.id;
  end loop;

  select coalesce(jsonb_agg(jsonb_build_object(
    'product_id', oi.product_id,
    'product_name', oi.product_name,
    'product_image', oi.product_image,
    'unit_price', oi.unit_price,
    'size', oi.size,
    'quantity', oi.quantity,
    'subtotal', oi.subtotal
  ) order by oi.id), '[]'::jsonb)
  into v_order_items
  from public.order_items oi
  where oi.order_id = v_order_id;

  return jsonb_build_object(
    'id', v_order_id,
    'order_number', v_order_number,
    'payment_reference', v_payment_reference,
    'created_at', v_created_at,
    'subtotal', v_subtotal,
    'delivery_fee', v_delivery_fee,
    'total', v_subtotal + v_delivery_fee,
    'currency', v_currency,
    'currency_symbol', v_currency_symbol,
    'payment_status', 'PENDING',
    'transaction_reference', null,
    'items', v_order_items
  );
end;
$$;

revoke all on function public.create_pending_order(
  text, text, text, text, text, jsonb, uuid
) from public, anon;
grant execute on function public.create_pending_order(
  text, text, text, text, text, jsonb, uuid
) to authenticated;

create or replace function public.claim_monnify_initialization(p_order_id uuid)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
begin
  update public.orders
  set payment_initialization_started_at = now()
  where id = p_order_id
    and payment_status = 'PENDING'
    and checkout_url is null
    and (
      payment_initialization_started_at is null
      or payment_initialization_started_at < now() - interval '2 minutes'
    );
  return found;
end;
$$;

create or replace function public.save_monnify_checkout(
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
  set transaction_reference = p_transaction_reference,
      checkout_url = p_checkout_url,
      payment_initialization_started_at = null
  where id = p_order_id
    and payment_status = 'PENDING'
    and payment_reference = p_payment_reference
    and checkout_url is null;
  return found;
end;
$$;

create or replace function public.release_monnify_initialization(p_order_id uuid)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
begin
  update public.orders
  set payment_initialization_started_at = null
  where id = p_order_id
    and checkout_url is null;
end;
$$;

create or replace function public.record_monnify_verification(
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
  if v_status is null
    or v_status not in ('PENDING', 'PAID', 'FAILED', 'CANCELLED', 'EXPIRED') then
    raise exception 'Unsupported Monnify transaction status.';
  end if;
  if p_transaction_reference is null or length(trim(p_transaction_reference)) = 0 then
    raise exception 'The verified transaction reference is missing.';
  end if;

  select * into v_order
  from public.orders
  where id = p_order_id
  for update;
  if not found
    or v_order.payment_reference is distinct from p_payment_reference
    or (
      v_order.transaction_reference is not null
      and v_order.transaction_reference is distinct from p_transaction_reference
    ) then
    raise exception 'The verified Monnify transaction does not match this order.';
  end if;

  if v_status = 'PAID'
    and (
      p_amount is null
      or round(p_amount, 2) <> round(v_order.total, 2)
      or upper(coalesce(p_currency, '')) <> upper(v_order.currency)
    ) then
    v_status := 'FAILED';
    p_failure_reason := 'Verified payment amount or currency did not match the order.';
  end if;

  if v_order.payment_status <> 'PAID'
    and (v_order.payment_status = 'PENDING' or v_status = 'PAID') then
    update public.orders
    set payment_status = v_status,
        transaction_reference = p_transaction_reference,
        payment_failure_reason = case when v_status = 'FAILED'
          then nullif(left(coalesce(p_failure_reason, 'Payment failed.'), 500), '')
          else null
        end
    where id = p_order_id;
  end if;

  return (select payment_status from public.orders where id = p_order_id);
end;
$$;

revoke all on function public.claim_monnify_initialization(uuid)
  from public, anon, authenticated;
revoke all on function public.save_monnify_checkout(uuid, text, text, text)
  from public, anon, authenticated;
revoke all on function public.release_monnify_initialization(uuid)
  from public, anon, authenticated;
revoke all on function public.record_monnify_verification(
  uuid, text, text, text, numeric, text, text
) from public, anon, authenticated;
grant execute on function public.claim_monnify_initialization(uuid) to service_role;
grant execute on function public.save_monnify_checkout(uuid, text, text, text)
  to service_role;
grant execute on function public.release_monnify_initialization(uuid) to service_role;
grant execute on function public.record_monnify_verification(
  uuid, text, text, text, numeric, text, text
) to service_role;
