-- Run in Supabase SQL Editor for an existing AUREA BY BSL project.
-- Product tables, order_items, company-assets, and the admin RLS policies
-- from supabase-schema.sql must already exist.

update storage.buckets
set file_size_limit = 5242880,
    allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp']
where id = 'company-assets';

create index if not exists order_items_product_idx
  on public.order_items (product_id);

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
