import type { Breadcrumb, ErrorEvent } from "@sentry/nextjs";

/**
 * 10.3 / rules.md §12 + §17: scrub personal data and secrets before anything goes to Sentry.
 *
 * Kept: error type and message (with secrets masked), stack frames, ids (uuids), the route,
 * browser/OS. Removed: the user, cookies, headers, request bodies, query strings, local
 * variables, console output, server name. Masked inside any text: e-mail addresses, JWTs,
 * Supabase keys, bearer tokens, invite and calendar tokens in paths, long random strings,
 * and Postgres "Key (column)=(value)" details.
 *
 * Pure functions (no Sentry runtime), shared by the browser, the server and the tests.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Path segments that are secrets: /join/<invite token>, /api/calendar/<feed token>. */
function scrubPath(path: string): string {
  return path
    .replace(/\/join\/[^/?#\s]+/g, "/join/[token]")
    .replace(/\/api\/calendar\/[^/?#\s]+/g, "/api/calendar/[token]");
}

/** A URL without its query string or fragment, and with secret path segments masked. */
export function scrubUrl(url: string): string {
  const cut = url.split(/[?#]/, 1)[0] ?? "";
  return scrubPath(cut);
}

/** Mask secrets and personal data inside free text. */
export function scrubText(text: string): string {
  return (
    text
      // URLs: drop query strings (OAuth codes, tokens) and mask secret paths.
      .replace(/https?:\/\/[^\s"'<>)]+/g, (u) => scrubUrl(u))
      .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, "[email]")
      .replace(/\beyJ[\w-]+\.[\w-]+\.[\w-]+/g, "[token]")
      .replace(/\bsb_(secret|publishable)_[\w-]+/g, "[key]")
      .replace(/\bBearer\s+\S+/gi, "Bearer [token]")
      // Postgres constraint details echo the value: Key (title)=(My secret) -> masked.
      .replace(/(Key \([^)]*\)=)\([^)]*\)/g, "$1([value])")
      // Long random strings (tokens, keys) but not uuids, which are useful ids.
      .replace(/[A-Za-z0-9_-]{32,}/g, (s) => (UUID.test(s) ? s : "[token]"))
      .replace(/\/join\/[^/?#\s"']+/g, "/join/[token]")
      .replace(/\/api\/calendar\/[^/?#\s"']+/g, "/api/calendar/[token]")
  );
}

/** Contexts that describe the runtime, not the person. Everything else is dropped. */
const KEPT_CONTEXTS = new Set(["os", "browser", "runtime", "device", "app", "trace", "culture"]);

export function scrubBreadcrumb(crumb: Breadcrumb): Breadcrumb | null {
  // Console output can contain anything (titles, names): never send it.
  if (crumb.category === "console") return null;
  const out: Breadcrumb = { ...crumb };
  if (out.message) out.message = scrubText(out.message);
  if (crumb.data) {
    const data: Record<string, unknown> = {};
    for (const key of ["url", "from", "to"] as const) {
      const v = crumb.data[key];
      if (typeof v === "string") data[key] = scrubUrl(v);
    }
    for (const key of ["method", "status_code"] as const) {
      const v = crumb.data[key];
      if (typeof v === "string" || typeof v === "number") data[key] = v;
    }
    out.data = data;
  }
  return out;
}

export function scrubEvent(event: ErrorEvent): ErrorEvent {
  delete event.user;
  delete event.extra;
  delete event.server_name;

  if (event.request) {
    event.request = {
      method: event.request.method,
      url: event.request.url ? scrubUrl(event.request.url) : undefined,
    };
  }
  if (event.message) event.message = scrubText(event.message);
  if (event.transaction) event.transaction = scrubText(event.transaction);

  for (const ex of event.exception?.values ?? []) {
    if (ex.value) ex.value = scrubText(ex.value);
    for (const frame of ex.stacktrace?.frames ?? []) {
      delete frame.vars;
      if (frame.abs_path) frame.abs_path = scrubUrl(frame.abs_path);
    }
  }

  if (event.breadcrumbs) {
    event.breadcrumbs = event.breadcrumbs
      .map(scrubBreadcrumb)
      .filter((b): b is Breadcrumb => b !== null);
  }

  if (event.contexts) {
    for (const key of Object.keys(event.contexts)) {
      if (!KEPT_CONTEXTS.has(key)) delete event.contexts[key];
    }
  }

  if (event.tags) {
    for (const [key, value] of Object.entries(event.tags)) {
      if (typeof value === "string") event.tags[key] = scrubText(value);
    }
  }
  return event;
}
