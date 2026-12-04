import Link from "next/link";
import { redirect } from "next/navigation";

import { LogoutButton } from "@/components/pwa/logout-button";
import { createClient } from "@/lib/supabase/server";

import { signOut } from "./actions";

/**
 * Shell for every signed-in screen. Checks the user on the server even though the proxy
 * already did: two gates, so one bug can't expose a page.
 */
export default async function AppLayout({ children }: LayoutProps<"/">) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  // Unread in-app reminders for the header badge (RLS: only your own).
  const { count: unread } = await supabase
    .from("notifications")
    .select("id", { count: "exact", head: true })
    .eq("user_id", user.id)
    .is("read_at", null);

  return (
    <div className="flex min-h-full flex-1 flex-col">
      <header className="flex items-center justify-between border-b border-zinc-200 px-4 py-3 dark:border-zinc-800">
        <Link href="/groups" className="font-bold tracking-widest">
          SYNCORA
        </Link>
        <nav className="flex items-center gap-1">
          <Link
            href="/notifications"
            className="rounded-md px-3 py-1.5 text-sm text-zinc-700 hover:bg-zinc-100 focus-visible:outline-2 dark:text-zinc-300 dark:hover:bg-zinc-900"
          >
            Reminders
            {unread ? (
              <span className="ml-1.5 rounded-full bg-sky-600 px-1.5 py-0.5 text-xs font-semibold text-white">
                {unread > 99 ? "99+" : unread}
                <span className="sr-only"> unread</span>
              </span>
            ) : null}
          </Link>
          <Link
            href="/settings"
            className="rounded-md px-3 py-1.5 text-sm text-zinc-700 hover:bg-zinc-100 focus-visible:outline-2 dark:text-zinc-300 dark:hover:bg-zinc-900"
          >
            Settings
          </Link>
          <LogoutButton action={signOut} />
        </nav>
      </header>
      <main className="mx-auto w-full max-w-2xl flex-1 p-4">{children}</main>
    </div>
  );
}
