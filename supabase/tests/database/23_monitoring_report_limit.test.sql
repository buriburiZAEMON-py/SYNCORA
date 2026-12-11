-- 10.S The error-report relay is rate limited per caller and in total; clients can't call it.
begin;
select plan(8);

select ok(not has_function_privilege('anon', 'public.allow_monitoring_report(text)', 'execute'),
  'signed-out visitors cannot call the limiter');
select ok(not has_function_privilege('authenticated', 'public.allow_monitoring_report(text)', 'execute'),
  'signed-in users cannot call the limiter');
select ok(has_function_privilege('service_role', 'public.allow_monitoring_report(text)', 'execute'),
  'the server can call it');

select is(public.allow_monitoring_report('not-a-hash'), false, 'a malformed caller key is refused');
select is(public.allow_monitoring_report(null), false, 'a missing caller key is refused');

-- 30 reports in 10 minutes from one caller are fine, the 31st is not.
select is(
  (select count(*)::int from generate_series(1, 30) g
     cross join lateral (select public.allow_monitoring_report(repeat('a1', 16)) as ok where g.g is not null) r where r.ok),
  30, 'one caller can send 30 reports in 10 minutes');
select is(public.allow_monitoring_report(repeat('a1', 16)), false, 'the 31st report from that caller is refused');
select is(public.allow_monitoring_report(repeat('b2', 16)), true, 'another caller is not affected');

select * from finish();
rollback;
