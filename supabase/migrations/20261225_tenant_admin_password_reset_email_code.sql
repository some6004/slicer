create or replace function public.tenant_admin_reset_start(p_slug text,p_email text,p_code text,p_ip_hash text)
returns jsonb language plpgsql security definer set search_path=''
as $function$
declare v_tenant public.tenants%rowtype; v_recent integer;
begin
 select * into v_tenant from public.tenants where slug=p_slug and status='active';
 if not found or lower(v_tenant.admin_email)<>lower(coalesce(p_email,'')) then return jsonb_build_object('ok',true); end if;
 select count(*) into v_recent from public.tenant_quote_rate_limits
  where action='admin_reset' and ip_hash=p_ip_hash and created_at>now()-interval '1 hour';
 if v_recent>=3 then return jsonb_build_object('ok',false,'error','RESET_RATE_LIMIT'); end if;
 insert into public.tenant_quote_rate_limits(tenant_id,ip_hash,action) values(v_tenant.id,p_ip_hash,'admin_reset');
 delete from public.tenant_password_resets where tenant_id=v_tenant.id and (expires_at<now() or used_at is not null);
 insert into public.tenant_password_resets(tenant_id,temporary_password_hash,expires_at)
  values(v_tenant.id,extensions.crypt(p_code,extensions.gen_salt('bf',10)),now()+interval '10 minutes');
 return jsonb_build_object('ok',true);
end;
$function$;

create or replace function public.tenant_admin_reset_finish(p_slug text,p_email text,p_code text,p_new_password text)
returns jsonb language plpgsql security definer set search_path=''
as $function$
declare v_tenant public.tenants%rowtype; v_reset public.tenant_password_resets%rowtype;
begin
 if p_new_password is null or length(p_new_password)<10 or length(p_new_password)>128 then
  return jsonb_build_object('ok',false,'error','PASSWORD_LENGTH');
 end if;
 select * into v_tenant from public.tenants where slug=p_slug and lower(admin_email)=lower(coalesce(p_email,'')) and status='active';
 if not found then return jsonb_build_object('ok',false,'error','RESET_CODE_INVALID'); end if;
 select * into v_reset from public.tenant_password_resets where tenant_id=v_tenant.id and used_at is null and expires_at>now()
  order by created_at desc limit 1 for update;
 if not found or extensions.crypt(coalesce(p_code,''),v_reset.temporary_password_hash)<>v_reset.temporary_password_hash then
  return jsonb_build_object('ok',false,'error','RESET_CODE_INVALID');
 end if;
 update public.tenant_admin_credentials set password_hash=extensions.crypt(p_new_password,extensions.gen_salt('bf',12)),
  temporary_password_expires_at=null,password_version=password_version+1,password_changed_at=now(),updated_at=now()
 where tenant_id=v_tenant.id;
 update public.tenant_admin_sessions set revoked_at=now() where tenant_id=v_tenant.id and revoked_at is null;
 update public.tenant_password_resets set used_at=now() where id=v_reset.id;
 return jsonb_build_object('ok',true);
end;
$function$;
revoke all on function public.tenant_admin_reset_start(text,text,text,text) from public,authenticated;
revoke all on function public.tenant_admin_reset_finish(text,text,text,text) from public,authenticated;
grant execute on function public.tenant_admin_reset_start(text,text,text,text) to anon;
grant execute on function public.tenant_admin_reset_finish(text,text,text,text) to anon;