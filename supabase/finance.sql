-- =============================================================================
-- MINOX — finance: cost prices, collaborators, collaborator statements
-- Run AFTER schema.sql (and coupons.sql). Safe to run again.
--
-- Supabase → SQL Editor → New query → paste this whole file → Run.
--
-- What counts as a sale everywhere (admin reports and collaborator pages):
--   an order with payment marked "paid" that is not cancelled.
-- A coupon discount is spread over the items of its order by price.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Cost price per shirt. Kept in its own admin-only table: the products table
-- is readable by every visitor, and cost prices must stay private.
-- -----------------------------------------------------------------------------
create table if not exists public.product_costs (
  product_id uuid primary key references public.products (id) on delete cascade,
  cost_sen integer not null check (cost_sen >= 0),
  updated_at timestamptz not null default now()
);
alter table public.product_costs enable row level security;
grant select, insert, update, delete on public.product_costs to authenticated;
drop policy if exists "admins manage costs" on public.product_costs;
create policy "admins manage costs" on public.product_costs for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- -----------------------------------------------------------------------------
-- Each order line remembers the collection the shirt was in when it was sold,
-- so reports stay right if a shirt later moves collection or is deleted.
-- -----------------------------------------------------------------------------
alter table public.order_items add column if not exists collection_id uuid references public.collections (id) on delete set null;

create or replace function public.order_item_collection()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.collection_id is null and new.product_id is not null then
    select p.collection_id into new.collection_id from public.products p where p.id = new.product_id;
  end if;
  return new;
end; $$;

drop trigger if exists order_items_collection on public.order_items;
create trigger order_items_collection before insert on public.order_items
  for each row execute function public.order_item_collection();

-- Fill in lines sold before this file was run.
update public.order_items oi set collection_id = p.collection_id
  from public.products p
 where oi.product_id = p.id and oi.collection_id is null and p.collection_id is not null;

-- -----------------------------------------------------------------------------
-- Production cost of each sold line, saved when the order is placed, so
-- changing a cost price later doesn't change past statements. In its own
-- admin-only table: customers can read their order_items, not this.
-- -----------------------------------------------------------------------------
create table if not exists public.order_item_costs (
  order_item_id uuid primary key references public.order_items (id) on delete cascade,
  unit_cost_sen integer not null check (unit_cost_sen >= 0)
);
alter table public.order_item_costs enable row level security;
grant select, insert, update, delete on public.order_item_costs to authenticated;
drop policy if exists "admins manage item costs" on public.order_item_costs;
create policy "admins manage item costs" on public.order_item_costs for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

create or replace function public.order_item_cost()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.order_item_costs (order_item_id, unit_cost_sen)
  select new.id, c.cost_sen from public.product_costs c where c.product_id = new.product_id
  on conflict (order_item_id) do nothing;
  return new;
end; $$;

drop trigger if exists order_items_cost on public.order_items;
create trigger order_items_cost after insert on public.order_items
  for each row execute function public.order_item_cost();

-- -----------------------------------------------------------------------------
-- Collaborators: a partner (NGO, artist, brand) linked to one or more
-- collections, with the share of sales they receive. They log in with a normal
-- MINOX account using the email below and see only their own collections'
-- sales: no customer names, emails or addresses.
-- -----------------------------------------------------------------------------
create table if not exists public.collaborators (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 1 and 120),
  email text not null unique check (email = lower(email) and email like '%@%'),
  share_percent numeric(5, 2) not null default 0 check (share_percent between 0 and 100),
  note text,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

-- share_percent = the collaborator's part; MINOX keeps the rest.
-- share_basis 'profit': split (net sales - production cost); 'sales': split net sales.
alter table public.collaborators add column if not exists share_basis text not null default 'profit';
alter table public.collaborators drop constraint if exists collaborators_share_basis_check;
alter table public.collaborators add constraint collaborators_share_basis_check check (share_basis in ('profit', 'sales'));

create table if not exists public.collaborator_collections (
  collaborator_id uuid not null references public.collaborators (id) on delete cascade,
  collection_id uuid not null references public.collections (id) on delete cascade,
  primary key (collaborator_id, collection_id)
);

-- The collaborator row for the logged-in user (email confirmed), if any.
create or replace function public.my_collaborator_id()
returns uuid language sql stable security definer set search_path = '' as $$
  select c.id from public.collaborators c
    join auth.users u on lower(u.email) = c.email
   where u.id = auth.uid() and u.email_confirmed_at is not null and c.active
   limit 1;
$$;

create or replace function public.is_collaborator()
returns boolean language sql stable security definer set search_path = '' as $$
  select public.my_collaborator_id() is not null;
$$;

alter table public.collaborators enable row level security;
alter table public.collaborator_collections enable row level security;
grant select, insert, update, delete on public.collaborators, public.collaborator_collections to authenticated;

drop policy if exists "admins manage collaborators" on public.collaborators;
create policy "admins manage collaborators" on public.collaborators for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
drop policy if exists "collaborator reads self" on public.collaborators;
create policy "collaborator reads self" on public.collaborators for select to authenticated
  using (id = public.my_collaborator_id());

drop policy if exists "admins manage collaborator collections" on public.collaborator_collections;
create policy "admins manage collaborator collections" on public.collaborator_collections for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
drop policy if exists "collaborator reads own collections" on public.collaborator_collections;
create policy "collaborator reads own collections" on public.collaborator_collections for select to authenticated
  using (collaborator_id = public.my_collaborator_id());

-- -----------------------------------------------------------------------------
-- Statement for one collaborator over a period: their details, their
-- collections, and one line per item sold (order number and date only).
-- -----------------------------------------------------------------------------
create or replace function public.collab_statement_for(cid uuid, date_from timestamptz, date_to timestamptz)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'collaborator', (select jsonb_build_object('id', c.id, 'name', c.name, 'share_percent', c.share_percent, 'share_basis', c.share_basis) from public.collaborators c where c.id = cid),
    'collections', coalesce((
      select jsonb_agg(jsonb_build_object('id', co.id, 'name', co.name) order by co.sort, co.name)
        from public.collaborator_collections cc join public.collections co on co.id = cc.collection_id
       where cc.collaborator_id = cid), '[]'::jsonb),
    'lines', coalesce((
      select jsonb_agg(jsonb_build_object(
               'order_no', o.order_no, 'date', o.created_at, 'collection_id', oi.collection_id,
               'product', oi.product_name, 'colour', oi.colour, 'size', oi.size, 'qty', oi.qty,
               'gross_sen', oi.unit_price_sen * oi.qty,
               'discount_sen', case when o.subtotal_sen > 0 then round(o.discount_sen::numeric * oi.unit_price_sen * oi.qty / o.subtotal_sen)::int else 0 end,
               -- cost when sold; else today's cost price; null = not set yet
               'cost_sen', coalesce(ic.unit_cost_sen, pc.cost_sen) * oi.qty)
             order by o.created_at, o.order_no)
        from public.order_items oi
        join public.orders o on o.id = oi.order_id
        left join public.order_item_costs ic on ic.order_item_id = oi.id
        left join public.product_costs pc on pc.product_id = oi.product_id
       where oi.collection_id in (select collection_id from public.collaborator_collections where collaborator_id = cid)
         and o.payment_status = 'paid' and o.status <> 'cancelled'
         and o.created_at >= date_from and o.created_at < date_to), '[]'::jsonb)
  );
$$;
revoke all on function public.collab_statement_for(uuid, timestamptz, timestamptz) from public, anon, authenticated;

-- For the logged-in collaborator.
create or replace function public.my_collab_statement(date_from timestamptz, date_to timestamptz)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare cid uuid := public.my_collaborator_id();
begin
  if cid is null then raise exception 'This account is not a MINOX collaborator'; end if;
  return public.collab_statement_for(cid, date_from, date_to);
end; $$;

-- For the admin, about any collaborator.
create or replace function public.collab_statement(cid uuid, date_from timestamptz, date_to timestamptz)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Only the MINOX admin can see this'; end if;
  return public.collab_statement_for(cid, date_from, date_to);
end; $$;

revoke all on function public.my_collaborator_id() from public, anon;
revoke all on function public.is_collaborator() from public, anon;
revoke all on function public.my_collab_statement(timestamptz, timestamptz) from public, anon;
revoke all on function public.collab_statement(uuid, timestamptz, timestamptz) from public, anon;
grant execute on function public.my_collaborator_id() to authenticated;
grant execute on function public.is_collaborator() to authenticated;
grant execute on function public.my_collab_statement(timestamptz, timestamptz) to authenticated;
grant execute on function public.collab_statement(uuid, timestamptz, timestamptz) to authenticated;
