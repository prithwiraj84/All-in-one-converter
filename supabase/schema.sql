-- ============================================================================
-- All in one converter — Supabase / PostgreSQL schema
-- Run in the Supabase SQL editor (or via `supabase db push`).
-- Includes tables, row-level security, and a trigger that provisions a
-- profile row whenever a new auth user signs up.
-- ============================================================================

-- ── Enums ──────────────────────────────────────────────────────────────────
do $$ begin
  create type subscription_plan as enum ('free', 'pro', 'business');
exception when duplicate_object then null; end $$;

do $$ begin
  create type file_status as enum ('uploaded', 'processing', 'ready', 'failed', 'deleted');
exception when duplicate_object then null; end $$;

do $$ begin
  create type conversion_status as enum ('queued', 'processing', 'completed', 'failed');
exception when duplicate_object then null; end $$;

do $$ begin
  create type subscription_status as enum ('active', 'canceled', 'trialing', 'past_due');
exception when duplicate_object then null; end $$;

-- ── profiles ───────────────────────────────────────────────────────────────
-- 1:1 with auth.users. Stores public-facing user info + current plan.
create table if not exists public.profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  email       text not null,
  name        text,
  avatar_url  text,
  plan        subscription_plan not null default 'free',
  pro_until   timestamptz,                 -- when a paid plan lapses back to free
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- For existing databases, add the columns if they aren't there yet:
alter table public.profiles add column if not exists pro_until timestamptz;
-- When we last emailed this user a renewal reminder (cleared on each grant).
alter table public.profiles add column if not exists renewal_reminded_at timestamptz;
-- When the one-time welcome email was sent (null = not welcomed yet).
alter table public.profiles add column if not exists welcomed_at timestamptz;

-- ── files ──────────────────────────────────────────────────────────────────
create table if not exists public.files (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references auth.users (id) on delete cascade,
  filename      text not null,
  size          bigint not null default 0,
  type          text,                       -- MIME type
  status        file_status not null default 'uploaded',
  storage_path  text,
  created_at    timestamptz not null default now(),
  expires_at    timestamptz
);
create index if not exists files_user_id_idx on public.files (user_id, created_at desc);
-- Shared team workspace: tag each output file with the team + the converter used.
alter table public.files add column if not exists team_id uuid;
alter table public.files add column if not exists tool text;
create index if not exists files_team_id_idx on public.files (team_id, created_at desc);

-- ── conversions ────────────────────────────────────────────────────────────
create table if not exists public.conversions (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references auth.users (id) on delete cascade,
  tool          text not null,              -- tool slug, e.g. 'merge-pdf'
  source_file   text,
  output_file   text,
  status        conversion_status not null default 'queued',
  error         text,
  created_at    timestamptz not null default now(),
  completed_at  timestamptz
);
create index if not exists conversions_user_id_idx on public.conversions (user_id, created_at desc);
-- Tag conversions to a team so members can see shared activity (optional).
alter table public.conversions add column if not exists team_id uuid;

-- ── subscriptions ──────────────────────────────────────────────────────────
create table if not exists public.subscriptions (
  id                  uuid primary key default gen_random_uuid(),
  user_id             uuid not null references auth.users (id) on delete cascade,
  plan                subscription_plan not null default 'free',
  status              subscription_status not null default 'active',
  current_period_end  timestamptz,
  created_at          timestamptz not null default now()
);
create unique index if not exists subscriptions_user_id_idx on public.subscriptions (user_id);

-- ── payments ───────────────────────────────────────────────────────────────
-- Ledger of captured Razorpay payments, written by the backend (service role).
-- The primary key on the payment id makes fulfilment idempotent: the checkout
-- callback and the webhook never grant the same payment twice.
create table if not exists public.payments (
  id          text primary key,              -- Razorpay payment id (pay_…)
  order_id    text not null,
  user_id     uuid references auth.users (id) on delete set null,  -- kept if the account is deleted
  plan        subscription_plan not null,
  amount      integer not null,              -- smallest currency unit (paise)
  currency    text not null,
  created_at  timestamptz not null default now()
);
create index if not exists payments_user_id_idx on public.payments (user_id, created_at desc);

-- ── updated_at trigger for profiles ────────────────────────────────────────
create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end; $$;

drop trigger if exists profiles_set_updated_at on public.profiles;
create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

-- ── Auto-provision profile on signup ───────────────────────────────────────
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email, name, avatar_url)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name'),
    new.raw_user_meta_data ->> 'avatar_url'
  )
  on conflict (id) do nothing;

  insert into public.subscriptions (user_id, plan, status)
  values (new.id, 'free', 'active')
  on conflict (user_id) do nothing;

  return new;
end; $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ── Row Level Security ──────────────────────────────────────────────────────
alter table public.profiles      enable row level security;
alter table public.files         enable row level security;
alter table public.conversions   enable row level security;
alter table public.subscriptions enable row level security;

-- profiles: a user can read/update only their own profile
drop policy if exists "profiles_select_own" on public.profiles;
create policy "profiles_select_own" on public.profiles
  for select using (auth.uid() = id);
drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own" on public.profiles
  for update using (auth.uid() = id);
-- Users may edit only their display fields. plan / pro_until and the reminder /
-- welcome timestamps are written by the backend (service role) only — otherwise
-- anyone could grant themselves a paid plan from the browser.
revoke update on public.profiles from anon, authenticated;
grant update (name, avatar_url) on public.profiles to authenticated;

-- files
drop policy if exists "files_select_own" on public.files;
create policy "files_select_own" on public.files for select using (auth.uid() = user_id);
drop policy if exists "files_insert_own" on public.files;
create policy "files_insert_own" on public.files for insert with check (auth.uid() = user_id);
drop policy if exists "files_modify_own" on public.files;
create policy "files_modify_own" on public.files for update using (auth.uid() = user_id);
drop policy if exists "files_delete_own" on public.files;
create policy "files_delete_own" on public.files for delete using (auth.uid() = user_id);

-- conversions
drop policy if exists "conversions_select_own" on public.conversions;
create policy "conversions_select_own" on public.conversions for select using (auth.uid() = user_id);
drop policy if exists "conversions_insert_own" on public.conversions;
create policy "conversions_insert_own" on public.conversions for insert with check (auth.uid() = user_id);
drop policy if exists "conversions_update_own" on public.conversions;
create policy "conversions_update_own" on public.conversions for update using (auth.uid() = user_id);

-- subscriptions (read-only to the user; writes happen via service role)
drop policy if exists "subscriptions_select_own" on public.subscriptions;
create policy "subscriptions_select_own" on public.subscriptions for select using (auth.uid() = user_id);

-- payments (read-only to the user; writes happen via service role)
alter table public.payments enable row level security;
-- Payments are financial records that tax/accounting law requires keeping, so
-- deleting a user (e.g. from the Admin Panel) keeps them, unlinked from the
-- deleted account, instead of cascading. Safe to re-run.
alter table public.payments alter column user_id drop not null;
alter table public.payments drop constraint if exists payments_user_id_fkey;
alter table public.payments add constraint payments_user_id_fkey
  foreign key (user_id) references auth.users (id) on delete set null;
drop policy if exists "payments_select_own" on public.payments;
create policy "payments_select_own" on public.payments for select using (auth.uid() = user_id);

-- ════════════════════════════════════════════════════════════════════════════
-- Business plan features: REST API keys + Team workspaces & roles
-- All access is mediated by the backend (service-role), which bypasses RLS.
-- ════════════════════════════════════════════════════════════════════════════

-- ── api_keys ────────────────────────────────────────────────────────────────
-- One row per issued key. Only a SHA-256 hash of the key is stored; the full
-- key is shown to the user exactly once at creation time.
create table if not exists public.api_keys (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references auth.users (id) on delete cascade,
  name         text not null default 'API key',
  key_hash     text not null,          -- sha256 hex of the full secret
  key_prefix   text not null,          -- e.g. 'aio_live_9f3k…' (display only)
  last_used_at timestamptz,
  revoked      boolean not null default false,
  created_at   timestamptz not null default now()
);
create index if not exists api_keys_user_id_idx on public.api_keys (user_id, created_at desc);
create unique index if not exists api_keys_key_hash_idx on public.api_keys (key_hash);

-- ── teams + members ─────────────────────────────────────────────────────────
do $$ begin
  create type team_role as enum ('owner', 'admin', 'member');
exception when duplicate_object then null; end $$;

create table if not exists public.teams (
  id          uuid primary key default gen_random_uuid(),
  owner_id    uuid not null references auth.users (id) on delete cascade,
  name        text not null default 'My team',
  created_at  timestamptz not null default now()
);
-- One workspace per owner (keeps the model simple).
create unique index if not exists teams_owner_id_idx on public.teams (owner_id);

create table if not exists public.team_members (
  id          uuid primary key default gen_random_uuid(),
  team_id     uuid not null references public.teams (id) on delete cascade,
  email       text not null,
  user_id     uuid references auth.users (id) on delete set null,
  role        team_role not null default 'member',
  status      text not null default 'invited',  -- 'invited' until the user signs in
  created_at  timestamptz not null default now()
);
create unique index if not exists team_members_team_email_idx on public.team_members (team_id, lower(email));
create index if not exists team_members_email_idx on public.team_members (lower(email));
create index if not exists team_members_user_id_idx on public.team_members (user_id);

-- ── api_requests ────────────────────────────────────────────────────────────
-- One row per REST-API-authenticated request (for usage analytics: totals,
-- errors, success rate, peak RPM/RPD, per-tool, per-key). Written by the backend.
create table if not exists public.api_requests (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users (id) on delete cascade,
  key_id      uuid references public.api_keys (id) on delete set null,
  tool        text,
  status      int not null default 200,
  created_at  timestamptz not null default now()
);
create index if not exists api_requests_user_created_idx on public.api_requests (user_id, created_at desc);

-- ── conversion_cache ─────────────────────────────────────────────────────────
-- Content-hash dedup: an identical (input + tool + options) conversion returns
-- the stored output instantly. Written/read by the backend (service-role) only.
-- Only needed when CACHE_BACKEND=supabase (Redis backend uses Upstash instead).
create table if not exists public.conversion_cache (
  key         text primary key,
  value       jsonb not null,
  created_at  timestamptz not null default now(),
  expires_at  timestamptz not null
);
create index if not exists conversion_cache_expires_idx on public.conversion_cache (expires_at);
alter table public.conversion_cache enable row level security;  -- service-role only

-- ── heartbeat ───────────────────────────────────────────────────────────────
-- One row the backend rewrites daily (GET /api/health/db, called by the
-- keep-warm GitHub workflow) so a Free-plan project always has database
-- activity and is never paused for inactivity. Service-role only.
create table if not exists public.heartbeat (
  id         int primary key,
  pinged_at  timestamptz not null default now()
);
alter table public.heartbeat enable row level security;

-- RLS on (service-role bypasses; these allow a signed-in user to read their own).
alter table public.api_keys     enable row level security;
alter table public.teams        enable row level security;
alter table public.team_members enable row level security;
alter table public.api_requests enable row level security;

drop policy if exists "api_requests_select_own" on public.api_requests;
create policy "api_requests_select_own" on public.api_requests for select using (auth.uid() = user_id);

drop policy if exists "api_keys_select_own" on public.api_keys;
create policy "api_keys_select_own" on public.api_keys for select using (auth.uid() = user_id);

drop policy if exists "teams_select_own" on public.teams;
create policy "teams_select_own" on public.teams for select using (auth.uid() = owner_id);

drop policy if exists "team_members_select_self" on public.team_members;
create policy "team_members_select_self" on public.team_members
  for select using (auth.uid() = user_id);

-- ── Storage bucket for user uploads ─────────────────────────────────────────
insert into storage.buckets (id, name, public)
values ('user-files', 'user-files', false)
on conflict (id) do nothing;

drop policy if exists "user_files_rw" on storage.objects;
create policy "user_files_rw" on storage.objects
  for all using (
    bucket_id = 'user-files' and auth.uid()::text = (storage.foldername(name))[1]
  )
  with check (
    bucket_id = 'user-files' and auth.uid()::text = (storage.foldername(name))[1]
  );

-- ── Site settings (Admin Panel → Site settings) ────────────────────────────
-- One row (id = 1) holding the website name, colors, icon and announcement
-- banner. The data is public — it is shown on every page — so anyone may read
-- it; only the backend (server key) can change it.
create table if not exists public.site_settings (
  id          int primary key,
  data        jsonb not null default '{}'::jsonb,
  updated_at  timestamptz not null default now()
);
alter table public.site_settings enable row level security;

drop policy if exists "site_settings_public_read" on public.site_settings;
create policy "site_settings_public_read" on public.site_settings for select using (true);
grant select on public.site_settings to anon, authenticated;

-- Public bucket for the custom site icon (favicon / app icons). The backend
-- uploads with the server key; files are readable by anyone via their URL.
insert into storage.buckets (id, name, public)
values ('site-assets', 'site-assets', true)
on conflict (id) do update set public = true;

-- ── Discount coupons (Admin Panel → Coupons) ───────────────────────────────
-- Created and edited by admins through the backend (server key); checked and
-- priced on the server at checkout. Amounts are in paise (₹1 = 100).
create table if not exists public.coupons (
  id                   uuid primary key default gen_random_uuid(),
  code                 text not null,                     -- stored upper-case
  description          text not null default '',          -- internal note
  discount_type        text not null check (discount_type in ('percent', 'fixed')),
  discount_value       integer not null check (discount_value > 0),
  max_discount         integer,                           -- cap for percent coupons
  plans                text[] not null default array['pro', 'business'],
  starts_at            timestamptz,
  expires_at           timestamptz,
  max_redemptions      integer,                           -- total uses (null = unlimited)
  max_per_user         integer default 1,                 -- uses per person (null = unlimited)
  first_purchase_only  boolean not null default false,
  allowed_emails       text[] not null default '{}',      -- empty = everyone
  auto_apply           boolean not null default false,    -- applied at checkout without a code
  active               boolean not null default true,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now()
);
create unique index if not exists coupons_code_idx on public.coupons (code);
alter table public.coupons enable row level security;  -- backend only

-- One row per used coupon. Kept when the coupon or the account is deleted, so
-- discount reports stay correct.
create table if not exists public.coupon_redemptions (
  id               uuid primary key default gen_random_uuid(),
  coupon_id        uuid references public.coupons (id) on delete set null,
  code             text not null,
  user_id          uuid references auth.users (id) on delete set null,
  payment_id       text not null unique,                  -- payments.id (coupon_… for 100%-off)
  plan             subscription_plan not null,
  original_amount  integer not null,
  discount_amount  integer not null,
  final_amount     integer not null,
  currency         text not null,
  created_at       timestamptz not null default now()
);
create index if not exists coupon_redemptions_coupon_idx on public.coupon_redemptions (coupon_id, user_id);
alter table public.coupon_redemptions enable row level security;  -- backend only

-- ── Plans (Admin Panel → Plans) ─────────────────────────────────────────────
-- Every plan and its limits. Read by the website (public: prices and limits are
-- shown on the pricing page) and by the backend, which enforces the limits. Only
-- the backend (server key) can change it. The backend fills this table with the
-- built-in Free / Pro / Business plans the first time it finds it empty.
create table if not exists public.plans (
  key                text primary key,                   -- e.g. 'free', 'pro', 'business'
  name               text not null,
  description        text not null default '',
  price              integer not null default 0 check (price >= 0),      -- paise per period
  period_days        integer not null default 30 check (period_days between 1 and 3650),
  max_file_mb        integer not null check (max_file_mb > 0),
  storage_mb         integer not null check (storage_mb > 0),
  daily_tasks        integer check (daily_tasks is null or daily_tasks > 0),  -- null = unlimited
  retention_minutes  integer not null check (retention_minutes > 0),
  show_ads           boolean not null default false,
  api_access         boolean not null default false,
  team_access        boolean not null default false,
  features           text[] not null default '{}',       -- bullets on the pricing card
  cta                text not null default '',
  badge              text not null default '',           -- e.g. 'Most popular'
  visible            boolean not null default true,      -- shown on the pricing page
  purchasable        boolean not null default true,      -- can be bought / renewed
  sort_order         integer not null default 0,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);
alter table public.plans enable row level security;
drop policy if exists "plans_public_read" on public.plans;
create policy "plans_public_read" on public.plans for select using (true);
grant select on public.plans to anon, authenticated;

-- Plan columns hold any plan key (not just free / pro / business), so admins
-- can create new plans. Existing values are kept. Safe to re-run.
do $$
declare t text;
begin
  foreach t in array array['profiles', 'subscriptions', 'payments', 'coupon_redemptions'] loop
    if exists (
      select 1 from information_schema.columns
      where table_schema = 'public' and table_name = t and column_name = 'plan' and data_type = 'USER-DEFINED'
    ) then
      execute format('alter table public.%I alter column plan drop default', t);
      execute format('alter table public.%I alter column plan type text using plan::text', t);
    end if;
  end loop;
end $$;
alter table public.profiles      alter column plan set default 'free';
alter table public.subscriptions alter column plan set default 'free';

-- ── Ad revenue (Admin Panel → Revenue) ──────────────────────────────────────
-- Advertising earnings, entered by an admin for a day or a date range, or
-- imported daily from the AdSense API. Amounts in paise. Backend only.
create table if not exists public.ad_revenue (
  id            uuid primary key default gen_random_uuid(),
  period_start  date not null,
  period_end    date not null,
  amount        integer not null check (amount >= 0),
  currency      text not null default 'INR',
  source        text not null default 'manual' check (source in ('manual', 'adsense')),
  note          text not null default '',
  created_at    timestamptz not null default now(),
  check (period_end >= period_start)
);
create index if not exists ad_revenue_period_idx on public.ad_revenue (period_start, period_end);
alter table public.ad_revenue enable row level security;  -- backend only

-- ════════════════════════════════════════════════════════════════════════════
-- Growth & billing: favourites, notifications, billing details, GST invoices,
-- auto-renewing subscriptions, referrals, student verification, share links,
-- tool feedback. Safe to re-run.
-- ════════════════════════════════════════════════════════════════════════════

-- ── profile additions ───────────────────────────────────────────────────────
alter table public.profiles add column if not exists favorite_tools text[] not null default '{}';
alter table public.profiles add column if not exists notify_email boolean not null default true;
alter table public.profiles add column if not exists billing jsonb not null default '{}'::jsonb;  -- name, company, gstin, address, state
alter table public.profiles add column if not exists student_email text;
alter table public.profiles add column if not exists student_until timestamptz;
alter table public.profiles add column if not exists referral_code text;
alter table public.profiles add column if not exists referred_by uuid references auth.users (id) on delete set null;
create unique index if not exists profiles_referral_code_idx on public.profiles (referral_code) where referral_code is not null;
-- One student email can unlock the discount for one account only.
create unique index if not exists profiles_student_email_idx on public.profiles (lower(student_email)) where student_email is not null;
-- Users may change their favourites and email preference themselves; billing,
-- student and referral fields are written by the backend only.
grant update (name, avatar_url, favorite_tools, notify_email) on public.profiles to authenticated;

-- ── key/value settings for the backend (Admin Panel) ────────────────────────
create table if not exists public.app_settings (
  key         text primary key,                 -- 'billing', 'referrals', 'students'
  value       jsonb not null default '{}'::jsonb,
  updated_at  timestamptz not null default now()
);
alter table public.app_settings enable row level security;  -- backend only

-- ── auto-renewing subscriptions (Razorpay Subscriptions / UPI AutoPay) ──────
alter table public.subscriptions add column if not exists razorpay_subscription_id text;
alter table public.subscriptions add column if not exists auto_renew boolean not null default false;
create unique index if not exists subscriptions_rzp_idx on public.subscriptions (razorpay_subscription_id)
  where razorpay_subscription_id is not null;
-- Razorpay plan objects created for our plans (one per plan + price + period).
create table if not exists public.razorpay_plans (
  key          text primary key,                -- '<plan>:<price>:<period_days>'
  rzp_plan_id  text not null,
  created_at   timestamptz not null default now()
);
alter table public.razorpay_plans enable row level security;  -- backend only

-- ── GST invoices ────────────────────────────────────────────────────────────
-- One invoice per paid payment, numbered without gaps per financial year
-- (April–March), with seller and buyer details frozen at issue time.
create table if not exists public.invoices (
  id          uuid primary key default gen_random_uuid(),
  number      text not null unique,             -- e.g. AIO/2026-27/0001
  fy          text not null,                    -- '2026-27'
  seq         integer not null,
  payment_id  text not null unique,
  user_id     uuid references auth.users (id) on delete set null,
  issued_at   timestamptz not null default now(),
  seller      jsonb not null,
  buyer       jsonb not null,
  plan        text not null,
  description text not null,
  amount      integer not null,                 -- total paid, paise
  taxable     integer not null,                 -- value before GST
  cgst        integer not null default 0,
  sgst        integer not null default 0,
  igst        integer not null default 0,
  gst_rate    numeric(5, 2) not null default 0,
  currency    text not null default 'INR'
);
create index if not exists invoices_user_idx on public.invoices (user_id, issued_at desc);
alter table public.invoices enable row level security;  -- backend only

create table if not exists public.invoice_counters (
  fy    text primary key,
  last  integer not null default 0
);
alter table public.invoice_counters enable row level security;  -- backend only

-- Next invoice serial for a financial year, atomically (no gaps, no repeats).
create or replace function public.next_invoice_seq(p_fy text)
returns integer language sql security definer set search_path = public as $$
  insert into public.invoice_counters (fy, last) values (p_fy, 1)
  on conflict (fy) do update set last = public.invoice_counters.last + 1
  returning last;
$$;
revoke all on function public.next_invoice_seq(text) from public, anon, authenticated;

-- ── referrals ───────────────────────────────────────────────────────────────
create table if not exists public.referrals (
  id                  uuid primary key default gen_random_uuid(),
  referrer_id         uuid references auth.users (id) on delete set null,
  referred_id         uuid not null unique references auth.users (id) on delete cascade,
  status              text not null default 'pending' check (status in ('pending', 'rewarded', 'rejected')),
  reason              text not null default '',
  referrer_days       integer not null default 0,
  friend_days         integer not null default 0,
  created_at          timestamptz not null default now(),
  rewarded_at         timestamptz
);
create index if not exists referrals_referrer_idx on public.referrals (referrer_id, created_at desc);
alter table public.referrals enable row level security;  -- backend only

-- ── student verification codes ──────────────────────────────────────────────
create table if not exists public.student_verifications (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users (id) on delete cascade,
  email       text not null,
  code_hash   text not null,
  attempts    integer not null default 0,
  expires_at  timestamptz not null,
  created_at  timestamptz not null default now()
);
create index if not exists student_verifications_user_idx on public.student_verifications (user_id, created_at desc);
alter table public.student_verifications enable row level security;  -- backend only
alter table public.coupons add column if not exists students_only boolean not null default false;

-- ── password-protected share links ──────────────────────────────────────────
create table if not exists public.share_links (
  id             uuid primary key default gen_random_uuid(),
  token          text not null unique,
  user_id        uuid not null references auth.users (id) on delete cascade,
  job_id         text not null,
  filename       text not null,
  size           bigint not null default 0,
  password_hash  text,                          -- null = no password
  expires_at     timestamptz not null,
  max_downloads  integer,
  downloads      integer not null default 0,
  revoked        boolean not null default false,
  created_at     timestamptz not null default now()
);
create index if not exists share_links_user_idx on public.share_links (user_id, created_at desc);
alter table public.share_links enable row level security;  -- backend only

-- ── thumbs up / down after a conversion ─────────────────────────────────────
create table if not exists public.tool_feedback (
  id          uuid primary key default gen_random_uuid(),
  tool        text not null,
  rating      smallint not null check (rating in (-1, 1)),
  reason      text not null default '',
  comment     text not null default '',
  user_id     uuid references auth.users (id) on delete set null,
  created_at  timestamptz not null default now()
);
create index if not exists tool_feedback_tool_idx on public.tool_feedback (tool, created_at desc);
alter table public.tool_feedback enable row level security;  -- backend only
-- Yearly plans can show "Save X%" against the plan they're compared with.
alter table public.plans add column if not exists compare_to text;
