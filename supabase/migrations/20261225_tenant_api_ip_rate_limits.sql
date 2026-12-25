-- Tenant API IP-based rate limits. Raw IP addresses are never stored.
create index if not exists tenant_quote_rate_limits_ip_action_idx
 on public.tenant_quote_rate_limits(ip_hash,action,created_at desc);

CREATE OR REPLACE FUNCTION public.tenant_admin_login(p_slug text, p_password text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_tenant public.tenants%rowtype; v_credential public.tenant_admin_credentials%rowtype;
  v_token text; v_session uuid; v_expires timestamptz;
begin
 select * into v_tenant from public.tenants where slug=p_slug and status='active';
 if not found then return jsonb_build_object('ok',false,'error','INVALID_CREDENTIALS'); end if;
 select * into v_credential from public.tenant_admin_credentials where tenant_id=v_tenant.id;
 if not found or extensions.crypt(coalesce(p_password,''),v_credential.password_hash) <> v_credential.password_hash then
  return jsonb_build_object('ok',false,'error','INVALID_CREDENTIALS');
 end if;
 if v_credential.temporary_password_expires_at is not null and v_credential.temporary_password_expires_at<now() then
  return jsonb_build_object('ok',false,'error','TEMPORARY_PASSWORD_EXPIRED');
 end if;
 v_token:=encode(extensions.gen_random_bytes(32),'hex'); v_expires:=now()+interval '8 hours';
 insert into public.tenant_admin_sessions(tenant_id,token_hash,password_version,expires_at)
 values(v_tenant.id,encode(extensions.digest(v_token,'sha256'),'hex'),v_credential.password_version,v_expires)
 returning id into v_session;
 return jsonb_build_object('ok',true,'token',v_token,'expiresAt',v_expires,
   'tenantId',v_tenant.id,'accountName',v_tenant.slug,'companyName',v_tenant.company_name,
   'requiresPasswordChange',v_credential.temporary_password_expires_at is not null);
end;
$function$
;

CREATE OR REPLACE FUNCTION public.tenant_admin_login(p_slug text, p_password text, p_ip_hash text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_tenant public.tenants%rowtype; v_credential public.tenant_admin_credentials%rowtype;
  v_token text; v_session uuid; v_expires timestamptz; v_recent integer;
begin
 if p_ip_hash is null or p_ip_hash !~ '^[0-9a-f]{64}$' then return jsonb_build_object('ok',false,'error','INVALID_CREDENTIALS'); end if;
 select count(*) into v_recent from public.tenant_quote_rate_limits where action='tenant_admin_login' and ip_hash=p_ip_hash and created_at>now()-interval '15 minutes';
 if v_recent>=10 then return jsonb_build_object('ok',false,'error','TOO_MANY_ATTEMPTS'); end if;
 select * into v_tenant from public.tenants where slug=p_slug and status='active';
 if not found then insert into public.tenant_quote_rate_limits(tenant_id,ip_hash,action) values(null,p_ip_hash,'tenant_admin_login'); return jsonb_build_object('ok',false,'error','INVALID_CREDENTIALS'); end if;
 select * into v_credential from public.tenant_admin_credentials where tenant_id=v_tenant.id;
 if not found or extensions.crypt(coalesce(p_password,''),v_credential.password_hash) <> v_credential.password_hash then
  insert into public.tenant_quote_rate_limits(tenant_id,ip_hash,action) values(v_tenant.id,p_ip_hash,'tenant_admin_login');
  return jsonb_build_object('ok',false,'error','INVALID_CREDENTIALS');
 end if;
 if v_credential.temporary_password_expires_at is not null and v_credential.temporary_password_expires_at<now() then
  return jsonb_build_object('ok',false,'error','TEMPORARY_PASSWORD_EXPIRED');
 end if;
 v_token:=encode(extensions.gen_random_bytes(32),'hex'); v_expires:=now()+interval '8 hours';
 insert into public.tenant_admin_sessions(tenant_id,token_hash,password_version,expires_at)
 values(v_tenant.id,encode(extensions.digest(v_token,'sha256'),'hex'),v_credential.password_version,v_expires)
 returning id into v_session;
 return jsonb_build_object('ok',true,'token',v_token,'expiresAt',v_expires,
   'tenantId',v_tenant.id,'accountName',v_tenant.slug,'companyName',v_tenant.company_name,
   'requiresPasswordChange',v_credential.temporary_password_expires_at is not null);
end;
$function$
;

CREATE OR REPLACE FUNCTION public.tenant_quote_submit(p_slug text, p_payload jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_tenant public.tenants%rowtype; v_quote public.quotes%rowtype; v_settings public.tenant_settings%rowtype;
 item jsonb; v_material text; v_grams numeric; v_support_grams numeric; v_seconds numeric;
 v_quantity integer; v_rate numeric; v_machine_rate numeric; v_setup_fee numeric;
 v_support_base numeric; v_support_rate numeric; v_minimum numeric; v_raw numeric;
 v_unit numeric; v_line numeric; v_subtotal numeric:=0; v_file_manifest jsonb; v_support_handling text;
begin
 select * into v_tenant from public.tenants where slug=p_slug and status='active' and subscription_status in ('active','trial');
 if not found then raise exception 'TENANT_NOT_AVAILABLE'; end if;
 if length(btrim(coalesce(p_payload->>'customerName','')))<1 or length(btrim(coalesce(p_payload->>'customerName','')))>100 then raise exception 'CUSTOMER_NAME_REQUIRED'; end if;
 if coalesce(p_payload->'items','null'::jsonb)='null'::jsonb or jsonb_typeof(p_payload->'items')<>'array'
  or jsonb_array_length(p_payload->'items')<1 or jsonb_array_length(p_payload->'items')>100 then raise exception 'INVALID_QUOTE_ITEMS'; end if;
 select * into v_settings from public.tenant_settings where tenant_id=v_tenant.id;
 v_machine_rate:=greatest(0,coalesce((v_settings.settings#>>'{pricing,machineRate}')::numeric,3000));
 v_setup_fee:=greatest(0,coalesce((v_settings.settings#>>'{pricing,setupFee}')::numeric,1000));
 v_support_base:=greatest(0,coalesce((v_settings.settings#>>'{pricing,supportBaseFee}')::numeric,500));
 v_support_rate:=greatest(0,coalesce((v_settings.settings#>>'{pricing,supportRate}')::numeric,20));
 v_minimum:=greatest(0,coalesce((v_settings.settings#>>'{pricing,minimumFee}')::numeric,3000));
 v_file_manifest:=coalesce(p_payload->'files','[]'::jsonb);
 if jsonb_typeof(v_file_manifest)<>'array' or jsonb_array_length(v_file_manifest)>100 then raise exception 'INVALID_QUOTE_FILES'; end if;
 if exists(select 1 from jsonb_array_elements(v_file_manifest) f
  where coalesce(f->>'pathname','') !~ ('^quotes/'||v_tenant.id::text||'/[a-zA-Z0-9._/-]+[.]stl$')
  or (f->>'pathname') like '%..%') then raise exception 'INVALID_QUOTE_FILES'; end if;
 insert into public.quotes(tenant_id,quote_number,customer_name,customer_email,customer_phone,customer_notes,file_manifest,status,subtotal,total)
 values(v_tenant.id,'DL-'||to_char(now(),'YYMMDDHH24MISS')||'-'||upper(substr(encode(extensions.gen_random_bytes(3),'hex'),1,6)),
  left(btrim(p_payload->>'customerName'),100),nullif(left(btrim(p_payload->>'customerEmail'),254),''),
  nullif(left(btrim(p_payload->>'customerPhone'),30),''),left(coalesce(p_payload->>'notes',''),2000),
  v_file_manifest,'submitted',0,0) returning * into v_quote;
 for item in select * from jsonb_array_elements(p_payload->'items') loop
  v_material:=coalesce(item->>'material','PLA');
  if v_material not in ('PLA','PETG','ABS','PLA-CF','TPU') then raise exception 'INVALID_MATERIAL'; end if;
  select price_per_gram into v_rate from public.tenant_pricing where tenant_id=v_tenant.id and material=v_material;
  if not found then raise exception 'TENANT_PRICING_MISSING'; end if;
  v_grams:=greatest(0,coalesce((item->>'filamentGrams')::numeric,0));
  v_support_grams:=greatest(0,coalesce((item->>'supportGrams')::numeric,0));
  v_seconds:=greatest(0,coalesce((item->>'printSeconds')::numeric,coalesce((item->>'printMinutes')::numeric,0)*60));
  v_quantity:=greatest(1,least(100,coalesce((item->>'quantity')::integer,1)));
  v_support_handling:=case when item->>'supportHandling'='remove' then 'remove' else 'keep' end;
  v_raw:=v_grams*v_rate+(v_seconds/3600)*v_machine_rate+v_setup_fee+
    case when v_support_handling='remove' and v_support_grams>0 then v_support_base else 0 end+
    case when v_support_handling='remove' then v_support_grams*v_support_rate else 0 end;
  v_unit:=greatest(v_minimum,ceil(v_raw/100)*100);
  v_line:=v_unit*v_quantity; v_subtotal:=v_subtotal+v_line;
  insert into public.quote_items(tenant_id,quote_id,file_name,file_size_bytes,material,color,layer_height,infill_percent,
   supports,support_grams,support_handling,quantity,model_x_mm,model_y_mm,model_z_mm,filament_grams,print_minutes,print_seconds,unit_price,line_total)
  values(v_tenant.id,v_quote.id,left(coalesce(item->>'fileName','model'),255),greatest(0,coalesce((item->>'fileSizeBytes')::bigint,0)),
   v_material,coalesce(item->>'color','기본'),greatest(0.01,coalesce((item->>'layerHeight')::numeric,0.20)),
   greatest(0,least(100,coalesce((item->>'infillPercent')::integer,15))),coalesce((item->>'supports')::boolean,false),
   v_support_grams,v_support_handling,v_quantity,nullif(item->>'x','')::numeric,nullif(item->>'y','')::numeric,
   nullif(item->>'z','')::numeric,v_grams,ceil(v_seconds/60)::integer,v_seconds,v_unit,v_line);
 end loop;
 update public.quotes set subtotal=v_subtotal,total=v_subtotal where id=v_quote.id and tenant_id=v_tenant.id;
 return jsonb_build_object('ok',true,'quoteId',v_quote.id,'quoteNumber',v_quote.quote_number,'subtotal',v_subtotal,'total',v_subtotal);
end;
$function$
;

CREATE OR REPLACE FUNCTION public.tenant_quote_submit(p_slug text, p_payload jsonb, p_ip_hash text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_tenant public.tenants%rowtype; v_quote public.quotes%rowtype; v_settings public.tenant_settings%rowtype;
 item jsonb; v_material text; v_grams numeric; v_support_grams numeric; v_seconds numeric;
 v_quantity integer; v_rate numeric; v_machine_rate numeric; v_setup_fee numeric;
 v_support_base numeric; v_support_rate numeric; v_minimum numeric; v_raw numeric;
 v_unit numeric; v_line numeric; v_subtotal numeric:=0; v_file_manifest jsonb; v_support_handling text; v_recent integer;
begin
 select * into v_tenant from public.tenants where slug=p_slug and status='active' and subscription_status in ('active','trial');
 if not found then raise exception 'TENANT_NOT_AVAILABLE'; end if;
 if p_ip_hash is null or p_ip_hash !~ '^[0-9a-f]{64}$' then raise exception 'INVALID_REQUEST'; end if;
 if length(btrim(coalesce(p_payload->>'customerName','')))<1 or length(btrim(coalesce(p_payload->>'customerName','')))>100 then raise exception 'CUSTOMER_NAME_REQUIRED'; end if;
 if coalesce(p_payload->'items','null'::jsonb)='null'::jsonb or jsonb_typeof(p_payload->'items')<>'array'
  or jsonb_array_length(p_payload->'items')<1 or jsonb_array_length(p_payload->'items')>100 then raise exception 'INVALID_QUOTE_ITEMS'; end if;
 select * into v_settings from public.tenant_settings where tenant_id=v_tenant.id;
 v_machine_rate:=greatest(0,coalesce((v_settings.settings#>>'{pricing,machineRate}')::numeric,3000));
 v_setup_fee:=greatest(0,coalesce((v_settings.settings#>>'{pricing,setupFee}')::numeric,1000));
 v_support_base:=greatest(0,coalesce((v_settings.settings#>>'{pricing,supportBaseFee}')::numeric,500));
 v_support_rate:=greatest(0,coalesce((v_settings.settings#>>'{pricing,supportRate}')::numeric,20));
 v_minimum:=greatest(0,coalesce((v_settings.settings#>>'{pricing,minimumFee}')::numeric,3000));
 v_file_manifest:=coalesce(p_payload->'files','[]'::jsonb);
 if jsonb_typeof(v_file_manifest)<>'array' or jsonb_array_length(v_file_manifest)>100 then raise exception 'INVALID_QUOTE_FILES'; end if;
 if exists(select 1 from jsonb_array_elements(v_file_manifest) f
  where coalesce(f->>'pathname','') !~ ('^quotes/'||v_tenant.id::text||'/[a-zA-Z0-9._/-]+[.]stl$')
  or (f->>'pathname') like '%..%') then raise exception 'INVALID_QUOTE_FILES'; end if;
 select count(*) into v_recent from public.tenant_quote_rate_limits where tenant_id=v_tenant.id and ip_hash=p_ip_hash and action='tenant_quote_submit' and created_at>now()-interval '1 hour';
 if v_recent>=20 then raise exception 'QUOTE_RATE_LIMIT'; end if;
 insert into public.tenant_quote_rate_limits(tenant_id,ip_hash,action) values(v_tenant.id,p_ip_hash,'tenant_quote_submit');
 insert into public.quotes(tenant_id,quote_number,customer_name,customer_email,customer_phone,customer_notes,file_manifest,status,subtotal,total)
 values(v_tenant.id,'DL-'||to_char(now(),'YYMMDDHH24MISS')||'-'||upper(substr(encode(extensions.gen_random_bytes(3),'hex'),1,6)),
  left(btrim(p_payload->>'customerName'),100),nullif(left(btrim(p_payload->>'customerEmail'),254),''),
  nullif(left(btrim(p_payload->>'customerPhone'),30),''),left(coalesce(p_payload->>'notes',''),2000),
  v_file_manifest,'submitted',0,0) returning * into v_quote;
 for item in select * from jsonb_array_elements(p_payload->'items') loop
  v_material:=coalesce(item->>'material','PLA');
  if v_material not in ('PLA','PETG','ABS','PLA-CF','TPU') then raise exception 'INVALID_MATERIAL'; end if;
  select price_per_gram into v_rate from public.tenant_pricing where tenant_id=v_tenant.id and material=v_material;
  if not found then raise exception 'TENANT_PRICING_MISSING'; end if;
  v_grams:=greatest(0,coalesce((item->>'filamentGrams')::numeric,0));
  v_support_grams:=greatest(0,coalesce((item->>'supportGrams')::numeric,0));
  v_seconds:=greatest(0,coalesce((item->>'printSeconds')::numeric,coalesce((item->>'printMinutes')::numeric,0)*60));
  v_quantity:=greatest(1,least(100,coalesce((item->>'quantity')::integer,1)));
  v_support_handling:=case when item->>'supportHandling'='remove' then 'remove' else 'keep' end;
  v_raw:=v_grams*v_rate+(v_seconds/3600)*v_machine_rate+v_setup_fee+
    case when v_support_handling='remove' and v_support_grams>0 then v_support_base else 0 end+
    case when v_support_handling='remove' then v_support_grams*v_support_rate else 0 end;
  v_unit:=greatest(v_minimum,ceil(v_raw/100)*100);
  v_line:=v_unit*v_quantity; v_subtotal:=v_subtotal+v_line;
  insert into public.quote_items(tenant_id,quote_id,file_name,file_size_bytes,material,color,layer_height,infill_percent,
   supports,support_grams,support_handling,quantity,model_x_mm,model_y_mm,model_z_mm,filament_grams,print_minutes,print_seconds,unit_price,line_total)
  values(v_tenant.id,v_quote.id,left(coalesce(item->>'fileName','model'),255),greatest(0,coalesce((item->>'fileSizeBytes')::bigint,0)),
   v_material,coalesce(item->>'color','기본'),greatest(0.01,coalesce((item->>'layerHeight')::numeric,0.20)),
   greatest(0,least(100,coalesce((item->>'infillPercent')::integer,15))),coalesce((item->>'supports')::boolean,false),
   v_support_grams,v_support_handling,v_quantity,nullif(item->>'x','')::numeric,nullif(item->>'y','')::numeric,
   nullif(item->>'z','')::numeric,v_grams,ceil(v_seconds/60)::integer,v_seconds,v_unit,v_line);
 end loop;
 update public.quotes set subtotal=v_subtotal,total=v_subtotal where id=v_quote.id and tenant_id=v_tenant.id;
 return jsonb_build_object('ok',true,'quoteId',v_quote.id,'quoteNumber',v_quote.quote_number,'subtotal',v_subtotal,'total',v_subtotal);
end;
$function$
;

CREATE OR REPLACE FUNCTION public.tenant_signup(p_slug text, p_company_name text, p_email text, p_password text, p_plan_code text DEFAULT 'basic'::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_tenant public.tenants%rowtype;
  v_plan text := case when p_plan_code in ('basic','premium','premium_coupon') then p_plan_code else 'basic' end;
begin
  if p_slug is null or p_slug !~ '^[a-z0-9]{5,24}$'
     or p_slug in ('admin','operator','experience','subscribe','community','api','assets','src','public','_next') then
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
  insert into public.tenants(slug,company_name,admin_email,plan_code,status,subscription_status)
    values (p_slug,btrim(p_company_name),lower(btrim(p_email)),v_plan,'active','unpaid')
    returning * into v_tenant;
  insert into public.tenant_admin_credentials(tenant_id,password_hash)
    values(v_tenant.id,extensions.crypt(p_password,extensions.gen_salt('bf',12)));
  insert into public.tenant_settings(tenant_id,company_name,theme,settings)
    values(v_tenant.id,btrim(p_company_name),'light',
      '{"default_material":"PLA","infill_percent":15,"layer_height":0.2,"pricing":{"machineRate":3000,"setupFee":1000,"supportBaseFee":500,"supportRate":20,"minimumFee":3000}}'::jsonb);
  insert into public.tenant_subscriptions(tenant_id,plan_code,status,metadata)
    values(v_tenant.id,v_plan,'unpaid','{"payment_enabled":false}'::jsonb);
  insert into public.tenant_pricing(tenant_id,material,price_per_gram,price_per_minute,minimum_order_amount,currency)
    select v_tenant.id,m,
      case m when 'PLA' then 40 when 'PETG' then 45 when 'ABS' then 45 when 'PLA-CF' then 120 when 'TPU' then 100 else 0 end,
      0,0,'KRW' from unnest(array['PLA','PETG','ABS','PLA-CF','TPU']) m;
  insert into public.tenant_machines(tenant_id,machine_profile,display_name,is_default,settings)
    values(v_tenant.id,'Bambu Lab P2S 0.4 nozzle','Bambu Lab P2S',true,'{}'::jsonb);
  insert into public.platform_audit_logs(actor_type,actor_id,tenant_id,action,details)
    values('system','public-signup',v_tenant.id,'tenant.signup',jsonb_build_object('slug',v_tenant.slug,'plan',v_plan));
  return jsonb_build_object('ok',true,'tenantId',v_tenant.id,'accountName',v_tenant.slug,
    'companyName',v_tenant.company_name,'quoteUrl','/'||v_tenant.slug||'/',
    'adminUrl','/'||v_tenant.slug||'/admin/','subscriptionStatus','unpaid');
exception when unique_violation then
  raise exception 'ACCOUNT_NAME_TAKEN' using errcode='23505';
end;
$function$
;

CREATE OR REPLACE FUNCTION public.tenant_signup(p_slug text, p_company_name text, p_email text, p_password text, p_ip_hash text, p_plan_code text DEFAULT 'basic'::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_tenant public.tenants%rowtype;
  v_recent integer;
  v_plan text := case when p_plan_code in ('basic','premium','premium_coupon') then p_plan_code else 'basic' end;
begin
  if p_slug is null or p_slug !~ '^[a-z0-9]{5,24}$'
     or p_slug in ('admin','operator','experience','subscribe','community','api','assets','src','public','_next') then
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
  select count(*) into v_recent from public.tenant_quote_rate_limits where action='tenant_signup' and ip_hash=p_ip_hash and created_at>now()-interval '1 hour';
  if v_recent>=5 then raise exception 'SIGNUP_RATE_LIMIT'; end if;
  insert into public.tenants(slug,company_name,admin_email,plan_code,status,subscription_status)
    values (p_slug,btrim(p_company_name),lower(btrim(p_email)),v_plan,'active','unpaid')
    returning * into v_tenant;
  insert into public.tenant_admin_credentials(tenant_id,password_hash)
    values(v_tenant.id,extensions.crypt(p_password,extensions.gen_salt('bf',12)));
  insert into public.tenant_settings(tenant_id,company_name,theme,settings)
    values(v_tenant.id,btrim(p_company_name),'light',
      '{"default_material":"PLA","infill_percent":15,"layer_height":0.2,"pricing":{"machineRate":3000,"setupFee":1000,"supportBaseFee":500,"supportRate":20,"minimumFee":3000}}'::jsonb);
  insert into public.tenant_subscriptions(tenant_id,plan_code,status,metadata)
    values(v_tenant.id,v_plan,'unpaid','{"payment_enabled":false}'::jsonb);
  insert into public.tenant_pricing(tenant_id,material,price_per_gram,price_per_minute,minimum_order_amount,currency)
    select v_tenant.id,m,
      case m when 'PLA' then 40 when 'PETG' then 45 when 'ABS' then 45 when 'PLA-CF' then 120 when 'TPU' then 100 else 0 end,
      0,0,'KRW' from unnest(array['PLA','PETG','ABS','PLA-CF','TPU']) m;
  insert into public.tenant_machines(tenant_id,machine_profile,display_name,is_default,settings)
    values(v_tenant.id,'Bambu Lab P2S 0.4 nozzle','Bambu Lab P2S',true,'{}'::jsonb);
  insert into public.tenant_quote_rate_limits(tenant_id,ip_hash,action) values(v_tenant.id,p_ip_hash,'tenant_signup');
  insert into public.platform_audit_logs(actor_type,actor_id,tenant_id,action,details)
    values('system','public-signup',v_tenant.id,'tenant.signup',jsonb_build_object('slug',v_tenant.slug,'plan',v_plan));
  return jsonb_build_object('ok',true,'tenantId',v_tenant.id,'accountName',v_tenant.slug,
    'companyName',v_tenant.company_name,'quoteUrl','/'||v_tenant.slug||'/',
    'adminUrl','/'||v_tenant.slug||'/admin/','subscriptionStatus','unpaid');
exception when unique_violation then
  raise exception 'ACCOUNT_NAME_TAKEN' using errcode='23505';
end;
$function$
;

revoke all on function public.tenant_signup(text,text,text,text,text) from public,anon,authenticated;
revoke all on function public.tenant_signup(text,text,text,text,text,text) from public,anon,authenticated;
revoke all on function public.tenant_admin_login(text,text) from public,anon,authenticated;
revoke all on function public.tenant_admin_login(text,text,text) from public,anon,authenticated;
revoke all on function public.tenant_quote_submit(text,jsonb) from public,anon,authenticated;
revoke all on function public.tenant_quote_submit(text,jsonb,text) from public,anon,authenticated;
grant execute on function public.tenant_signup(text,text,text,text,text,text) to anon;
grant execute on function public.tenant_admin_login(text,text,text) to anon;
grant execute on function public.tenant_quote_submit(text,jsonb,text) to anon;