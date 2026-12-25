create or replace function public.blob_cleanup_mark_deleted(p_token text,p_paths text[])
returns integer language plpgsql security definer set search_path=''
as $function$
declare v_valid boolean; v_count integer:=0;
begin
 select exists(select 1 from public.platform_service_credentials where service_name='blob-cleanup'
  and token_hash=encode(extensions.digest(coalesce(p_token,''),'sha256'),'hex')) into v_valid;
 if not v_valid then raise exception 'CLEANUP_UNAUTHORIZED' using errcode='42501'; end if;
 if coalesce(array_length(p_paths,1),0)=0 then return 0; end if;
 update public.quotes q set file_manifest=coalesce((
  select jsonb_agg(f.value) from jsonb_array_elements(
   case when jsonb_typeof(q.file_manifest)='array' then q.file_manifest else '[]'::jsonb end
  ) f where not ((f.value->>'pathname')=any(p_paths))
 ),'[]'::jsonb)
 where exists(
  select 1 from jsonb_array_elements(
   case when jsonb_typeof(q.file_manifest)='array' then q.file_manifest else '[]'::jsonb end
  ) f where f.value->>'pathname'=any(p_paths)
 );
 get diagnostics v_count=row_count;
 return v_count;
end;
$function$;

create or replace function public.tenant_public_profile(p_slug text)
returns jsonb language sql stable security definer set search_path=''
as $function$
 select jsonb_build_object(
  'ok',true,
  'tenant',jsonb_build_object('slug',t.slug,'companyName',t.company_name,'status',t.status,'plan',t.plan_code,'subscriptionStatus',t.subscription_status),
  'settings',jsonb_build_object(
    'englishName',s.english_name,'logoUrl',s.logo_url,'theme',s.theme,
    'settings',coalesce(s.settings,'{}'::jsonb) ||
      jsonb_build_object('contact',coalesce(s.settings->'contact','{}'::jsonb)-'notificationEmail')
  ),
  'pricing',coalesce((select jsonb_agg(jsonb_build_object('material',p.material,'pricePerGram',p.price_per_gram,
    'pricePerMinute',p.price_per_minute,'minimumOrderAmount',p.minimum_order_amount,'currency',p.currency))
    from public.tenant_pricing p where p.tenant_id=t.id),'[]'::jsonb),
  'machine',(select jsonb_build_object('profile',m.machine_profile,'name',m.display_name,'settings',m.settings)
    from public.tenant_machines m where m.tenant_id=t.id and m.is_default limit 1)
 )
 from public.tenants t join public.tenant_settings s on s.tenant_id=t.id
 where t.slug=p_slug and t.status='active' and t.subscription_status in ('active','trial')
$function$;
revoke all on function public.blob_cleanup_mark_deleted(text,text[]) from public,authenticated;
revoke all on function public.tenant_public_profile(text) from public,authenticated;
grant execute on function public.blob_cleanup_mark_deleted(text,text[]) to anon;
grant execute on function public.tenant_public_profile(text) to anon;
