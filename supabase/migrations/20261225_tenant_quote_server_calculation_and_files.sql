alter table public.quote_items add column if not exists support_grams numeric not null default 0;
alter table public.quote_items add column if not exists support_handling text not null default 'keep' check (support_handling in ('remove','keep'));
alter table public.quote_items add column if not exists print_seconds numeric not null default 0;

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
$function$;

create or replace function public.tenant_public_profile(p_slug text)
returns jsonb language sql stable security definer set search_path=''
as $function$
 select jsonb_build_object('ok',true,'tenant',jsonb_build_object('id',t.id,'slug',t.slug,'companyName',t.company_name,
  'status',t.status,'plan',t.plan_code,'subscriptionStatus',t.subscription_status),
  'settings',jsonb_build_object('englishName',s.english_name,'logoUrl',s.logo_url,'theme',s.theme,'settings',s.settings),
  'pricing',coalesce((select jsonb_agg(jsonb_build_object('material',p.material,'pricePerGram',p.price_per_gram,
   'pricePerMinute',p.price_per_minute,'minimumOrderAmount',p.minimum_order_amount,'currency',p.currency))
   from public.tenant_pricing p where p.tenant_id=t.id),'[]'::jsonb),
  'machine',(select jsonb_build_object('profile',m.machine_profile,'name',m.display_name,'settings',m.settings)
   from public.tenant_machines m where m.tenant_id=t.id and m.is_default limit 1))
 from public.tenants t join public.tenant_settings s on s.tenant_id=t.id
 where t.slug=p_slug and t.status='active' and t.subscription_status in ('active','trial')
$function$;

create or replace function public.tenant_quote_submit(p_slug text,p_payload jsonb)
returns jsonb language plpgsql security definer set search_path=''
as $function$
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
$function$;

create or replace function public.tenant_admin_quotes(p_token text,p_limit integer default 100)
returns jsonb language plpgsql stable security definer set search_path=''
as $function$
declare v_context jsonb; v_id uuid; v_quotes jsonb;
begin
 v_context:=public.tenant_admin_context(p_token);
 if coalesce((v_context->>'ok')::boolean,false)=false then return v_context; end if;
 v_id:=(v_context#>>'{tenant,id}')::uuid;
 select coalesce(jsonb_agg(jsonb_build_object('id',q.id,'quoteNumber',q.quote_number,'customerName',q.customer_name,
  'customerEmail',q.customer_email,'customerPhone',q.customer_phone,'notes',q.customer_notes,'status',q.status,
  'subtotal',q.subtotal,'total',q.total,'createdAt',q.created_at,'files',q.file_manifest,
  'items',(select coalesce(jsonb_agg(jsonb_build_object('fileName',i.file_name,'material',i.material,'color',i.color,
   'layerHeight',i.layer_height,'infillPercent',i.infill_percent,'supports',i.supports,'supportGrams',i.support_grams,
   'supportHandling',i.support_handling,'quantity',i.quantity,'x',i.model_x_mm,'y',i.model_y_mm,'z',i.model_z_mm,
   'filamentGrams',i.filament_grams,'printMinutes',i.print_minutes,'printSeconds',i.print_seconds,
   'unitPrice',i.unit_price,'lineTotal',i.line_total)),'[]'::jsonb)
   from public.quote_items i where i.quote_id=q.id and i.tenant_id=v_id)
 ) order by q.created_at desc),'[]'::jsonb) into v_quotes from (
  select * from public.quotes where tenant_id=v_id order by created_at desc limit greatest(1,least(200,coalesce(p_limit,100)))
 ) q;
 return jsonb_build_object('ok',true,'quotes',v_quotes);
end;
$function$;

revoke all on function public.tenant_public_profile(text) from public,authenticated;
revoke all on function public.tenant_quote_submit(text,jsonb) from public,authenticated;
revoke all on function public.tenant_admin_quotes(text,integer) from public,authenticated;
grant execute on function public.tenant_public_profile(text) to anon;
grant execute on function public.tenant_quote_submit(text,jsonb) to anon;
grant execute on function public.tenant_admin_quotes(text,integer) to anon;