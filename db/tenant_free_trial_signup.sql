CREATE OR REPLACE FUNCTION public.tenant_free_trial_signup(p_slug text, p_company_name text, p_email text, p_password text, p_ip_hash text, p_terms_version text, p_terms_agreed boolean, p_privacy_agreed boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_tenant public.tenants%rowtype;
  v_recent integer;
  v_plan text := 'premium';
  v_env text;
BEGIN
  v_env := private.require_danchu_runtime();
  if p_terms_version is distinct from 'free-trial-2026-12-29' or p_terms_agreed is distinct from true or p_privacy_agreed is distinct from true then raise exception 'CONSENT_REQUIRED'; end if;
  if p_slug is null or p_slug !~ '^[a-z0-9]{5,24}$'
     or p_slug in ('admin','operator','experience','subscribe','community','api','assets','src','public','_next','tenant','complete','fail') then
    raise exception 'INVALID_ACCOUNT_NAME' using errcode='22023';
  end if;
  if p_company_name is null or length(btrim(p_company_name)) not between 2 and 100 then
    raise exception 'INVALID_COMPANY_NAME' using errcode='22023';
  end if;
  if p_email is null or length(p_email)>254 or p_email !~* '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$' then
    raise exception 'INVALID_EMAIL' using errcode='22023';
  end if;
  if p_password is null or length(p_password)<10 or length(p_password)>128 then
    raise exception 'PASSWORD_LENGTH' using errcode='22023';
  end if;
  if p_ip_hash is null or p_ip_hash !~ '^[0-9a-f]{64}$' then raise exception 'INVALID_REQUEST'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_ip_hash,0));
  select count(*) into v_recent from public.tenant_quote_rate_limits where action='tenant_signup' and ip_hash=p_ip_hash and created_at>now()-interval '1 hour';
  if v_recent>=5 then raise exception 'SIGNUP_RATE_LIMIT'; end if;
  insert into public.tenants(slug,company_name,admin_email,plan_code,status,subscription_status,environment)
    values (p_slug,btrim(p_company_name),lower(btrim(p_email)),v_plan,'active','trial',v_env)
    returning * into v_tenant;
  insert into public.tenant_admin_credentials(tenant_id,password_hash)
    values(v_tenant.id,extensions.crypt(p_password,extensions.gen_salt('bf',12)));
  insert into public.tenant_settings(tenant_id,company_name,theme,settings)
    values(v_tenant.id,btrim(p_company_name),'light',
      '{"default_material":"PLA","infill_percent":15,"layer_height":0.2,"pricing":{"machineRate":3000,"setupFee":1000,"supportBaseFee":500,"supportRate":20,"minimumFee":3000}}'::jsonb);
  insert into public.tenant_subscriptions(tenant_id,plan_code,status,metadata)
    values(v_tenant.id,v_plan,'trial',jsonb_build_object('payment_enabled',false,'offer_code','premium_free_trial','billing_mode','none','consent_version',p_terms_version,'terms_agreed',true,'privacy_agreed',true,'consented_at',now()));
  insert into public.tenant_pricing(tenant_id,material,price_per_gram,price_per_minute,minimum_order_amount,currency)
    select v_tenant.id,m,
      case m when 'PLA' then 40 when 'PETG' then 45 when 'ABS' then 45 when 'PLA-CF' then 120 when 'TPU' then 100 else 0 end,
      0,0,'KRW' from unnest(array['PLA','PETG','ABS','PLA-CF','TPU']) m;
  insert into public.tenant_machines(tenant_id,machine_profile,display_name,is_default,settings)
    values(v_tenant.id,'Bambu Lab P2S 0.4 nozzle','Bambu Lab P2S',true,'{}'::jsonb);
  insert into public.tenant_quote_rate_limits(tenant_id,ip_hash,action) values(v_tenant.id,p_ip_hash,'tenant_signup');
  insert into public.platform_audit_logs(actor_type,actor_id,tenant_id,action,details)
    values('system','public-signup',v_tenant.id,'tenant.free_trial_signup',jsonb_build_object('slug',v_tenant.slug,'plan',v_plan,'consent_version',p_terms_version,'terms_agreed',true,'privacy_agreed',true,'consented_at',now(),'payment_enabled',false));
  return jsonb_build_object('ok',true,'tenantId',v_tenant.id,'accountName',v_tenant.slug,
    'companyName',v_tenant.company_name,'quoteUrl','/'||v_tenant.slug||'/',
    'adminUrl','/'||v_tenant.slug||'/admin/','subscriptionStatus','trial');
exception when unique_violation then
  raise exception 'ACCOUNT_NAME_TAKEN' using errcode='23505';
end;
$function$;

REVOKE ALL ON FUNCTION public.tenant_free_trial_signup(text,text,text,text,text,text,boolean,boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.tenant_free_trial_signup(text,text,text,text,text,text,boolean,boolean) TO anon;
