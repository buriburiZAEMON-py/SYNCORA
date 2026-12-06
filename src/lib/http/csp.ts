/**
 * Content-Security-Policy for every page (rules.md: security headers; 10.2).
 *
 * Scripts: only our own files and scripts carrying this request's nonce ('strict-dynamic'
 * lets those load the app's chunks). Next.js adds the nonce to its own inline scripts when
 * it finds this header on the request; our one inline script (the portal gate) reads it
 * from `x-nonce`. Styles allow inline because React style attributes and next/font need it;
 * inline styles can't run code. Network calls: our origin and Supabase (REST + Realtime).
 * Nothing may frame the app. Development adds 'unsafe-eval' (React dev tools need it).
 */
export function buildCsp(nonce: string, opts: { supabaseUrl: string; dev: boolean }): string {
  const supabase = new URL(opts.supabaseUrl);
  const realtime = `${supabase.protocol === "https:" ? "wss:" : "ws:"}//${supabase.host}`;
  const directives: Record<string, string[]> = {
    "default-src": ["'self'"],
    "script-src": [
      "'self'",
      `'nonce-${nonce}'`,
      "'strict-dynamic'",
      ...(opts.dev ? ["'unsafe-eval'"] : []),
    ],
    "style-src": ["'self'", "'unsafe-inline'"],
    "img-src": ["'self'", "data:", "blob:"],
    "font-src": ["'self'"],
    "connect-src": ["'self'", supabase.origin, realtime],
    "worker-src": ["'self'"],
    "manifest-src": ["'self'"],
    "object-src": ["'none'"],
    "base-uri": ["'self'"],
    "form-action": ["'self'"],
    "frame-ancestors": ["'none'"],
  };
  const csp = Object.entries(directives).map(([k, v]) => `${k} ${v.join(" ")}`);
  if (!opts.dev) csp.push("upgrade-insecure-requests");
  return csp.join("; ");
}

/** A fresh, unguessable nonce for one request (128 bits, base64). */
export function createNonce(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return btoa(String.fromCharCode(...bytes));
}
