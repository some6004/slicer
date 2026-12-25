create or replace function public.tenant_admin_quote_file_authorize(p_token text,p_path text)
returns jsonb language plpgsql stable security definer set search_path=''
as $function$
declare v_context jsonb; v_id uuid; v_allowed boolean;
begin
 v_context:=public.tenant_admin_context(p_token);
 if coalesce((v_context->>'ok')::boolean,false)=false then return v_context; end if;
 v_id:=(v_context#>>'{tenant,id}')::uuid;
 if p_path is null or p_path !~ ('^quotes/'||v_id::text||'/[a-zA-Z0-9._/-]+[.]stl$') or p_path like '%..%' then
  return jsonb_build_object('ok',false,'error','FILE_NOT_AVAILABLE');
 end if;
 select exists(select 1 from public.quotes q
  where q.tenant_id=v_id and q.file_manifest @> jsonb_build_array(jsonb_build_object('pathname',p_path)))
 into v_allowed;
 return jsonb_build_object('ok',v_allowed,'error',case when v_allowed then null else 'FILE_NOT_AVAILABLE' end);
end;
$function$;
revoke all on function public.tenant_admin_quote_file_authorize(text,text) from public,authenticated;
grant execute on function public.tenant_admin_quote_file_authorize(text,text) to anon;