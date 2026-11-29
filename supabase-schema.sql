-- Run this migration in Supabase Dashboard > SQL Editor.
-- The browser uses only the project URL and publishable/anon key. Never add a
-- service_role key to the website.

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null default '',
  full_name text not null default '',
  phone text not null default '',
  address text not null default '',
  role text not null default 'customer' check (role in ('customer', 'admin')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email, full_name)
  values (
    new.id,
    coalesce(new.email, ''),
    coalesce(new.raw_user_meta_data ->> 'full_name', '')
  )
  on conflict (id) do update
  set email = excluded.email;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
after insert on auth.users
for each row execute function public.handle_new_user();
revoke all on function public.handle_new_user() from public, anon, authenticated;

insert into public.profiles (id, email, full_name)
select
  users.id,
  coalesce(users.email, ''),
  coalesce(users.raw_user_meta_data ->> 'full_name', '')
from auth.users as users
on conflict (id) do update
set email = excluded.email;

create or replace function public.handle_auth_email_update()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.profiles
  set email = coalesce(new.email, ''),
      updated_at = now()
  where id = new.id;
  return new;
end;
$$;

drop trigger if exists on_auth_user_email_updated on auth.users;
create trigger on_auth_user_email_updated
after update of email on auth.users
for each row when (old.email is distinct from new.email)
execute function public.handle_auth_email_update();
revoke all on function public.handle_auth_email_update() from public, anon, authenticated;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles
    where id = (select auth.uid())
      and role = 'admin'
  );
$$;

revoke all on function public.is_admin() from public;
grant execute on function public.is_admin() to anon, authenticated;

create table if not exists public.company_settings (
  id smallint primary key default 1 check (id = 1),
  company_name text not null default 'AUREA BY BSL',
  business_description text not null default 'African heritage. Modern elegance.',
  company_logo text not null default 'assets/aurea-logo.png',
  header_image text not null default 'assets/story/african-chic.jpeg',
  business_email text not null default '',
  business_phone text not null default '',
  business_address text not null default '',
  whatsapp_number text not null default '',
  currency text not null default 'NGN',
  currency_symbol text not null default '₦',
  timezone text not null default 'Africa/Lagos',
  language text not null default 'en',
  store_open boolean not null default true,
  announcement_message text not null default 'African-inspired ready-to-wear ✨',
  announcement_enabled boolean not null default true,
  delivery_fee numeric(12, 2) not null default 2500 check (delivery_fee >= 0),
  free_delivery_minimum numeric(12, 2) not null default 100000 check (free_delivery_minimum >= 0),
  estimated_delivery_time text not null default '3–5 business days',
  delivery_availability_message text not null default 'Delivery is available across Nigeria.',
  instagram_url text not null default '',
  facebook_url text not null default '',
  tiktok_url text not null default '',
  x_url text not null default '',
  primary_color text not null default '#e8c84c',
  secondary_color text not null default '#f7df75',
  button_color text not null default '#e8c84c',
  updated_by uuid references public.profiles (id) on delete set null,
  updated_at timestamptz not null default now()
);

insert into public.company_settings (id)
values (1)
on conflict (id) do nothing;

create table if not exists public.products (
  id text primary key,
  name text not null,
  description text not null default '',
  price numeric(12, 2) not null check (price >= 0),
  image text not null default '',
  tag text not null default '',
  sizes text[] not null default '{}',
  inventory integer not null default 0 check (inventory >= 0),
  is_active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

insert into public.products
  (id, name, description, price, image, tag, sizes, inventory, sort_order)
values
  ('1', 'Adire Statement Dress', 'Elegant African-inspired adire fashion.', 45000,
   'assets/products/adire-dress.jpeg', 'Featured', array['S','M','L','XL'], 20, 1),
  ('2', 'Ankara Two-Piece', 'A contemporary interpretation of Ankara style.', 55000,
   'assets/products/ankara-gown.jpeg', 'Popular', array['S','M','L','XL'], 20, 2),
  ('3', 'Contemporary Denim Set', 'Modern styling with effortless confidence.', 60000,
   'assets/products/denim-set.jpeg', 'New', array['S','M','L','XL'], 20, 3)
on conflict (id) do nothing;

create table if not exists public.carts (
  customer_id uuid primary key references public.profiles (id) on delete cascade,
  items jsonb not null default '[]'::jsonb check (jsonb_typeof(items) = 'array'),
  updated_at timestamptz not null default now()
);

create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  order_number text not null unique,
  customer_id uuid not null references public.profiles (id),
  customer_name text not null,
  customer_email text not null,
  customer_phone text not null,
  delivery_address text not null,
  delivery_method text not null,
  subtotal numeric(12, 2) not null check (subtotal >= 0),
  delivery_fee numeric(12, 2) not null check (delivery_fee >= 0),
  total numeric(12, 2) not null check (total = subtotal + delivery_fee),
  currency text not null default 'NGN',
  currency_symbol text not null default '₦',
  payment_status text not null default 'Not paid',
  delivery_status text not null default 'Awaiting store confirmation'
    check (delivery_status in (
      'Awaiting store confirmation', 'Processing', 'Dispatched', 'Delivered', 'Cancelled'
    )),
  created_at timestamptz not null default now()
);

create table if not exists public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id) on delete cascade,
  product_id text references public.products (id) on delete set null,
  product_name text not null,
  product_image text not null default '',
  size text not null,
  unit_price numeric(12, 2) not null check (unit_price >= 0),
  quantity integer not null check (quantity > 0),
  subtotal numeric(12, 2) not null check (subtotal = unit_price * quantity)
);

create index if not exists orders_customer_created_idx
  on public.orders (customer_id, created_at desc);
create index if not exists order_items_order_idx
  on public.order_items (order_id);
create index if not exists order_items_product_idx
  on public.order_items (product_id);

alter table public.profiles enable row level security;
alter table public.company_settings enable row level security;
alter table public.products enable row level security;
alter table public.carts enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;

drop policy if exists "Profiles readable by owner or admin" on public.profiles;
create policy "Profiles readable by owner or admin"
on public.profiles for select to authenticated
using ((select auth.uid()) = id or (select public.is_admin()));

drop policy if exists "Customers update own profile" on public.profiles;
create policy "Customers update own profile"
on public.profiles for update to authenticated
using ((select auth.uid()) = id)
with check ((select auth.uid()) = id);

drop policy if exists "Company settings are publicly readable" on public.company_settings;
create policy "Company settings are publicly readable"
on public.company_settings for select to anon, authenticated
using (true);

drop policy if exists "Admins manage company settings" on public.company_settings;
create policy "Admins manage company settings"
on public.company_settings for all to authenticated
using ((select public.is_admin()))
with check ((select public.is_admin()));

drop policy if exists "Active products are publicly readable" on public.products;
create policy "Active products are publicly readable"
on public.products for select to anon, authenticated
using (is_active = true);

drop policy if exists "Admins manage products and inventory" on public.products;
create policy "Admins manage products and inventory"
on public.products for all to authenticated
using ((select public.is_admin()))
with check ((select public.is_admin()));

drop policy if exists "Customers manage own cart" on public.carts;
create policy "Customers manage own cart"
on public.carts for all to authenticated
using ((select auth.uid()) = customer_id)
with check ((select auth.uid()) = customer_id);

drop policy if exists "Customers read own orders" on public.orders;
create policy "Customers read own orders"
on public.orders for select to authenticated
using ((select auth.uid()) = customer_id);

drop policy if exists "Admins manage orders" on public.orders;
create policy "Admins manage orders"
on public.orders for all to authenticated
using ((select public.is_admin()))
with check ((select public.is_admin()));

drop policy if exists "Customers read own order items" on public.order_items;
create policy "Customers read own order items"
on public.order_items for select to authenticated
using (
  exists (
    select 1
    from public.orders
    where orders.id = order_items.order_id
      and orders.customer_id = (select auth.uid())
  )
);

drop policy if exists "Admins manage order items" on public.order_items;
create policy "Admins manage order items"
on public.order_items for all to authenticated
using ((select public.is_admin()))
with check ((select public.is_admin()));

revoke all on public.profiles, public.company_settings, public.products,
  public.carts, public.orders, public.order_items from anon, authenticated;
grant select on public.company_settings, public.products to anon, authenticated;
grant select on public.profiles to authenticated;
grant update (full_name, phone, address) on public.profiles to authenticated;
grant insert, select, update on public.products to authenticated;
grant insert, update, delete on public.company_settings to authenticated;
grant select, insert, update, delete on public.carts to authenticated;
grant select, update, delete on public.orders to authenticated;
grant select, update, delete on public.order_items to authenticated;
revoke delete on public.products from public, anon, authenticated;

create or replace function public.delete_product_if_unused(p_product_id text)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  v_image text;
begin
  if not public.is_admin() then
    raise exception 'Only an administrator can delete products.'
      using errcode = '42501';
  end if;

  select image into v_image
  from public.products
  where id = p_product_id
  for update;

  if not found then
    raise exception 'The product does not exist.';
  end if;

  if exists (
    select 1
    from public.order_items
    where product_id = p_product_id
  ) then
    return jsonb_build_object('deleted', false, 'reason', 'order_history');
  end if;

  delete from public.products where id = p_product_id;
  return jsonb_build_object('deleted', true, 'image', v_image);
end;
$$;

revoke all on function public.delete_product_if_unused(text) from public, anon, authenticated;
grant execute on function public.delete_product_if_unused(text) to authenticated;

create or replace function public.place_order(
  p_customer_name text,
  p_customer_email text,
  p_customer_phone text,
  p_delivery_address text,
  p_delivery_method text,
  p_items jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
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
  v_order_id uuid := gen_random_uuid();
  v_order_number text;
  v_created_at timestamptz := now();
  v_order_items jsonb := '[]'::jsonb;
begin
  if v_customer_id is null then
    raise exception 'Sign in before placing an order.';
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
  v_order_number := 'AUR-' || upper(substr(replace(v_order_id::text, '-', ''), 1, 12));

  insert into public.orders (
    id, order_number, customer_id, customer_name, customer_email,
    customer_phone, delivery_address, delivery_method, subtotal,
    delivery_fee, total, currency, currency_symbol, created_at
  ) values (
    v_order_id, v_order_number, v_customer_id, trim(p_customer_name),
    lower(trim(p_customer_email)), trim(p_customer_phone),
    trim(p_delivery_address), p_delivery_method, v_subtotal,
    v_delivery_fee, v_subtotal + v_delivery_fee, v_currency, v_currency_symbol,
    v_created_at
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

    v_order_items := v_order_items || jsonb_build_array(jsonb_build_object(
      'product_id', v_product.id,
      'product_name', v_product.name,
      'product_image', v_product.image,
      'unit_price', v_product.price,
      'size', v_size,
      'quantity', v_quantity,
      'subtotal', v_product.price * v_quantity
    ));

    update public.products
    set inventory = inventory - v_quantity,
        updated_at = now()
    where id = v_product.id;
  end loop;

  return jsonb_build_object(
    'id', v_order_id,
    'order_number', v_order_number,
    'created_at', v_created_at,
    'subtotal', v_subtotal,
    'delivery_fee', v_delivery_fee,
    'total', v_subtotal + v_delivery_fee,
    'currency', v_currency,
    'currency_symbol', v_currency_symbol,
    'items', v_order_items
  );
end;
$$;

revoke all on function public.place_order(text, text, text, text, text, jsonb) from public;
grant execute on function public.place_order(text, text, text, text, text, jsonb)
  to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'company-assets',
  'company-assets',
  true,
  5242880,
  array['image/png','image/jpeg','image/webp']
)
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Company assets are publicly readable" on storage.objects;
create policy "Company assets are publicly readable"
on storage.objects for select to anon, authenticated
using (bucket_id = 'company-assets');

drop policy if exists "Admins upload company assets" on storage.objects;
create policy "Admins upload company assets"
on storage.objects for insert to authenticated
with check (
  bucket_id = 'company-assets'
  and (select public.is_admin())
);

drop policy if exists "Admins update company assets" on storage.objects;
create policy "Admins update company assets"
on storage.objects for update to authenticated
using (
  bucket_id = 'company-assets'
  and (select public.is_admin())
)
with check (
  bucket_id = 'company-assets'
  and (select public.is_admin())
);

drop policy if exists "Admins delete company assets" on storage.objects;
create policy "Admins delete company assets"
on storage.objects for delete to authenticated
using (
  bucket_id = 'company-assets'
  and (select public.is_admin())
);

-- After registering the intended admin account, promote it manually in SQL
-- Editor. Replace the email with the exact account email:
-- update public.profiles set role = 'admin' where email = lower('admin@example.com');
