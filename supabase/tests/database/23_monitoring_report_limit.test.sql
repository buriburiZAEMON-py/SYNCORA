-- 10.S The error-report relay allows 5 reports per sender per day, plus a total cap; clients can't call it.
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

-- 5 reports a day from one sender are fine, the 6th is not.
select is(
  (select count(*)::int from generate_series(1, 5) g
     cross join lateral (select public.allow_monitoring_report(repeat('a1', 16)) as ok where g.g is not null) r where r.ok),
  5, 'one sender can send 5 reports a day');
select is(public.allow_monitoring_report(repeat('a1', 16)), false, 'the 6th report that day is refused');
select is(public.allow_monitoring_report(repeat('b2', 16)), true, 'another sender is not affected');

select * from finish();
rollback;
