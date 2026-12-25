create or replace function public.tenant_admin_pricing_update(p_token text,p_pricing jsonb,p_pricing_details jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path=''
as $function$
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
   greatest(0,coalesce((item->>'pricePerMinute')::numeric,0)),greatest(0,coalesce((item->>'minimumOrderAmount')::numeric,0)),'KRW',now())
  on conflict(tenant_id,material) do update set price_per_gram=excluded.price_per_gram,
   price_per_minute=excluded.price_per_minute,minimum_order_amount=excluded.minimum_order_amount,updated_at=now();
 end loop;
 update public.tenant_settings set settings=jsonb_set(coalesce(settings,'{}'::jsonb),'{pricing}',coalesce(p_pricing_details,'{}'::jsonb),true),updated_at=now()
 where tenant_id=v_id;
 return jsonb_build_object('ok',true);
end;
$function$;
revoke all on function public.tenant_admin_pricing_update(text,jsonb,jsonb) from public,authenticated;
grant execute on function public.tenant_admin_pricing_update(text,jsonb,jsonb) to anon;