begin;
create or replace function sg_private.sync_profile(p_id uuid) returns boolean language plpgsql
set search_path='' as $$
declare person neon_auth."user"%rowtype;
begin
 select * into person from neon_auth."user" where id=p_id and "emailVerified"
   and (not coalesce(banned,false) or "banExpires"<=now());
 if not found then return false; end if;
 if not exists(select from sg_auth.users where id=p_id) then
   insert into sg_auth.users(id,email,email_confirmed_at,created_at,updated_at,raw_user_meta_data)
   values(p_id,person.email,now(),now(),now(),jsonb_build_object('name',person.name))
   on conflict(id) do nothing;
 end if;
 return exists(select from sg_auth.users u join public.profiles p using(id)
   where u.id=p_id and u.email=person.email and u.deleted_at is null
   and (p.banned_until is null or p.banned_until<=now()) and (u.banned_until is null or u.banned_until<=now()));
end $$;
revoke all on function sg_private.sync_profile(uuid) from public;
-- Only the trusted backend on its own connection can set the local actor for storage RLS.
create or replace function sg_auth.uid() returns uuid language sql stable security definer
set search_path='' as $$
 select u.id from neon_auth."user" u join sg_auth.users legacy on legacy.id=u.id
 join public.profiles p on p.id=u.id
 where u.id=case when session_user='neondb_owner' then nullif(current_setting('sg.storage_actor',true),'')::uuid else auth.uid() end
 and u."emailVerified" and u.email=legacy.email and legacy.deleted_at is null
 and (not coalesce(u.banned,false) or u."banExpires"<=now())
 and (legacy.banned_until is null or legacy.banned_until<=now())
 and (p.banned_until is null or p.banned_until<=now())
$$;
create unique index if not exists sg_live_file_path on storage.objects(bucket_id,name) where archived_at is null and not is_delete_marker;
grant sg_authenticated to neondb_owner with inherit false, set true;
create or replace function sg_private.wake_views() returns trigger language plpgsql set search_path='' as $$
begin
 perform pg_notify('sg_refresh', 'refresh');
 return null;
end $$;
revoke all on function sg_private.wake_views() from public;
do $$declare t text;
begin
 foreach t in array array['bookings','court_closures','courts','venues','tournaments','tournament_registrations','tournament_settlements','tournament_transfers','tournament_payment_events','owner_subscriptions','subscription_invoices','vip_purchases','user_vip_memberships','notifications','feedback','profiles']
 loop
 execute format('create or replace trigger sg_refresh after insert or update or delete on public.%I for each statement execute function sg_private.wake_views()',t);
 end loop;
end $$;
commit;
