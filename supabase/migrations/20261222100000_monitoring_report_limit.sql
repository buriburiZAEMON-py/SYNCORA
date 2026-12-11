-- 10.S The public error-report relay (/api/monitoring) is rate limited, like every other
-- address that can be called without signing in: 30 reports per 10 minutes per caller and
-- 300 per hour in total. The caller is a 32-hex hash of their IP (the raw IP is never stored).
-- Service role only: the route calls it with the server key.

create function public.allow_monitoring_report(p_client_key text)
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if p_client_key is null or p_client_key !~ '^[0-9a-f]{32}$' then
    return false;
  end if;
  return public.rate_limit_check('monitoring_ip:' || p_client_key, 30, 600)
     and public.rate_limit_check('monitoring_all', 300, 3600);
end;
$$;

revoke execute on function public.allow_monitoring_report(text) from public, anon, authenticated;
grant execute on function public.allow_monitoring_report(text) to service_role;
