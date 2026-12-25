create or replace function public.blob_cleanup_tenant_ids(p_token text)
returns jsonb language plpgsql stable security definer set search_path=''
as $function$
declare v_valid boolean; v_env text; v_ids jsonb;
begin
 v_env:=private.require_danchu_runtime();
 select exists(select 1 from public.platform_service_credentials
  where service_name='blob-cleanup'
  and token_hash=encode(extensions.digest(coalesce(p_token,''),'sha256'),'hex')) into v_valid;
 if not v_valid then raise exception 'CLEANUP_UNAUTHORIZED' using errcode='42501'; end if;
 select coalesce(jsonb_agg(id),'[]'::jsonb) into v_ids
 from public.tenants where environment=v_env;
 return v_ids;
end;
$function$;

create or replace function public.blob_cleanup_active_paths(p_token text)
returns jsonb language plpgsql stable security definer set search_path=''
as $function$
declare v_valid boolean; v_env text; v_paths jsonb;
begin
 v_env:=private.require_danchu_runtime();
 select exists(select 1 from public.platform_service_credentials
  where service_name='blob-cleanup'
  and token_hash=encode(extensions.digest(coalesce(p_token,''),'sha256'),'hex')) into v_valid;
 if not v_valid then raise exception 'CLEANUP_UNAUTHORIZED' using errcode='42501'; end if;
 select coalesce(jsonb_agg(distinct f->>'pathname'),'[]'::jsonb) into v_paths
 from public.quotes q join public.tenants t on t.id=q.tenant_id
 cross join lateral jsonb_array_elements(
  case when jsonb_typeof(q.file_manifest)='array' then q.file_manifest else '[]'::jsonb end
 ) f
 where t.environment=v_env and q.status='accepted' and q.confirmed_at is not null
  and q.confirmed_at>now()-interval '7 days'
  and coalesce(f->>'pathname','') ~ ('^quotes/'||q.tenant_id::text||'/[a-zA-Z0-9._/-]+[.]stl$')
  and (f->>'pathname') not like '%..%';
 return v_paths;
end;
$function$;

create or replace function public.blob_cleanup_mark_deleted(p_token text,p_paths text[])
returns integer language plpgsql security definer set search_path=''
as $function$
declare v_valid boolean; v_env text; v_count integer:=0;
begin
 v_env:=private.require_danchu_runtime();
 select exists(select 1 from public.platform_service_credentials
  where service_name='blob-cleanup'
  and token_hash=encode(extensions.digest(coalesce(p_token,''),'sha256'),'hex')) into v_valid;
 if not v_valid then raise exception 'CLEANUP_UNAUTHORIZED' using errcode='42501'; end if;
 if coalesce(array_length(p_paths,1),0)=0 then return 0; end if;
 update public.quotes q set file_manifest=coalesce((
  select jsonb_agg(f.value) from jsonb_array_elements(
   case when jsonb_typeof(q.file_manifest)='array' then q.file_manifest else '[]'::jsonb end
  ) f where not ((f.value->>'pathname')=any(p_paths))
 ),'[]'::jsonb)
 from public.tenants t
 where t.id=q.tenant_id and t.environment=v_env
 and exists(select 1 from jsonb_array_elements(
  case when jsonb_typeof(q.file_manifest)='array' then q.file_manifest else '[]'::jsonb end
 ) f where f.value->>'pathname'=any(p_paths));
 get diagnostics v_count=row_count;
 return v_count;
end;
$function$;
revoke all on function public.blob_cleanup_tenant_ids(text) from public,authenticated;
revoke all on function public.blob_cleanup_active_paths(text) from public,authenticated;
revoke all on function public.blob_cleanup_mark_deleted(text,text[]) from public,authenticated;
grant execute on function public.blob_cleanup_tenant_ids(text) to anon;
grant execute on function public.blob_cleanup_active_paths(text) to anon;
grant execute on function public.blob_cleanup_mark_deleted(text,text[]) to anon;
