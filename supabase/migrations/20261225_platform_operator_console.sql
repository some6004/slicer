-- Platform operator credentials and console RPCs.
create table if not exists public.platform_operator_credentials (
 singleton_id smallint primary key default 1 check(singleton_id=1),
 token_hash text not null,
 updated_at timestamptz not null default now()
);
insert into public.platform_operator_credentials(singleton_id,token_hash)
values(1,'f10d5293e5f8163c26d41b3b18141eaf6194d498d1e6a487ce4e85d907fb8015')
on conflict(singleton_id) do update set token_hash=excluded.token_hash,updated_at=now();
alter table public.platform_operator_credentials enable row level security;
revoke all on public.platform_operator_credentials from anon,authenticated;
grant all on public.platform_operator_credentials to service_role;

create or replace function public.platform_operator_tenants_list(p_token text)
returns jsonb language plpgsql stable security definer set search_path=''
as $function$
declare v_valid boolean; v_tenants jsonb; v_counts jsonb;
begin
 select exists(select 1 from public.platform_operator_credentials where singleton_id=1
  and token_hash=encode(extensions.digest(coalesce(p_token,''),'sha256'),'hex')) into v_valid;
 if not v_valid then raise exception 'OPERATOR_UNAUTHORIZED' using errcode='42501'; end if;
 select jsonb_agg(jsonb_build_object('id',t.id,'slug',t.slug,'companyName',t.company_name,
  'email',t.admin_email,'plan',t.plan_code,'status',t.status,'subscriptionStatus',t.subscription_status,
  'createdAt',t.created_at,'appVersion',t.app_version,'currentPeriodEnd',s.current_period_end)
  order by t.created_at desc) into v_tenants
 from public.tenants t left join public.tenant_subscriptions s on s.tenant_id=t.id;
 select jsonb_build_object('total',count(*),'active',count(*) filter(where status='active'),
  'trial',count(*) filter(where subscription_status='trial'),'unpaid',count(*) filter(where subscription_status='unpaid'),
  'suspended',count(*) filter(where status='suspended')) into v_counts from public.tenants;
 return jsonb_build_object('ok',true,'tenants',coalesce(v_tenants,'[]'::jsonb),'counts',v_counts);
end;
$function$;

create or replace function public.platform_operator_tenant_update(
 p_token text,p_tenant_id uuid,p_status text,p_subscription_status text,p_plan_code text
) returns jsonb language plpgsql security definer set search_path=''
as $function$
declare v_valid boolean; v_tenant public.tenants%rowtype;
begin
 select exists(select 1 from public.platform_operator_credentials where singleton_id=1
  and token_hash=encode(extensions.digest(coalesce(p_token,''),'sha256'),'hex')) into v_valid;
 if not v_valid then raise exception 'OPERATOR_UNAUTHORIZED' using errcode='42501'; end if;
 if p_status not in ('active','suspended','pending','closed') then raise exception 'INVALID_TENANT_STATUS'; end if;
 if p_subscription_status not in ('unpaid','trial','active','past_due','cancelled') then raise exception 'INVALID_SUBSCRIPTION_STATUS'; end if;
 if p_plan_code not in ('basic','premium','premium_coupon') then raise exception 'INVALID_PLAN'; end if;
 update public.tenants set status=p_status,subscription_status=p_subscription_status,plan_code=p_plan_code,updated_at=now()
 where id=p_tenant_id returning * into v_tenant;
 if not found then raise exception 'TENANT_NOT_FOUND'; end if;
 update public.tenant_subscriptions set status=p_subscription_status,plan_code=p_plan_code,updated_at=now()
 where tenant_id=p_tenant_id;
 insert into public.platform_audit_logs(actor_type,actor_id,tenant_id,action,details)
 values('operator','platform-operator',p_tenant_id,'tenant.subscription_update',
  jsonb_build_object('status',p_status,'subscriptionStatus',p_subscription_status,'plan',p_plan_code));
 return jsonb_build_object('ok',true,'tenantId',v_tenant.id,'slug',v_tenant.slug);
end;
$function$;

create or replace function public.platform_operator_dashboard(p_token text)
returns jsonb language plpgsql stable security definer set search_path=''
as $function$
declare v_valid boolean; v_releases jsonb; v_tenants jsonb; v_counts jsonb;
begin
 select exists(select 1 from public.platform_operator_credentials where singleton_id=1
  and token_hash=encode(extensions.digest(coalesce(p_token,''),'sha256'),'hex')) into v_valid;
 if not v_valid then raise exception 'OPERATOR_UNAUTHORIZED' using errcode='42501'; end if;
 select jsonb_agg(jsonb_build_object('id',id,'version',version,'sha',git_commit_sha,'status',status,
  'deploymentUrl',deployment_url,'changelog',changelog,'isCurrent',is_current,'createdAt',created_at)
  order by created_at desc) into v_releases from public.platform_releases;
 select jsonb_agg(jsonb_build_object('id',t.id,'slug',t.slug,'companyName',t.company_name,
  'email',t.admin_email,'plan',t.plan_code,'status',t.status,'subscriptionStatus',t.subscription_status,
  'createdAt',t.created_at,'currentPeriodEnd',s.current_period_end) order by t.created_at desc)
 into v_tenants from public.tenants t left join public.tenant_subscriptions s on s.tenant_id=t.id;
 select jsonb_build_object('total',count(*),'active',count(*) filter(where status='active'),
  'trial',count(*) filter(where subscription_status='trial'),'unpaid',count(*) filter(where subscription_status='unpaid'),
  'suspended',count(*) filter(where status='suspended')) into v_counts from public.tenants;
 return jsonb_build_object('ok',true,'counts',v_counts,'tenants',coalesce(v_tenants,'[]'::jsonb),
  'releases',coalesce(v_releases,'[]'::jsonb));
end;
$function$;
revoke all on function public.platform_operator_tenants_list(text) from public,authenticated;
revoke all on function public.platform_operator_tenant_update(text,uuid,text,text,text) from public,authenticated;
revoke all on function public.platform_operator_dashboard(text) from public,authenticated;
grant execute on function public.platform_operator_tenants_list(text) to anon;
grant execute on function public.platform_operator_tenant_update(text,uuid,text,text,text) to anon;
grant execute on function public.platform_operator_dashboard(text) to anon;