-- Recorded live tenant authentication and quote-isolation RPC definitions.
CREATE OR REPLACE FUNCTION public.tenant_admin_context(p_token text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_tenant public.tenants%rowtype; v_credential public.tenant_admin_credentials%rowtype;
 v_settings public.tenant_settings%rowtype; v_sub public.tenant_subscriptions%rowtype;
 v_machine jsonb; v_pricing jsonb;
begin
 select t.* into v_tenant
 from public.tenant_admin_sessions s join public.tenants t on t.id=s.tenant_id
 join public.tenant_admin_credentials c on c.tenant_id=t.id and c.password_version=s.password_version
 where s.token_hash=encode(extensions.digest(coalesce(p_token,''),'sha256'),'hex')
 and s.revoked_at is null and s.expires_at>now() and t.status='active';
 if not found then return jsonb_build_object('ok',false,'error','ADMIN_SESSION_EXPIRED'); end if;
 select * into v_settings from public.tenant_settings where tenant_id=v_tenant.id;
 select * into v_sub from public.tenant_subscriptions where tenant_id=v_tenant.id;
 select jsonb_build_object('id',m.id,'profile',m.machine_profile,'name',m.display_name,'settings',m.settings)
 into v_machine from public.tenant_machines m where m.tenant_id=v_tenant.id and m.is_default limit 1;
 select coalesce(jsonb_agg(jsonb_build_object('material',p.material,'pricePerGram',p.price_per_gram,
  'pricePerMinute',p.price_per_minute,'minimumOrderAmount',p.minimum_order_amount,'currency',p.currency)), '[]'::jsonb)
 into v_pricing from public.tenant_pricing p where p.tenant_id=v_tenant.id;
 return jsonb_build_object('ok',true,'tenant',jsonb_build_object('id',v_tenant.id,'slug',v_tenant.slug,
  'companyName',v_tenant.company_name,'email',v_tenant.admin_email,'plan',v_tenant.plan_code,
  'status',v_tenant.status,'subscriptionStatus',v_tenant.subscription_status,'appVersion',v_tenant.app_version),
  'settings',to_jsonb(v_settings),'subscription',to_jsonb(v_sub),'machine',v_machine,'pricing',v_pricing);
end;
$function$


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


CREATE OR REPLACE FUNCTION public.tenant_admin_logout(p_token text)
 RETURNS boolean
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
 update public.tenant_admin_sessions set revoked_at=now()
 where token_hash=encode(extensions.digest(coalesce(p_token,''),'sha256'),'hex') and revoked_at is null
 returning true
$function$


CREATE OR REPLACE FUNCTION public.tenant_admin_machine_update(p_token text, p_profile text, p_display_name text, p_settings jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_context jsonb; v_id uuid;
begin
 v_context:=public.tenant_admin_context(p_token);
 if coalesce((v_context->>'ok')::boolean,false)=false then return v_context; end if;
 if p_profile is null or length(p_profile)>160 then raise exception 'INVALID_MACHINE_PROFILE'; end if;
 v_id:=(v_context#>>'{tenant,id}')::uuid;
 update public.tenant_machines set is_default=false where tenant_id=v_id;
 insert into public.tenant_machines(tenant_id,machine_profile,display_name,is_default,settings,updated_at)
 values(v_id,p_profile,coalesce(nullif(p_display_name,''),p_profile),true,coalesce(p_settings,'{}'::jsonb),now())
 on conflict(tenant_id,machine_profile) do update set display_name=excluded.display_name,is_default=true,
  settings=excluded.settings,updated_at=now();
 return jsonb_build_object('ok',true);
end;
$function$


CREATE OR REPLACE FUNCTION public.tenant_admin_password_change(p_token text, p_current_password text, p_new_password text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_context jsonb; v_id uuid; v_credential public.tenant_admin_credentials%rowtype;
begin
 v_context:=public.tenant_admin_context(p_token);
 if coalesce((v_context->>'ok')::boolean,false)=false then return v_context; end if;
 if p_new_password is null or length(p_new_password)<10 or length(p_new_password)>128 then raise exception 'PASSWORD_LENGTH'; end if;
 v_id:=(v_context#>>'{tenant,id}')::uuid;
 select * into v_credential from public.tenant_admin_credentials where tenant_id=v_id for update;
 if extensions.crypt(coalesce(p_current_password,''),v_credential.password_hash)<>v_credential.password_hash then
  return jsonb_build_object('ok',false,'error','CURRENT_PASSWORD_INVALID');
 end if;
 update public.tenant_admin_credentials set password_hash=extensions.crypt(p_new_password,extensions.gen_salt('bf',12)),
  temporary_password_expires_at=null,password_version=password_version+1,password_changed_at=now(),updated_at=now()
 where tenant_id=v_id;
 update public.tenant_admin_sessions set revoked_at=now() where tenant_id=v_id and revoked_at is null;
 return jsonb_build_object('ok',true);
end;
$function$


CREATE OR REPLACE FUNCTION public.tenant_admin_pricing_update(p_token text, p_pricing jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_context jsonb; v_id uuid; item jsonb;
begin
 v_context:=public.tenant_admin_context(p_token);
 if coalesce((v_context->>'ok')::boolean,false)=false then return v_context; end if;
 v_id:=(v_context#>>'{tenant,id}')::uuid;
 if jsonb_typeof(p_pricing)<>'array' or jsonb_array_length(p_pricing)>20 then raise exception 'INVALID_PRICING'; end if;
 for item in select * from jsonb_array_elements(p_pricing) loop
  if item->>'material' not in ('PLA','PETG','ABS','PLA-CF','TPU') then raise exception 'INVALID_MATERIAL'; end if;
  insert into public.tenant_pricing(tenant_id,material,price_per_gram,price_per_minute,minimum_order_amount,currency,updated_at)
  values(v_id,item->>'material',greatest(0,coalesce((item->>'pricePerGram')::numeric,0)),
   greatest(0,coalesce((item->>'pricePerMinute')::numeric,0)),
   greatest(0,coalesce((item->>'minimumOrderAmount')::numeric,0)),'KRW',now())
  on conflict(tenant_id,material) do update set price_per_gram=excluded.price_per_gram,
   price_per_minute=excluded.price_per_minute,minimum_order_amount=excluded.minimum_order_amount,updated_at=now();
 end loop;
 return jsonb_build_object('ok',true);
end;
$function$


CREATE OR REPLACE FUNCTION public.tenant_admin_pricing_update(p_token text, p_pricing jsonb, p_pricing_details jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_context jsonb; v_id uuid; item jsonb;
begin
 v_context:=public.tenant_admin_context(p_token);
 if coalesce((v_context->>'ok')::boolean,false)=false then return v_context; end if;
 v_id:=(v_context#>>'{tenant,id}')::uuid;
 if jsonb_typeof(p_pricing)<>'array' or jsonb_array_length(p_pricing)>20 then raise exception 'INVALID_PRICING'; end if;
 for item in select * from jsonb_array_elements(p_pricing) loop
  if item->>'material' not in ('PLA','PETG','ABS','PLA-CF','TPU') then raise exception 'INVALID_MATERIAL'; end if;
  insert into public.tenant_pricing(tenant_id,material,price_per_gram,price_per_minute,minimum_order_amount,currency,updated_at)
  values(v_id,item->>'material',greatest(0,coalesce((item->>'pricePerGram')::numeric,0)),
   greatest(0,coalesce((item->>'pricePerMinute')::numeric,0)),
   greatest(0,coalesce((item->>'minimumOrderAmount')::numeric,0)),'KRW',now())
  on conflict(tenant_id,material) do update set price_per_gram=excluded.price_per_gram,
   price_per_minute=excluded.price_per_minute,minimum_order_amount=excluded.minimum_order_amount,updated_at=now();
 end loop;
 update public.tenant_settings set settings=jsonb_set(coalesce(settings,'{}'::jsonb),'{pricing}',coalesce(p_pricing_details,'{}'::jsonb),true),updated_at=now()
 where tenant_id=v_id;
 return jsonb_build_object('ok',true);
end;
$function$


CREATE OR REPLACE FUNCTION public.tenant_admin_quotes(p_token text, p_limit integer DEFAULT 100)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_context jsonb; v_id uuid; v_quotes jsonb;
begin
 v_context:=public.tenant_admin_context(p_token);
 if coalesce((v_context->>'ok')::boolean,false)=false then return v_context; end if;
 v_id:=(v_context#>>'{tenant,id}')::uuid;
 select coalesce(jsonb_agg(jsonb_build_object('id',q.id,'quoteNumber',q.quote_number,'customerName',q.customer_name,
  'customerEmail',q.customer_email,'customerPhone',q.customer_phone,'notes',q.customer_notes,'status',q.status,
  'subtotal',q.subtotal,'total',q.total,'createdAt',q.created_at,'files',q.file_manifest,
  'items',(select coalesce(jsonb_agg(jsonb_build_object('fileName',i.file_name,'material',i.material,'color',i.color,
   'layerHeight',i.layer_height,'infillPercent',i.infill_percent,'supports',i.supports,'quantity',i.quantity,
   'x',i.model_x_mm,'y',i.model_y_mm,'z',i.model_z_mm,'filamentGrams',i.filament_grams,
   'printMinutes',i.print_minutes,'unitPrice',i.unit_price,'lineTotal',i.line_total)),'[]'::jsonb)
   from public.quote_items i where i.quote_id=q.id and i.tenant_id=v_id)
 ) order by q.created_at desc),'[]'::jsonb) into v_quotes from (
  select * from public.quotes where tenant_id=v_id order by created_at desc limit greatest(1,least(200,coalesce(p_limit,100)))
 ) q;
 return jsonb_build_object('ok',true,'quotes',v_quotes);
end;
$function$


CREATE OR REPLACE FUNCTION public.tenant_admin_settings_update(p_token text, p_payload jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_context jsonb; v_id uuid; v_company text;
begin
 v_context:=public.tenant_admin_context(p_token);
 if coalesce((v_context->>'ok')::boolean,false)=false then return v_context; end if;
 v_id:=(v_context#>>'{tenant,id}')::uuid;
 v_company:=coalesce(nullif(btrim(p_payload->>'companyName'),''),v_context#>>'{tenant,companyName}');
 if length(v_company) not between 2 and 100 then raise exception 'INVALID_COMPANY_NAME'; end if;
 update public.tenants set company_name=v_company,updated_at=now() where id=v_id;
 insert into public.tenant_settings(tenant_id,company_name,english_name,logo_url,theme,settings,updated_at)
 values(v_id,v_company,nullif(btrim(p_payload->>'englishName'),''),nullif(p_payload->>'logoUrl',''),
  case when p_payload->>'theme'='dark' then 'dark' else 'light' end,
  coalesce(p_payload->'settings','{}'::jsonb),now())
 on conflict(tenant_id) do update set company_name=excluded.company_name,english_name=excluded.english_name,
  logo_url=excluded.logo_url,theme=excluded.theme,settings=excluded.settings,updated_at=now();
 return jsonb_build_object('ok',true,'companyName',v_company);
end;
$function$


CREATE OR REPLACE FUNCTION public.tenant_public_profile(p_slug text)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select jsonb_build_object('ok',true,'tenant',jsonb_build_object('slug',t.slug,'companyName',t.company_name,
  'status',t.status,'plan',t.plan_code,'subscriptionStatus',t.subscription_status),
  'settings',jsonb_build_object('englishName',s.english_name,'logoUrl',s.logo_url,'theme',s.theme,'settings',s.settings),
  'pricing',coalesce((select jsonb_agg(jsonb_build_object('material',p.material,'pricePerGram',p.price_per_gram,
   'pricePerMinute',p.price_per_minute,'minimumOrderAmount',p.minimum_order_amount,'currency',p.currency))
   from public.tenant_pricing p where p.tenant_id=t.id),'[]'::jsonb),
  'machine',(select jsonb_build_object('profile',m.machine_profile,'name',m.display_name,'settings',m.settings)
   from public.tenant_machines m where m.tenant_id=t.id and m.is_default limit 1))
 from public.tenants t join public.tenant_settings s on s.tenant_id=t.id
 where t.slug=p_slug and t.status='active' and t.subscription_status in ('active','trial')
$function$


CREATE OR REPLACE FUNCTION public.tenant_quote_submit(p_slug text, p_payload jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_tenant public.tenants%rowtype; v_quote public.quotes%rowtype; item jsonb;
begin
 select * into v_tenant from public.tenants where slug=p_slug and status='active'
 and subscription_status in ('active','trial');
 if not found then raise exception 'TENANT_NOT_AVAILABLE'; end if;
 if length(btrim(coalesce(p_payload->>'customerName','')))<1 or length(btrim(coalesce(p_payload->>'customerName','')))>100 then
  raise exception 'CUSTOMER_NAME_REQUIRED';
 end if;
 if coalesce(p_payload->'items','null'::jsonb)='null'::jsonb or jsonb_typeof(p_payload->'items')<>'array'
  or jsonb_array_length(p_payload->'items')<1 or jsonb_array_length(p_payload->'items')>100 then raise exception 'INVALID_QUOTE_ITEMS'; end if;
 insert into public.quotes(tenant_id,quote_number,customer_name,customer_email,customer_phone,customer_notes,file_manifest,status,subtotal,total)
 values(v_tenant.id,'DL-'||to_char(now(),'YYMMDDHH24MISS')||'-'||upper(substr(encode(extensions.gen_random_bytes(3),'hex'),1,6)),
  left(btrim(p_payload->>'customerName'),100),nullif(left(btrim(p_payload->>'customerEmail'),254), ''),
  nullif(left(btrim(p_payload->>'customerPhone'),30),''),left(coalesce(p_payload->>'notes',''),2000),
  coalesce(p_payload->'files','[]'::jsonb),'submitted',
  greatest(0,coalesce((p_payload->>'subtotal')::numeric,0)),greatest(0,coalesce((p_payload->>'total')::numeric,0))
 ) returning * into v_quote;
 for item in select * from jsonb_array_elements(p_payload->'items') loop
  insert into public.quote_items(tenant_id,quote_id,file_name,file_size_bytes,material,color,layer_height,infill_percent,
   supports,quantity,model_x_mm,model_y_mm,model_z_mm,filament_grams,print_minutes,unit_price,line_total)
  values(v_tenant.id,v_quote.id,left(coalesce(item->>'fileName','model'),255),greatest(0,coalesce((item->>'fileSizeBytes')::bigint,0)),
   coalesce(item->>'material','PLA'),coalesce(item->>'color','기본'),greatest(0.01,coalesce((item->>'layerHeight')::numeric,0.20)),
   greatest(0,least(100,coalesce((item->>'infillPercent')::integer,15))),coalesce((item->>'supports')::boolean,false),
   greatest(1,least(999,coalesce((item->>'quantity')::integer,1))),
   nullif(item->>'x','')::numeric,nullif(item->>'y','')::numeric,nullif(item->>'z','')::numeric,
   nullif(item->>'filamentGrams','')::numeric,nullif(item->>'printMinutes','')::integer,
   greatest(0,coalesce((item->>'unitPrice')::numeric,0)),greatest(0,coalesce((item->>'lineTotal')::numeric,0)));
 end loop;
 return jsonb_build_object('ok',true,'quoteId',v_quote.id,'quoteNumber',v_quote.quote_number);
end;
$function$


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
    values(v_tenant.id,btrim(p_company_name),'light','{"default_material":"PLA","infill_percent":15,"layer_height":0.2}'::jsonb);
  insert into public.tenant_subscriptions(tenant_id,plan_code,status,metadata)
    values(v_tenant.id,v_plan,'unpaid','{"payment_enabled":false}'::jsonb);
  insert into public.tenant_pricing(tenant_id,material,price_per_gram,price_per_minute,minimum_order_amount,currency)
    select v_tenant.id,m,0,0,0,'KRW' from unnest(array['PLA','PETG','ABS','PLA-CF','TPU']) m;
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

revoke all on function public.tenant_signup(text,text,text,text,text) from public,authenticated;
revoke all on function public.tenant_admin_login(text,text) from public,authenticated;
revoke all on function public.tenant_admin_context(text) from public,authenticated;
revoke all on function public.tenant_public_profile(text) from public,authenticated;
revoke all on function public.tenant_admin_settings_update(text,jsonb) from public,authenticated;
revoke all on function public.tenant_admin_pricing_update(text,jsonb,jsonb) from public,authenticated;
revoke all on function public.tenant_admin_machine_update(text,text,text,jsonb) from public,authenticated;
revoke all on function public.tenant_admin_logout(text) from public,authenticated;
revoke all on function public.tenant_admin_password_change(text,text,text) from public,authenticated;
revoke all on function public.tenant_quote_submit(text,jsonb) from public,authenticated;
revoke all on function public.tenant_admin_quotes(text,integer) from public,authenticated;
grant execute on function public.tenant_signup(text,text,text,text,text) to anon;
grant execute on function public.tenant_admin_login(text,text) to anon;
grant execute on function public.tenant_admin_context(text) to anon;
grant execute on function public.tenant_public_profile(text) to anon;
grant execute on function public.tenant_admin_settings_update(text,jsonb) to anon;
grant execute on function public.tenant_admin_pricing_update(text,jsonb,jsonb) to anon;
grant execute on function public.tenant_admin_machine_update(text,text,text,jsonb) to anon;
grant execute on function public.tenant_admin_logout(text) to anon;
grant execute on function public.tenant_admin_password_change(text,text,text) to anon;
grant execute on function public.tenant_quote_submit(text,jsonb) to anon;
grant execute on function public.tenant_admin_quotes(text,integer) to anon;