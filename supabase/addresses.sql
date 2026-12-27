-- =============================================================================
-- MINOX — home address in My details, copied onto every order
-- Run AFTER schema.sql. Safe to run again.
--
-- Supabase → SQL Editor → New query → paste this whole file → Run.
--
-- Customers save their home address in My details. When they place an order,
-- the database copies that address onto the order (home_address), so the
-- admin page shows it next to the delivery address — exactly as it was when
-- the order was placed, even if they change it later.
-- =============================================================================

alter table public.profiles add column if not exists home_line1 text;
alter table public.profiles add column if not exists home_line2 text;
alter table public.profiles add column if not exists home_city text;
alter table public.profiles add column if not exists home_postcode text;
alter table public.profiles add column if not exists home_state text;

do $$ begin
  alter table public.profiles add constraint profiles_home_postcode_check
    check (home_postcode is null or home_postcode ~ '^[0-9]{5}$');
exception when duplicate_object then null; end $$;

alter table public.orders add column if not exists home_address text;

-- Copy the customer's saved home address onto a new order.
create or replace function public.order_home_address()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  p public.profiles;
begin
  select * into p from public.profiles where id = new.user_id;
  if found and coalesce(trim(p.home_line1), '') <> '' then
    new.home_address := concat_ws(E'\n',
      p.home_line1,
      nullif(trim(coalesce(p.home_line2, '')), ''),
      trim(concat_ws(' ', p.home_postcode, p.home_city)),
      p.home_state);
  end if;
  return new;
end; $$;

drop trigger if exists orders_home_address on public.orders;
create trigger orders_home_address before insert on public.orders
  for each row execute function public.order_home_address();
