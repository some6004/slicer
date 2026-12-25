create or replace function public.tenant_admin_reset_start(p_slug text,p_email text,p_code text,p_ip_hash text)
returns jsonb language plpgsql security definer set search_path=''
as $function$
declare v_tenant public.tenants%rowtype; v_recent integer;
begin
 select * into v_tenant from public.tenants where slug=p_slug and status='active';
 if not found or lower(v_tenant.admin_email)<>lower(coalesce(p_email,'')) then
  return jsonb_build_object('ok',true,'shouldSend',false);
 end if;
 select count(*) into v_recent from public.tenant_quote_rate_limits
  where action='admin_reset' and ip_hash=p_ip_hash and created_at>now()-interval '1 hour';
 if v_recent>=3 then return jsonb_build_object('ok',true,'shouldSend',false); end if;
 insert into public.tenant_quote_rate_limits(tenant_id,ip_hash,action)
  values(v_tenant.id,p_ip_hash,'admin_reset');
 delete from public.tenant_password_resets where tenant_id=v_tenant.id and (expires_at<now() or used_at is not null);
 insert into public.tenant_password_resets(tenant_id,temporary_password_hash,expires_at)
  values(v_tenant.id,extensions.crypt(p_code,extensions.gen_salt('bf',10)),now()+interval '10 minutes');
 return jsonb_build_object('ok',true,'shouldSend',true);
end;
$function$;
revoke all on function public.tenant_admin_reset_start(text,text,text,text) from public,authenticated;
grant execute on function public.tenant_admin_reset_start(text,text,text,text) to anon;