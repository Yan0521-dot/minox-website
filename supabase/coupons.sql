-- =============================================================================
-- MINOX — coupons (run AFTER schema.sql)
--
-- Supabase → SQL Editor → New query → paste this whole file → Run.
-- Safe to run again.
--
-- Who can use a coupon (audience):
--   new_signup  every new account gets it automatically (e.g. WELCOME20)
--   assigned    only the customers the admin picks (e.g. a VIP or a creator)
--   everyone    anyone who knows the code (e.g. a TikTok live code)
-- Each coupon can be limited to certain shirts, a number of uses per customer
-- (1 = one-time), a total number of uses, dates, a minimum spend and a
-- maximum discount. The discount is worked out in the database at checkout.
-- =============================================================================

create table if not exists public.coupons (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code = upper(code) and code ~ '^[A-Z0-9_-]{3,30}$'),
  description text,
  percent_off integer not null check (percent_off between 1 and 100),
  max_discount_sen integer check (max_discount_sen > 0),       -- cap, e.g. at most RM 30 off
  min_subtotal_sen integer check (min_subtotal_sen >= 0),       -- minimum spend on eligible shirts
  audience text not null default 'everyone' check (audience in ('everyone', 'new_signup', 'assigned')),
  applies_to_all boolean not null default true,                 -- false = only the shirts in coupon_products
  uses_per_user integer not null default 1 check (uses_per_user >= 1),
  max_uses_total integer check (max_uses_total >= 1),
  starts_at timestamptz,
  ends_at timestamptz,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.coupon_products (
  coupon_id uuid not null references public.coupons (id) on delete cascade,
  product_id uuid not null references public.products (id) on delete cascade,
  primary key (coupon_id, product_id)
);

create table if not exists public.coupon_assignments (
  coupon_id uuid not null references public.coupons (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (coupon_id, user_id)
);

create table if not exists public.coupon_redemptions (
  id bigint generated always as identity primary key,
  coupon_id uuid not null references public.coupons (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  order_id uuid not null unique references public.orders (id) on delete cascade,
  discount_sen integer not null,
  created_at timestamptz not null default now()
);
create index if not exists coupon_redemptions_idx on public.coupon_redemptions (coupon_id, user_id);

alter table public.orders add column if not exists coupon_code text;
alter table public.orders add column if not exists discount_sen integer not null default 0;

-- -----------------------------------------------------------------------------
-- New accounts receive every active "new_signup" coupon.
-- -----------------------------------------------------------------------------
create or replace function public.give_signup_coupons()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.coupon_assignments (coupon_id, user_id)
  select c.id, new.id from public.coupons c
   where c.audience = 'new_signup' and c.active and (c.ends_at is null or c.ends_at > now())
  on conflict do nothing;
  return new;
end; $$;

drop trigger if exists profiles_signup_coupons on public.profiles;
create trigger profiles_signup_coupons after insert on public.profiles
  for each row execute function public.give_signup_coupons();

-- A cancelled order gives its coupon back.
create or replace function public.release_coupon()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'cancelled' and old.status is distinct from 'cancelled' then
    delete from public.coupon_redemptions where order_id = new.id;
  end if;
  return new;
end; $$;

drop trigger if exists orders_release_coupon on public.orders;
create trigger orders_release_coupon after update of status on public.orders
  for each row execute function public.release_coupon();

-- -----------------------------------------------------------------------------
-- The discount rules, in one place. lines: [{ product_id, amount_sen }]
-- Returns the discount in sen, or raises a message the customer can read.
-- -----------------------------------------------------------------------------
create or replace function public.coupon_discount(c public.coupons, uid uuid, lines jsonb)
returns integer language plpgsql stable security definer set search_path = '' as $$
declare
  eligible integer;
  used integer;
  d integer;
begin
  if not c.active or (c.starts_at is not null and c.starts_at > now()) then
    raise exception 'This coupon is not active';
  end if;
  if c.ends_at is not null and c.ends_at <= now() then raise exception 'This coupon has expired'; end if;
  if c.audience <> 'everyone' and not exists (
       select 1 from public.coupon_assignments a where a.coupon_id = c.id and a.user_id = uid) then
    raise exception 'This coupon is not available on your account';
  end if;
  select count(*) into used from public.coupon_redemptions r where r.coupon_id = c.id and r.user_id = uid;
  if used >= c.uses_per_user then raise exception 'You have already used this coupon'; end if;
  if c.max_uses_total is not null and (select count(*) from public.coupon_redemptions r where r.coupon_id = c.id) >= c.max_uses_total then
    raise exception 'This coupon has been fully used';
  end if;

  select coalesce(sum((l ->> 'amount_sen')::integer), 0) into eligible
    from jsonb_array_elements(lines) l
   where c.applies_to_all
      or exists (select 1 from public.coupon_products cp where cp.coupon_id = c.id and cp.product_id = (l ->> 'product_id')::uuid);
  if eligible = 0 then raise exception 'This coupon doesn''t apply to the shirts in your bag'; end if;
  if c.min_subtotal_sen is not null and eligible < c.min_subtotal_sen then
    raise exception 'Spend at least RM % on eligible shirts to use this coupon', to_char(c.min_subtotal_sen / 100.0, 'FM999990.00');
  end if;

  d := floor(eligible * c.percent_off / 100.0);
  if c.max_discount_sen is not null then d := least(d, c.max_discount_sen); end if;
  return d;
end; $$;
revoke all on function public.coupon_discount(public.coupons, uuid, jsonb) from public, anon, authenticated;

-- Checkout preview: what would this code take off this bag?
--   items: [{ "variant_id": "...", "qty": 1 }]
create or replace function public.preview_coupon(code text, items jsonb)
returns table (coupon_code text, description text, percent_off integer, discount_sen integer)
language plpgsql security definer set search_path = '' as $$
declare
  c public.coupons;
  lines jsonb;
begin
  if auth.uid() is null then raise exception 'Please log in to use a coupon'; end if;
  select * into c from public.coupons where coupons.code = upper(trim(preview_coupon.code));
  if not found then raise exception 'That coupon code doesn''t exist'; end if;
  select coalesce(jsonb_agg(jsonb_build_object('product_id', p.id, 'amount_sen', p.price_sen * least(greatest((i ->> 'qty')::integer, 0), 20))), '[]')
    into lines
    from jsonb_array_elements(items) i
    join public.product_variants pv on pv.id = (i ->> 'variant_id')::uuid
    join public.products p on p.id = pv.product_id and p.status = 'live';
  return query select c.code, c.description, c.percent_off, public.coupon_discount(c, auth.uid(), lines);
end; $$;

-- The coupons a customer has on their account, with uses left.
create or replace function public.my_coupons()
returns table (code text, description text, percent_off integer, max_discount_sen integer, min_subtotal_sen integer,
               applies_to_all boolean, ends_at timestamptz, uses_left integer)
language sql stable security definer set search_path = '' as $$
  select c.code, c.description, c.percent_off, c.max_discount_sen, c.min_subtotal_sen, c.applies_to_all, c.ends_at,
         c.uses_per_user - (select count(*)::integer from public.coupon_redemptions r where r.coupon_id = c.id and r.user_id = auth.uid())
    from public.coupons c
    join public.coupon_assignments a on a.coupon_id = c.id and a.user_id = auth.uid()
   where c.active and (c.ends_at is null or c.ends_at > now())
     and (c.uses_per_user - (select count(*) from public.coupon_redemptions r where r.coupon_id = c.id and r.user_id = auth.uid())) > 0
   order by c.percent_off desc;
$$;

-- -----------------------------------------------------------------------------
-- Checkout, now with an optional coupon. Replaces the version in schema.sql.
-- -----------------------------------------------------------------------------
drop function if exists public.place_order(jsonb, jsonb, text);

create or replace function public.place_order(items jsonb, shipping jsonb, payment_method text, coupon_code text default null)
returns table (id uuid, order_no bigint, total_sen integer)
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  s public.store_settings;
  c public.coupons;
  it jsonb;
  v record;
  q integer;
  sub integer := 0;
  disc integer := 0;
  ship integer;
  lines jsonb := '[]';
  oid uuid;
  ono bigint;
  st text := trim(coalesce(shipping ->> 'state', ''));
  v_code text := nullif(upper(trim(coalesce(place_order.coupon_code, ''))), '');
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
  if v_code is not null then
    -- Lock the coupon so two orders can't use the last use at the same time.
    select * into c from public.coupons where coupons.code = v_code for update;
    if not found then raise exception 'That coupon code doesn''t exist'; end if;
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
    lines := lines || jsonb_build_object('product_id', v.product_id, 'amount_sen', v.price_sen * q);
  end loop;

  if v_code is not null then
    disc := public.coupon_discount(c, uid, lines);
    insert into public.coupon_redemptions (coupon_id, user_id, order_id, discount_sen) values (c.id, uid, oid, disc);
  end if;

  ship := case when s.free_shipping_over_sen is not null and sub - disc >= s.free_shipping_over_sen then 0
               when st in ('Sabah', 'Sarawak', 'Labuan', 'W.P. Labuan') then s.shipping_east_sen
               else s.shipping_west_sen end;
  update public.orders o set subtotal_sen = sub, discount_sen = disc, coupon_code = v_code,
         shipping_sen = ship, total_sen = sub - disc + ship
   where o.id = oid;

  return query select oid, ono, sub - disc + ship;
end; $$;

revoke all on function public.place_order(jsonb, jsonb, text, text) from public, anon;
revoke all on function public.preview_coupon(text, jsonb) from public, anon;
revoke all on function public.my_coupons() from public, anon;
grant execute on function public.place_order(jsonb, jsonb, text, text) to authenticated;
grant execute on function public.preview_coupon(text, jsonb) to authenticated;
grant execute on function public.my_coupons() to authenticated;

-- -----------------------------------------------------------------------------
-- Security: only admins read or change coupons directly. Customers only see
-- their own coupons through my_coupons() and check codes through preview_coupon().
-- -----------------------------------------------------------------------------
alter table public.coupons            enable row level security;
alter table public.coupon_products    enable row level security;
alter table public.coupon_assignments enable row level security;
alter table public.coupon_redemptions enable row level security;

grant select, insert, update, delete on public.coupons, public.coupon_products, public.coupon_assignments to authenticated;
grant select on public.coupon_redemptions to authenticated;

drop policy if exists "admins manage coupons" on public.coupons;
create policy "admins manage coupons" on public.coupons for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
drop policy if exists "admins manage coupon products" on public.coupon_products;
create policy "admins manage coupon products" on public.coupon_products for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
drop policy if exists "admins manage coupon assignments" on public.coupon_assignments;
create policy "admins manage coupon assignments" on public.coupon_assignments for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
drop policy if exists "admins read redemptions" on public.coupon_redemptions;
create policy "admins read redemptions" on public.coupon_redemptions for select to authenticated
  using (public.is_admin());

-- -----------------------------------------------------------------------------
-- The welcome coupon for new sign-ups: 20% off, one time. Change it in the
-- admin page (Coupons) — percentage, cap, which shirts, or switch it off.
-- -----------------------------------------------------------------------------
insert into public.coupons (code, description, percent_off, audience, uses_per_user)
values ('WELCOME20', 'Welcome to MINOX — 20% off your first order', 20, 'new_signup', 1)
on conflict (code) do nothing;

-- Accounts that already exist (signed up before coupons were added) get it too.
insert into public.coupon_assignments (coupon_id, user_id)
select c.id, p.id from public.coupons c cross join public.profiles p
 where c.code = 'WELCOME20'
on conflict do nothing;
