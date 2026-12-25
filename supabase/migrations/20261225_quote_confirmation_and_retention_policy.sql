-- Quote confirmation controls retention for uploaded tenant model files.
alter table public.quotes add column if not exists confirmed_at timestamptz;

create table if not exists public.platform_service_credentials (
 service_name text primary key, token_hash text not null, updated_at timestamptz not null default now()
);
alter table public.platform_service_credentials enable row level security;
revoke all on public.platform_service_credentials from anon,authenticated;
grant all on public.platform_service_credentials to service_role;
insert into public.platform_service_credentials(service_name,token_hash)
values('blob-cleanup','818449081decf3e2d34935e3d1a128d98b375a341d600be53126ab576fa1d9e1')
on conflict(service_name) do update set token_hash=excluded.token_hash,updated_at=now();

create or replace function public.tenant_admin_quote_status_update(p_token text,p_quote_id uuid,p_status text)
returns jsonb language plpgsql security definer set search_path=''
as $function$
declare v_context jsonb; v_tenant_id uuid; v_quote public.quotes%rowtype;
begin
 v_context:=public.tenant_admin_context(p_token);
 if coalesce((v_context->>'ok')::boolean,false)=false then return v_context; end if;
 if p_status not in ('submitted','reviewing','accepted','rejected') then raise exception 'INVALID_QUOTE_STATUS' using errcode='22023'; end if;
 v_tenant_id:=(v_context#>>'{tenant,id}')::uuid;
 update public.quotes set status=p_status,confirmed_at=case when p_status='accepted' then coalesce(confirmed_at,now()) else null end
 where id=p_quote_id and tenant_id=v_tenant_id returning * into v_quote;
 if not found then return jsonb_build_object('ok',false,'error','QUOTE_NOT_FOUND'); end if;
 insert into public.platform_audit_logs(actor_type,actor_id,tenant_id,action,details)
 values('tenant_admin',v_tenant_id::text,v_tenant_id,'quote.status_update',jsonb_build_object('quoteId',v_quote.id,'status',v_quote.status,'confirmedAt',v_quote.confirmed_at));
 return jsonb_build_object('ok',true,'quoteId',v_quote.id,'status',v_quote.status,'confirmedAt',v_quote.confirmed_at);
end;
$function$;

create or replace function public.blob_cleanup_active_paths(p_token text)
returns jsonb language plpgsql stable security definer set search_path=''
as $function$
declare v_valid boolean; v_paths jsonb;
begin
 select exists(select 1 from public.platform_service_credentials where service_name='blob-cleanup'
  and token_hash=encode(extensions.digest(coalesce(p_token,''),'sha256'),'hex')) into v_valid;
 if not v_valid then raise exception 'CLEANUP_UNAUTHORIZED' using errcode='42501'; end if;
 select coalesce(jsonb_agg(distinct f->>'pathname'),'[]'::jsonb) into v_paths
 from public.quotes q cross join lateral jsonb_array_elements(
  case when jsonb_typeof(q.file_manifest)='array' then q.file_manifest else '[]'::jsonb end
 ) f
 where q.status='accepted' and q.confirmed_at is not null and q.confirmed_at>now()-interval '7 days'
  and coalesce(f->>'pathname','') ~ ('^quotes/'||q.tenant_id::text||'/[a-zA-Z0-9._/-]+[.]stl$')
  and (f->>'pathname') not like '%..%';
 return v_paths;
end;
$function$;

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
 ),'[]'::jsonb) where q.file_manifest ?| p_paths;
 get diagnostics v_count=row_count;
 return v_count;
end;
$function$;

revoke all on function public.tenant_admin_quote_status_update(text,uuid,text) from public,authenticated;
grant execute on function public.tenant_admin_quote_status_update(text,uuid,text) to anon;
revoke all on function public.blob_cleanup_active_paths(text) from public,authenticated;
revoke all on function public.blob_cleanup_mark_deleted(text,text[]) from public,authenticated;
grant execute on function public.blob_cleanup_active_paths(text) to anon;
grant execute on function public.blob_cleanup_mark_deleted(text,text[]) to anon;
