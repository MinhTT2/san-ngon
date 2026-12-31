-- Run only after managed Neon Data API has created auth.uid and its API roles.
begin;
do $$
begin
  if current_database()<>'neondb' or (select count(*) from sg_auth.users)<>235
    or (select count(*) from pg_policies where 'sg_authenticated'=any(roles))<>43
    or exists(select from neon_auth."user") then raise exception 'Unexpected identity state'; end if;
end $$;
insert into neon_auth."user" (id,name,email,"emailVerified","createdAt","updatedAt") select u.id,coalesce(nullif(p.full_name,''),'Thành viên'),u.email,false,u.created_at,now() from sg_auth.users u join public.profiles p using(id) where u.deleted_at is null and u.email is not null;
-- All migrated users must prove mailbox ownership. No password or provider tokens copied.
create or replace function sg_auth.uid() returns uuid language sql stable security definer
set search_path='' as $$
 select u.id from neon_auth."user" u join sg_auth.users legacy on legacy.id=u.id
 join public.profiles p on p.id=u.id
 where u.id=auth.uid() and u."emailVerified" and u.email=legacy.email and legacy.deleted_at is null
 and (not coalesce(u.banned,false) or u."banExpires"<=now())
 and (legacy.banned_until is null or legacy.banned_until<=now())
 and (p.banned_until is null or p.banned_until<=now())
$$;
-- Original functions resolve names at execution; parsed policy references already follow the renamed schema.
do $$
declare f record;
begin
 for f in select pg_get_functiondef(oid) ddl from pg_proc
 where pronamespace='public'::regnamespace and prosrc ~ '\mauth\.uid\('
 loop execute regexp_replace(f.ddl,'\mauth\.uid\(','sg_auth.uid(','g'); end loop;
end $$;
grant anon to anonymous;
grant sg_authenticated to authenticated;
do $$
begin
 if (select count(*) from neon_auth."user")<>235
 or exists(select from neon_auth."user" where "emailVerified")
 or exists(select from public.profiles p left join neon_auth."user" u using(id) where u.id is null)
 or exists(select from pg_roles where rolname in ('anonymous','authenticated') and rolbypassrls)
 or exists(select from pg_class where relnamespace='public'::regnamespace and relkind='r' and not relrowsecurity)
 or has_schema_privilege('authenticated','sg_private','usage') or has_table_privilege('anonymous','sg_auth.users','select')
 or has_function_privilege('authenticated','public.process_incoming_transfer(text[],integer,text,jsonb,uuid,text,text)','execute')
 then raise exception 'Authorization drift';end if;
end $$;
commit;
