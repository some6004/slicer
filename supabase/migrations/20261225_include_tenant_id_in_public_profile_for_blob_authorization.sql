do $migration$
declare v_definition text; v_updated text;
begin
 select pg_get_functiondef('public.tenant_public_profile(text)'::regprocedure) into v_definition;
 v_updated:=replace(v_definition,
  'jsonb_build_object(''slug'',t.slug,''companyName'',t.company_name',
  'jsonb_build_object(''id'',t.id,''slug'',t.slug,''companyName'',t.company_name');
 if v_updated=v_definition then
  raise exception 'Could not add tenant ID to public profile response';
 end if;
 execute v_updated;
end;
$migration$;
