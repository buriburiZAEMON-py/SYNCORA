/**
 * Mutating route handlers must reject cross-site requests (rules.md §4). The browser always
 * sends Origin on POST/DELETE; modern browsers also send Sec-Fetch-Site.
 */
export function isSameOrigin(headers: {
  origin: string | null;
  host: string | null;
  secFetchSite: string | null;
}): boolean {
  if (headers.secFetchSite && headers.secFetchSite !== "same-origin") return false;
  if (!headers.origin || !headers.host) return false;
  try {
    return new URL(headers.origin).host === headers.host;
  } catch {
    return false;
  }
}
