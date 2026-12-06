// 10.3 Checkpoint: fire the two deliberate test errors, then look for them in Sentry.
//   1. Inngest: sends syncora/test.sentry to the local Inngest Dev Server; the function throws,
//      and report-function-failure sends it to Sentry.
//   2. Server: open http://localhost:3000/api/debug/sentry while signed in (dev only).
// Needs `npm run dev` and `npm run inngest:dev` running, and NEXT_PUBLIC_SENTRY_DSN set.
const res = await fetch("http://localhost:8288/e/dev", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ name: "syncora/test.sentry", data: {} }),
});
console.log(
  res.ok
    ? "Sent syncora/test.sentry to Inngest. Check Sentry > Issues in a minute."
    : `Inngest Dev Server answered ${res.status}. Is npm run inngest:dev running?`,
);
console.log("Server error: open http://localhost:3000/api/debug/sentry while signed in.");
