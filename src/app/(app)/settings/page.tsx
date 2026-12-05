import { redirect } from "next/navigation";

/** Settings moved into Profile (9B.2). Old links and bookmarks still land in the right place. */
export default async function SettingsMoved({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(await searchParams)) {
    if (typeof value === "string") params.set(key, value);
  }
  const query = params.toString();
  redirect(query ? `/profile?${query}` : "/profile");
}
