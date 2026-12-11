-- 10.S The public error-report relay (/api/monitoring) is rate limited, like every other
-- address that can be called without signing in: 5 reports per sender per day (UTC) and 100
-- per hour in total. The sender key is a 32-hex hash of the signed-in user's id, or of the IP
-- for signed-out visitors (neither raw value is stored).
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
  return public.rate_limit_check('monitoring_sender:' || p_client_key, 5, 86400)
     and public.rate_limit_check('monitoring_all', 100, 3600);
end;
$$;

revoke execute on function public.allow_monitoring_report(text) from public, anon, authenticated;
grant execute on function public.allow_monitoring_report(text) to service_role;
