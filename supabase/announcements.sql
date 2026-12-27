-- =============================================================================
-- MINOX — announcements ("blasts") to customers who opted in
-- Run AFTER schema.sql (and coupons.sql). Safe to run again.
--
-- Supabase → SQL Editor → New query → paste this whole file → Run.
--
-- Customers choose to get emails (sign-up checkbox, "Notify me", or My details).
-- The admin page writes an announcement; the send-blast Edge Function
-- (supabase/functions/send-blast) emails it through the shop's Gmail.
-- Every email has a one-click unsubscribe link.
-- =============================================================================

alter table public.profiles add column if not exists news_opt_in boolean not null default false;
alter table public.profiles add column if not exists news_opt_in_at timestamptz;
alter table public.profiles add column if not exists unsub_token uuid not null default gen_random_uuid();
create unique index if not exists profiles_unsub_token_idx on public.profiles (unsub_token);

-- Record when someone opts in (useful proof of consent under the PDPA).
create or replace function public.stamp_news_opt_in()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.news_opt_in and (tg_op = 'INSERT' or not old.news_opt_in) then
    new.news_opt_in_at := now();
  end if;
  return new;
end; $$;

drop trigger if exists profiles_news_opt_in on public.profiles;
create trigger profiles_news_opt_in before insert or update of news_opt_in on public.profiles
  for each row execute function public.stamp_news_opt_in();

-- New sign-ups: also save the "email me announcements" choice from the sign-up form.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, email, full_name, role, news_opt_in)
  values (
    new.id, lower(new.email), nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''),
    case when exists (select 1 from public.admin_emails a where a.email = lower(new.email)) then 'admin' else 'customer' end,
    coalesce((new.raw_user_meta_data ->> 'news_opt_in')::boolean, false)
  )
  on conflict (id) do nothing;
  return new;
end; $$;

-- One-click unsubscribe from the link in each email. Works without logging in.
create or replace function public.unsubscribe(token uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  update public.profiles set news_opt_in = false where unsub_token = token;
  return found;
end; $$;
revoke all on function public.unsubscribe(uuid) from public;
grant execute on function public.unsubscribe(uuid) to anon, authenticated;

-- -----------------------------------------------------------------------------
-- Announcements written in the admin page.
-- -----------------------------------------------------------------------------
create table if not exists public.announcements (
  id uuid primary key default gen_random_uuid(),
  subject text not null check (length(trim(subject)) between 1 and 150),
  body text not null check (length(trim(body)) between 1 and 5000),
  link_url text check (link_url is null or link_url ~ '^https?://'),
  link_label text,
  status text not null default 'draft' check (status in ('draft', 'sending', 'sent', 'failed')),
  recipients integer not null default 0,
  sent integer not null default 0,
  error text,
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  sent_at timestamptz
);

alter table public.announcements enable row level security;
grant select, insert, update, delete on public.announcements to authenticated;
drop policy if exists "admins manage announcements" on public.announcements;
create policy "admins manage announcements" on public.announcements for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- -----------------------------------------------------------------------------
-- Pop-up on the website for logged-in customers.
-- in_app_from: when the pop-up started (null = email only / pop-up removed).
-- Customers read it only through latest_announcement(), which returns the
-- public fields (never the error log or who sent it).
-- -----------------------------------------------------------------------------
alter table public.announcements add column if not exists in_app_from timestamptz;

create or replace function public.latest_announcement()
returns table (id uuid, subject text, body text, link_url text, link_label text, published_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select a.id, a.subject, a.body, a.link_url, a.link_label, a.in_app_from
    from public.announcements a
   where a.in_app_from is not null
     and a.in_app_from > now() - interval '30 days'
     and a.status <> 'draft'
   order by a.in_app_from desc
   limit 1;
$$;
revoke all on function public.latest_announcement() from public, anon;
grant execute on function public.latest_announcement() to authenticated;
