/**
 * 10.3 Checkpoint helper: throws a deliberate server error so you can see it arrive in Sentry.
 * Development only (404 in production). Signed-in only, like every non-public path.
 */
export function GET() {
  if (process.env.NODE_ENV === "production") return new Response(null, { status: 404 });
  throw new Error("SYNCORA deliberate test error (server)");
}
