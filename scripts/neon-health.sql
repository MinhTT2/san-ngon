-- This database cannot install pg_cron (configured for the postgres database).
-- Keep admin diagnostics available and explicitly report absent schedules as inactive.
begin;
do $migration$
declare body text;
begin
 if current_database()<>'neondb' or to_regclass('cron.job') is not null then
   raise exception 'Unexpected scheduler setup';
 end if;
 select pg_get_functiondef('public.operational_health_snapshot()'::regprocedure) into body;
 if position('from cron.job_run_details' in body)=0 then raise exception 'Unexpected health function'; end if;
 body:=replace(body,'select jobid,active into job_id,enabled from cron.job where jobname=expected.name;',
   'job_id:=null; enabled:=false;');
 body:=replace(body,'select status,start_time into run_status,run_at from cron.job_run_details where jobid=job_id order by runid desc limit 1;',
   'run_status:=null; run_at:=null;');
 body:=replace(body,'exists(select 1 from cron.job where jobname=''operational-health'' and active)','false');
 body:=replace(body,'configured:=exists(select 1 from public.notification_worker_config);','configured:=false;');
 if position('cron.job' in body)>0 then raise exception 'Unmapped cron reference';end if;
 execute body;
 select pg_get_functiondef('public.get_notification_delivery_page(integer)'::regprocedure) into body;
 body:=replace(body,'exists(select 1 from cron.job where jobname=''notification-delivery'' and active)','false');
 if position('cron.job' in body)>0 then raise exception 'Unmapped worker reference';end if;
 execute body;
 if (public.operational_health_snapshot()->>'monitor_active')::boolean is distinct from false then
   raise exception 'Incorrect monitor state';
 end if;
end $migration$;
commit;
