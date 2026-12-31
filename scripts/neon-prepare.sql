-- Preserve original grants and policy dependencies (by OID) when provisioning Neon Data API.
begin;
do $$
begin
  if not exists (select from pg_roles where rolname='sg_authenticated') then
    alter role authenticated rename to sg_authenticated;
  end if;
  if (select count(*) from pg_policies where 'sg_authenticated'=any(roles))<>43
    or (select count(*) from auth.users)<>235 or exists(select from neon_auth."user")
    then raise exception 'Unexpected source'; end if;
end $$;
alter schema auth rename to sg_auth;
do $$
declare f record; n int := 0;
begin
  for f in select pg_get_functiondef(oid) as ddl from pg_proc
    where pronamespace='public'::regnamespace and prosrc ~ 'auth\.(users|identities)'
  loop
    execute replace(replace(f.ddl,'auth.users','sg_auth.users'),'auth.identities','sg_auth.identities');
    n := n+1;
  end loop;
  if n<>8 then raise exception 'Unexpected RPC count'; end if;
end $$;
commit;
