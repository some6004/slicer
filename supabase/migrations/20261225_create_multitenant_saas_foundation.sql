-- Multitenant SaaS foundation. Existing demo tables remain untouched.
create extension if not exists pgcrypto with schema extensions;
create table if not exists public.tenants (
 id uuid primary key default gen_random_uuid(), slug text not null unique, company_name text not null,
 admin_email text not null, plan_code text not null default 'basic' check(plan_code in ('basic','premium','premium_coupon')),
 status text not null default 'active' check(status in ('active','suspended','pending','closed')),
 subscription_status text not null default 'unpaid' check(subscription_status in ('unpaid','trial','active','past_due','cancelled')),
 app_version text not null default '3d-v1.00.00', created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 constraint tenants_slug_format check(slug ~ '^[a-z0-9]{5,24}$'),
 constraint tenants_reserved_slug check(slug not in ('admin','operator','experience','subscribe','community','api','assets','src','public','_next'))
);
create table if not exists public.tenant_settings (
 tenant_id uuid primary key references public.tenants(id) on delete cascade, company_name text not null,
 english_name text, logo_url text, theme text not null default 'light' check(theme in ('light','dark')),
 settings jsonb not null default '{}'::jsonb, updated_at timestamptz not null default now()
);
create table if not exists public.tenant_admin_credentials (
 tenant_id uuid primary key references public.tenants(id) on delete cascade, password_hash text not null,
 password_changed_at timestamptz not null default now(), password_version bigint not null default 1, updated_at timestamptz not null default now()
);
create table if not exists public.tenant_admin_sessions (
 id uuid primary key default gen_random_uuid(), tenant_id uuid not null references public.tenants(id) on delete cascade,
 token_hash text not null unique, password_version bigint not null, expires_at timestamptz not null,
 created_at timestamptz not null default now(), revoked_at timestamptz
);
create index if not exists tenant_admin_sessions_active_idx on public.tenant_admin_sessions(tenant_id,expires_at) where revoked_at is null;
create table if not exists public.tenant_password_resets (
 id uuid primary key default gen_random_uuid(), tenant_id uuid not null references public.tenants(id) on delete cascade,
 temporary_password_hash text not null, expires_at timestamptz not null, used_at timestamptz, created_at timestamptz not null default now()
);
create index if not exists tenant_password_resets_recent_idx on public.tenant_password_resets(tenant_id,created_at desc);
create table if not exists public.tenant_pricing (
 id uuid primary key default gen_random_uuid(), tenant_id uuid not null references public.tenants(id) on delete cascade,
 material text not null, price_per_gram numeric not null default 0 check(price_per_gram>=0),
 price_per_minute numeric not null default 0 check(price_per_minute>=0), minimum_order_amount numeric not null default 0 check(minimum_order_amount>=0),
 currency text not null default 'KRW', updated_at timestamptz not null default now(), unique(tenant_id,material)
);
create table if not exists public.tenant_machines (
 id uuid primary key default gen_random_uuid(), tenant_id uuid not null references public.tenants(id) on delete cascade,
 machine_profile text not null, display_name text not null, is_default boolean not null default false,
 settings jsonb not null default '{}'::jsonb, created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(), unique(tenant_id,machine_profile)
);
create unique index if not exists tenant_machines_one_default_idx on public.tenant_machines(tenant_id) where is_default;
create table if not exists public.tenant_subscriptions (
 id uuid primary key default gen_random_uuid(), tenant_id uuid not null unique references public.tenants(id) on delete cascade,
 plan_code text not null default 'basic', status text not null default 'unpaid', provider text,
 provider_customer_id text, provider_subscription_id text, current_period_start timestamptz, current_period_end timestamptz,
 metadata jsonb not null default '{}'::jsonb, created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table if not exists public.platform_releases (
 id uuid primary key default gen_random_uuid(), version text not null unique, git_commit_sha text not null,
 deployment_id text, deployment_url text, status text not null default 'draft' check(status in ('draft','building','ready','failed','rolled_back')),
 changelog text not null default '', is_current boolean not null default false, created_at timestamptz not null default now(), deployed_at timestamptz
);
create unique index if not exists platform_releases_one_current_idx on public.platform_releases(is_current) where is_current;
create table if not exists public.platform_audit_logs (
 id uuid primary key default gen_random_uuid(), actor_type text not null check(actor_type in ('operator','tenant_admin','system')),
 actor_id text, tenant_id uuid references public.tenants(id) on delete set null, action text not null,
 details jsonb not null default '{}'::jsonb, created_at timestamptz not null default now()
);
alter table public.tenants enable row level security;
alter table public.tenant_settings enable row level security;
alter table public.tenant_admin_credentials enable row level security;
alter table public.tenant_admin_sessions enable row level security;
alter table public.tenant_password_resets enable row level security;
alter table public.tenant_pricing enable row level security;
alter table public.tenant_machines enable row level security;
alter table public.tenant_subscriptions enable row level security;
alter table public.platform_releases enable row level security;
alter table public.platform_audit_logs enable row level security;
revoke all on public.tenants,public.tenant_settings,public.tenant_admin_credentials,public.tenant_admin_sessions,
 public.tenant_password_resets,public.tenant_pricing,public.tenant_machines,public.tenant_subscriptions,
 public.platform_releases,public.platform_audit_logs from anon,authenticated;
grant all on public.tenants,public.tenant_settings,public.tenant_admin_credentials,public.tenant_admin_sessions,
 public.tenant_password_resets,public.tenant_pricing,public.tenant_machines,public.tenant_subscriptions,
 public.platform_releases,public.platform_audit_logs to service_role;
insert into public.platform_releases(version,git_commit_sha,status,changelog,is_current,deployed_at)
values('3d-v1.00.00','612fa66344bb4b82414b2b7aee2e5413bedc7bf8','ready','초기 멀티테넌트 기반 버전 기록',true,now())
on conflict(version) do nothing;