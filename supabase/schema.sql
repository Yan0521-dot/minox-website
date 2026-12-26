-- =============================================================================
-- MINOX — database schema for Supabase (Postgres)
--
-- How to use: Supabase dashboard → SQL Editor → New query → paste this whole
-- file → Run. Safe to run again: it only creates what is missing and replaces
-- functions and policies.
--
-- What it sets up
--   profiles          one row per account (name, phone, role customer/admin)
--   admin_emails      emails that become admin when they sign up
--   store_settings    shop open/closed switch and shipping prices
--   collections       e.g. "Drop 001 — The Doodle", "Essentials"
--   products          a shirt in one colour: name, price, photos, status
--   product_variants  sizes of a product, each with its own stock count
--   orders            an order, its shipping address, payment and tracking
--   order_items       what was bought (a copy of name, size and price)
--   order_events      the order's tracking timeline
--   place_order()     the only way an order is created: checks stock and prices
--   cancel_order()    a customer cancels an order that is not paid yet
--   storage bucket    "product-images" for shirt photos
--
-- Security: Row Level Security is on for every table. Customers see only
-- their own profile and orders. Only admins can add products or change orders.
-- Prices and stock are checked in the database, never trusted from the browser.
-- =============================================================================

create extension if not exists pgcrypto;

-- -----------------------------------------------------------------------------
-- Tables
-- -----------------------------------------------------------------------------

create table if not exists public.admin_emails (
  email text primary key check (email = lower(email)),
  added_at timestamptz not null default now()
);

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null,
  full_name text,
  phone text,
  role text not null default 'customer' check (role in ('customer', 'admin')),
  created_at timestamptz not null default now()
);

create table if not exists public.store_settings (
  id boolean primary key default true check (id),
  shop_open boolean not null default false,
  shipping_west_sen integer not null default 800 check (shipping_west_sen >= 0),   -- Peninsular Malaysia
  shipping_east_sen integer not null default 1500 check (shipping_east_sen >= 0),  -- Sabah, Sarawak, Labuan
  free_shipping_over_sen integer check (free_shipping_over_sen >= 0),             -- null = never free
  updated_at timestamptz not null default now()
);
insert into public.store_settings (id) values (true) on conflict do nothing;

create table if not exists public.collections (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique,
  description text,
  sort integer not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique,
  colour text,
  description text,
  collection_id uuid references public.collections (id) on delete set null,
  price_sen integer not null check (price_sen >= 0),            -- RM 1.00 = 100 sen
  compare_at_sen integer check (compare_at_sen >= 0),           -- old price, shown crossed out
  image_urls text[] not null default '{}',
  status text not null default 'draft' check (status in ('draft', 'live', 'archived')),
  sort integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.product_variants (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products (id) on delete cascade,
  size text not null,
  stock integer not null default 0 check (stock >= 0),
  sku text,
  sort integer not null default 0,
  unique (product_id, size)
);

create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  order_no bigint generated always as identity (start with 1001) unique,
  user_id uuid not null references auth.users (id) on delete restrict,
  email text not null,
  status text not null default 'pending_payment'
    check (status in ('pending_payment', 'paid', 'packing', 'shipped', 'delivered', 'cancelled')),
  payment_method text not null,
  payment_status text not null default 'unpaid' check (payment_status in ('unpaid', 'paid', 'refunded', 'failed')),
  payment_ref text,
  subtotal_sen integer not null,
  shipping_sen integer not null,
  total_sen integer not null,
  ship_name text not null,
  ship_phone text not null,
  ship_line1 text not null,
  ship_line2 text,
  ship_city text not null,
  ship_postcode text not null,
  ship_state text not null,
  ship_country text not null default 'Malaysia',
  customer_note text,
  courier text,
  tracking_no text,
  admin_note text,
  stock_restored boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists orders_user_idx on public.orders (user_id, created_at desc);
create index if not exists orders_status_idx on public.orders (status, created_at desc);

create table if not exists public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id) on delete cascade,
  product_id uuid references public.products (id) on delete set null,
  variant_id uuid references public.product_variants (id) on delete set null,
  product_name text not null,
  colour text,
  size text not null,
  unit_price_sen integer not null,
  qty integer not null check (qty > 0)
);
create index if not exists order_items_order_idx on public.order_items (order_id);

create table if not exists public.order_events (
  id bigint generated always as identity primary key,
  order_id uuid not null references public.orders (id) on delete cascade,
  status text not null,
  note text,
  created_at timestamptz not null default now()
);
create index if not exists order_events_order_idx on public.order_events (order_id, created_at);

-- -----------------------------------------------------------------------------
-- Helpers
-- -----------------------------------------------------------------------------

-- true when the signed-in user is an admin whose email is confirmed.
create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.profiles p join auth.users u on u.id = p.id
    where p.id = auth.uid() and p.role = 'admin' and u.email_confirmed_at is not null
  );
$$;

create or replace function public.touch_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin new.updated_at := now(); return new; end; $$;

drop trigger if exists products_touch on public.products;
create trigger products_touch before update on public.products
  for each row execute function public.touch_updated_at();
drop trigger if exists orders_touch on public.orders;
create trigger orders_touch before update on public.orders
  for each row execute function public.touch_updated_at();
drop trigger if exists settings_touch on public.store_settings;
create trigger settings_touch before update on public.store_settings
  for each row execute function public.touch_updated_at();

-- A new sign-up gets a profile. Emails listed in admin_emails become admin.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, email, full_name, role)
  values (
    new.id, lower(new.email), nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''),
    case when exists (select 1 from public.admin_emails a where a.email = lower(new.email)) then 'admin' else 'customer' end
  )
  on conflict (id) do nothing;
  return new;
end; $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- Only admins may change someone's role or email.
create or replace function public.guard_profile()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if (new.role is distinct from old.role or new.email is distinct from old.email or new.id is distinct from old.id)
     and not public.is_admin() and auth.uid() is not null then
    raise exception 'Only an admin can change roles';
  end if;
  return new;
end; $$;

drop trigger if exists profiles_guard on public.profiles;
create trigger profiles_guard before update on public.profiles
  for each row execute function public.guard_profile();

-- Adding an email to admin_emails promotes that account if it already exists;
-- removing it turns the account back into a customer.
create or replace function public.sync_admin_email()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    update public.profiles set role = 'admin' where email = new.email;
    return new;
  end if;
  update public.profiles set role = 'customer' where email = old.email;
  return old;
end; $$;

drop trigger if exists admin_emails_sync on public.admin_emails;
create trigger admin_emails_sync after insert or delete on public.admin_emails
  for each row execute function public.sync_admin_email();

-- Every status change is written to the timeline. A cancelled order gives its stock back once.
create or replace function public.order_status_changed()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    insert into public.order_events (order_id, status, note) values (new.id, new.status, 'Order placed');
    return new;
  end if;
  if new.status is distinct from old.status then
    insert into public.order_events (order_id, status, note)
    values (new.id, new.status, case when new.status = 'shipped' and new.tracking_no is not null
                                     then coalesce(new.courier || ' ', '') || new.tracking_no end);
    if new.status = 'cancelled' and not old.stock_restored then
      update public.product_variants v set stock = v.stock + i.qty
        from public.order_items i where i.order_id = new.id and i.variant_id = v.id;
      update public.orders set stock_restored = true where id = new.id;
    end if;
  end if;
  return new;
end; $$;

-- A cancelled order stays cancelled (its stock has already been given back).
create or replace function public.guard_order()
returns trigger language plpgsql set search_path = '' as $$
begin
  if old.status = 'cancelled' and new.status <> 'cancelled' then
    raise exception 'A cancelled order cannot be reopened. Ask the customer to order again.';
  end if;
  return new;
end; $$;

drop trigger if exists orders_guard on public.orders;
create trigger orders_guard before update of status on public.orders
  for each row execute function public.guard_order();

drop trigger if exists orders_status_ins on public.orders;
create trigger orders_status_ins after insert on public.orders
  for each row execute function public.order_status_changed();
drop trigger if exists orders_status_upd on public.orders;
create trigger orders_status_upd after update of status on public.orders
  for each row execute function public.order_status_changed();

-- -----------------------------------------------------------------------------
-- Checkout: the browser sends only what was picked; the database checks
-- stock, uses its own prices, takes the stock and creates the order.
--   items:    [{ "variant_id": "...", "qty": 2 }, ...]
--   shipping: { "name", "phone", "line1", "line2", "city", "postcode", "state", "note" }
-- -----------------------------------------------------------------------------
create or replace function public.place_order(items jsonb, shipping jsonb, payment_method text)
returns table (id uuid, order_no bigint, total_sen integer)
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  s public.store_settings;
  it jsonb;
  v record;
  q integer;
  sub integer := 0;
  ship integer;
  east boolean;
  oid uuid;
  ono bigint;
  st text := trim(coalesce(shipping ->> 'state', ''));
begin
  if uid is null then raise exception 'Please log in to place an order'; end if;
  select * into s from public.store_settings where store_settings.id;
  if not s.shop_open then raise exception 'The shop is not open yet'; end if;
  if jsonb_typeof(items) <> 'array' or jsonb_array_length(items) = 0 then raise exception 'Your bag is empty'; end if;
  if jsonb_array_length(items) > 30 then raise exception 'Too many items in one order'; end if;
  if payment_method not in ('fpx', 'tng', 'duitnow', 'card') then raise exception 'Choose a payment method'; end if;
  if coalesce(trim(shipping ->> 'name'), '') = '' or coalesce(trim(shipping ->> 'phone'), '') = ''
     or coalesce(trim(shipping ->> 'line1'), '') = '' or coalesce(trim(shipping ->> 'city'), '') = ''
     or coalesce(trim(shipping ->> 'postcode'), '') !~ '^[0-9]{5}$' or st = '' then
    raise exception 'Please fill in the full delivery address';
  end if;

  insert into public.orders (user_id, email, payment_method, subtotal_sen, shipping_sen, total_sen,
    ship_name, ship_phone, ship_line1, ship_line2, ship_city, ship_postcode, ship_state, customer_note)
  values (uid, (select u.email from auth.users u where u.id = uid), payment_method, 0, 0, 0,
    trim(shipping ->> 'name'), trim(shipping ->> 'phone'), trim(shipping ->> 'line1'),
    nullif(trim(coalesce(shipping ->> 'line2', '')), ''), trim(shipping ->> 'city'),
    trim(shipping ->> 'postcode'), st, nullif(trim(coalesce(shipping ->> 'note', '')), ''))
  returning orders.id, orders.order_no into oid, ono;

  for it in select * from jsonb_array_elements(items) loop
    q := (it ->> 'qty')::integer;
    if q is null or q < 1 or q > 20 then raise exception 'Quantity must be between 1 and 20'; end if;
    select pv.id, pv.size, pv.stock, p.id as product_id, p.name, p.colour, p.price_sen, p.status
      into v
      from public.product_variants pv join public.products p on p.id = pv.product_id
      where pv.id = (it ->> 'variant_id')::uuid
      for update of pv;
    if not found or v.status <> 'live' then raise exception 'An item in your bag is no longer available'; end if;
    if v.stock < q then
      raise exception '% (%) has only % left', v.name, v.size, v.stock;
    end if;
    update public.product_variants set stock = stock - q where product_variants.id = v.id;
    insert into public.order_items (order_id, product_id, variant_id, product_name, colour, size, unit_price_sen, qty)
    values (oid, v.product_id, v.id, v.name, v.colour, v.size, v.price_sen, q);
    sub := sub + v.price_sen * q;
  end loop;

  east := st in ('Sabah', 'Sarawak', 'Labuan', 'W.P. Labuan');
  ship := case when s.free_shipping_over_sen is not null and sub >= s.free_shipping_over_sen then 0
               when east then s.shipping_east_sen else s.shipping_west_sen end;
  update public.orders o set subtotal_sen = sub, shipping_sen = ship, total_sen = sub + ship where o.id = oid;

  return query select oid, ono, sub + ship;
end; $$;

-- A customer can cancel their own order while it is still unpaid.
create or replace function public.cancel_order(order_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.orders o set status = 'cancelled'
   where o.id = order_id and o.user_id = auth.uid() and o.status = 'pending_payment';
  if not found then raise exception 'This order can no longer be cancelled'; end if;
end; $$;

revoke all on function public.place_order(jsonb, jsonb, text) from public, anon;
revoke all on function public.cancel_order(uuid) from public, anon;
grant execute on function public.place_order(jsonb, jsonb, text) to authenticated;
grant execute on function public.cancel_order(uuid) to authenticated;
grant execute on function public.is_admin() to anon, authenticated;

-- -----------------------------------------------------------------------------
-- Row Level Security
-- -----------------------------------------------------------------------------

alter table public.admin_emails     enable row level security;
alter table public.profiles         enable row level security;
alter table public.store_settings   enable row level security;
alter table public.collections      enable row level security;
alter table public.products         enable row level security;
alter table public.product_variants enable row level security;
alter table public.orders           enable row level security;
alter table public.order_items      enable row level security;
alter table public.order_events     enable row level security;

grant usage on schema public to anon, authenticated;
grant select on public.store_settings, public.collections, public.products, public.product_variants to anon, authenticated;
grant select, insert, update, delete on public.admin_emails, public.collections, public.products, public.product_variants to authenticated;
grant select, update on public.profiles, public.store_settings, public.orders to authenticated;
grant select on public.order_items, public.order_events to authenticated;
grant insert on public.order_events to authenticated;

-- admin_emails
drop policy if exists "admins manage admin emails" on public.admin_emails;
create policy "admins manage admin emails" on public.admin_emails for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- profiles
drop policy if exists "read own profile or admin" on public.profiles;
create policy "read own profile or admin" on public.profiles for select to authenticated
  using (id = auth.uid() or public.is_admin());
drop policy if exists "update own profile or admin" on public.profiles;
create policy "update own profile or admin" on public.profiles for update to authenticated
  using (id = auth.uid() or public.is_admin()) with check (id = auth.uid() or public.is_admin());

-- store settings
drop policy if exists "anyone reads settings" on public.store_settings;
create policy "anyone reads settings" on public.store_settings for select using (true);
drop policy if exists "admins update settings" on public.store_settings;
create policy "admins update settings" on public.store_settings for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- collections
drop policy if exists "anyone reads collections" on public.collections;
create policy "anyone reads collections" on public.collections for select using (true);
drop policy if exists "admins write collections" on public.collections;
create policy "admins write collections" on public.collections for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- products: everyone sees live products, admins see everything
drop policy if exists "read live products" on public.products;
create policy "read live products" on public.products for select
  using (status = 'live' or public.is_admin());
drop policy if exists "admins write products" on public.products;
create policy "admins write products" on public.products for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

drop policy if exists "read variants of visible products" on public.product_variants;
create policy "read variants of visible products" on public.product_variants for select
  using (exists (select 1 from public.products p where p.id = product_id and (p.status = 'live' or public.is_admin())));
drop policy if exists "admins write variants" on public.product_variants;
create policy "admins write variants" on public.product_variants for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- orders: customers read their own; only admins change them (customers cancel through cancel_order)
drop policy if exists "read own orders or admin" on public.orders;
create policy "read own orders or admin" on public.orders for select to authenticated
  using (user_id = auth.uid() or public.is_admin());
drop policy if exists "admins update orders" on public.orders;
create policy "admins update orders" on public.orders for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

drop policy if exists "read items of own orders or admin" on public.order_items;
create policy "read items of own orders or admin" on public.order_items for select to authenticated
  using (exists (select 1 from public.orders o where o.id = order_id and (o.user_id = auth.uid() or public.is_admin())));

drop policy if exists "read events of own orders or admin" on public.order_events;
create policy "read events of own orders or admin" on public.order_events for select to authenticated
  using (exists (select 1 from public.orders o where o.id = order_id and (o.user_id = auth.uid() or public.is_admin())));
drop policy if exists "admins add events" on public.order_events;
create policy "admins add events" on public.order_events for insert to authenticated
  with check (public.is_admin());

-- -----------------------------------------------------------------------------
-- Photos: public bucket "product-images", only admins upload or delete
-- -----------------------------------------------------------------------------
insert into storage.buckets (id, name, public) values ('product-images', 'product-images', true)
  on conflict (id) do update set public = true;

drop policy if exists "admins upload product images" on storage.objects;
create policy "admins upload product images" on storage.objects for insert to authenticated
  with check (bucket_id = 'product-images' and public.is_admin());
drop policy if exists "admins change product images" on storage.objects;
create policy "admins change product images" on storage.objects for update to authenticated
  using (bucket_id = 'product-images' and public.is_admin());
drop policy if exists "admins delete product images" on storage.objects;
create policy "admins delete product images" on storage.objects for delete to authenticated
  using (bucket_id = 'product-images' and public.is_admin());

-- -----------------------------------------------------------------------------
-- The admin account: whoever signs up with this email becomes admin.
-- To add another admin later, add their email in the admin page (Settings),
-- or run:  insert into public.admin_emails values ('someone@example.com');
-- -----------------------------------------------------------------------------
insert into public.admin_emails (email) values ('minox.co.contact@gmail.com') on conflict do nothing;

-- If that account already signed up before this script ran, promote it now.
update public.profiles set role = 'admin'
 where email in (select email from public.admin_emails) and role <> 'admin';
