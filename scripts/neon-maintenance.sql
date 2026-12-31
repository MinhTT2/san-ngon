begin;
create table if not exists sg_private.maintenance (
 task text primary key,
 last_success timestamptz not null
);
revoke all on sg_private.maintenance from public,anonymous,authenticated;
create or replace function sg_private.run_due() returns boolean
language plpgsql set search_path='' as $$
begin
 if not pg_try_advisory_xact_lock(hashtext('san-ngon:maintenance')) then return false; end if;
 insert into sg_private.maintenance(task,last_success) values('deadlines',now())
 on conflict(task) do update set last_success=now()
 where sg_private.maintenance.last_success <= now()-interval '1 minute';
 if not found then return false;end if;
 if exists(select from public.bookings where status='pending' and expires_at<now()) then
   perform public.expire_pending_bookings();
 end if;
 if exists(select from public.bookings where status='confirmed' and ends_at<now()-interval '1 hour') then
   perform public.complete_past_bookings();
 end if;
 if exists(select from public.tournaments where status='published') then
   perform public.process_tournament_deadlines();
 end if;
 return true;
end $$;
revoke all on function sg_private.run_due() from public,anonymous,authenticated;
commit;
