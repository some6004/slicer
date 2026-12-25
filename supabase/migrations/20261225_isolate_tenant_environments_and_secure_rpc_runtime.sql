-- Bind tenant records and protected RPCs to the Vercel runtime environment.
alter table public.tenants add column if not exists environment text not null default 'production';
alter table public.tenants drop constraint if exists tenants_environment_check;
alter table public.tenants add constraint tenants_environment_check check(environment in ('production','preview'));
update public.tenants set environment='preview' where slug='saasqa';

create table if not exists private.tenant_runtime_credentials(
 environment text primary key check(environment in ('production','preview')),token_hash text not null,updated_at timestamptz not null default now()
);
revoke all on private.tenant_runtime_credentials from public,anon,authenticated;
insert into private.tenant_runtime_credentials(environment,token_hash) values
 ('preview','7aca2555cefc4f94ee67f894df2ea6a24bc1dccf80c8ba4571eed08a114332fe'),
 ('production','ec451e9d9b3df0f4bdffbaa8d049159fb25a5de30336af9cfb29707c744be8ce')
on conflict(environment) do update set token_hash=excluded.token_hash,updated_at=now();

create or replace function private.require_danchu_runtime()
returns text language plpgsql stable security definer set search_path=''
as $function$
declare h jsonb; e text; t text; expected text;
begin
 begin h:=coalesce(nullif(current_setting('request.headers',true),''),'{}')::jsonb;
 exception when others then raise exception 'RUNTIME_AUTH_REQUIRED' using errcode='42501'; end;
 e:=h->>'x-danchu-environment';t:=h->>'x-danchu-runtime-token';
 if e not in ('preview','production') or t is null or length(t)<32 then raise exception 'RUNTIME_AUTH_REQUIRED' using errcode='42501'; end if;
 select token_hash into expected from private.tenant_runtime_credentials where environment=e;
 if expected is null or expected<>encode(extensions.digest(t,'sha256'),'hex') then raise exception 'RUNTIME_AUTH_REQUIRED' using errcode='42501'; end if;
 return e;
end;
$function$;
revoke all on function private.require_danchu_runtime() from public,anon,authenticated;

create or replace function private.set_tenant_environment()
returns trigger language plpgsql security definer set search_path=''
as $function$ begin new.environment:=private.require_danchu_runtime(); return new; end; $function$;
drop trigger if exists set_tenant_environment_before_insert on public.tenants;
create trigger set_tenant_environment_before_insert before insert on public.tenants for each row execute function private.set_tenant_environment();

drop function if exists public.tenant_signup(text,text,text,text,text);
drop function if exists public.tenant_admin_login(text,text);
drop function if exists public.tenant_quote_submit(text,jsonb);

do $migration$
declare r record; d text; n text;
begin
 for r in select p.oid,p.proname from pg_proc p join pg_namespace s on s.oid=p.pronamespace join pg_language l on l.oid=p.prolang
  where s.nspname='public' and l.lanname='plpgsql' and p.proname in (
   'tenant_signup','tenant_admin_login','tenant_admin_context','tenant_quote_submit','tenant_admin_settings_update',
   'tenant_admin_pricing_update','tenant_admin_machine_update','tenant_admin_password_change','tenant_admin_quotes',
   'tenant_admin_quote_file_authorize','tenant_admin_quote_status_update','tenant_admin_reset_start','tenant_admin_reset_finish',
   'blob_cleanup_active_paths','blob_cleanup_mark_deleted','platform_operator_dashboard','platform_operator_tenants_list','platform_operator_tenant_update'
  )
 loop
  d:=pg_get_functiondef(r.oid);
  if position('private.require_danchu_runtime()' in d)=0 then
   n:=regexp_replace(d,'\mbegin\M',E'BEGIN\n PERFORM private.require_danchu_runtime();','i');
   if n=d then raise exception 'Could not secure RPC %',r.proname; end if;
   execute n;
  end if;
 end loop;
end;
$migration$;

do $migration$
declare r record; d text; n text;
begin
 for r in select p.oid,p.proname,pg_get_function_identity_arguments(p.oid) args from pg_proc p join pg_namespace s on s.oid=p.pronamespace
  where s.nspname='public' and p.proname in ('tenant_admin_context','tenant_admin_login','tenant_quote_submit','tenant_admin_reset_start','tenant_admin_reset_finish')
 loop
  d:=pg_get_functiondef(r.oid);n:=d;
  if r.proname='tenant_admin_context' then n:=replace(n,'and s.revoked_at is null and s.expires_at>now() and t.status=''active'';','and s.revoked_at is null and s.expires_at>now() and t.status=''active'' and t.environment=private.require_danchu_runtime();');
  elsif r.proname='tenant_admin_login' then n:=replace(n,'from public.tenants where slug=p_slug and status=''active'';','from public.tenants where slug=p_slug and status=''active'' and environment=private.require_danchu_runtime();');
  elsif r.proname='tenant_quote_submit' then n:=replace(n,'where slug=p_slug and status=''active'' and subscription_status in (''active'',''trial'');','where slug=p_slug and status=''active'' and subscription_status in (''active'',''trial'') and environment=private.require_danchu_runtime();');
  elsif r.proname='tenant_admin_reset_start' then n:=replace(n,'from public.tenants where slug=p_slug and status=''active'';','from public.tenants where slug=p_slug and status=''active'' and environment=private.require_danchu_runtime();');
  elsif r.proname='tenant_admin_reset_finish' then n:=replace(n,'where slug=p_slug and lower(admin_email)=lower(coalesce(p_email,'''')) and status=''active'';','where slug=p_slug and lower(admin_email)=lower(coalesce(p_email,'''')) and status=''active'' and environment=private.require_danchu_runtime();');
  end if;
  if r.proname in ('tenant_admin_context','tenant_admin_login','tenant_quote_submit','tenant_admin_reset_start','tenant_admin_reset_finish') and n=d then raise exception 'Environment filter insertion failed for % (%)',r.proname,r.args; end if;
  if n<>d then execute n; end if;
 end loop;
end;
$migration$;

create or replace function public.tenant_public_profile(p_slug text)
returns jsonb language sql stable security definer set search_path=''
as $function$
 select jsonb_build_object('ok',true,'tenant',jsonb_build_object('slug',t.slug,'companyName',t.company_name,'status',t.status,'plan',t.plan_code,'subscriptionStatus',t.subscription_status),
 'settings',jsonb_build_object('englishName',s.english_name,'logoUrl',s.logo_url,'theme',s.theme,'settings',coalesce(s.settings,'{}'::jsonb)||jsonb_build_object('contact',coalesce(s.settings->'contact','{}'::jsonb)-'notificationEmail')),
 'pricing',coalesce((select jsonb_agg(jsonb_build_object('material',p.material,'pricePerGram',p.price_per_gram,'pricePerMinute',p.price_per_minute,'minimumOrderAmount',p.minimum_order_amount,'currency',p.currency)) from public.tenant_pricing p where p.tenant_id=t.id),'[]'::jsonb),
 'machine',(select jsonb_build_object('profile',m.machine_profile,'name',m.display_name,'settings',m.settings) from public.tenant_machines m where m.tenant_id=t.id and m.is_default limit 1))
 from public.tenants t join public.tenant_settings s on s.tenant_id=t.id
 where t.slug=p_slug and t.status='active' and t.subscription_status in ('active','trial') and t.environment=private.require_danchu_runtime()
$function$;
revoke all on function public.tenant_public_profile(text) from public,authenticated;
grant execute on function public.tenant_public_profile(text) to anon;

create or replace function public.tenant_admin_logout(p_token text)
returns boolean language plpgsql security definer set search_path=''
as $function$
declare v boolean;
begin
 perform private.require_danchu_runtime();
 update public.tenant_admin_sessions set revoked_at=now()
 where token_hash=encode(extensions.digest(coalesce(p_token,''),'sha256'),'hex') and revoked_at is null returning true into v;
 return coalesce(v,false);
end;
$function$;
revoke all on function public.tenant_admin_logout(text) from public,authenticated;
grant execute on function public.tenant_admin_logout(text) to anon;
