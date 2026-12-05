import Link from "next/link";
import { redirect } from "next/navigation";

import { AccountMenu } from "@/components/app/account-menu";
import { AppPortal } from "@/components/app/app-portal";
import { MainNav, TabBar } from "@/components/app/main-nav";
import { SprayMark } from "@/components/app/spray-mark";
import { avatarFor } from "@/lib/profiles/avatars";
import { createClient } from "@/lib/supabase/server";

import { signOut } from "./actions";

/**
 * Shell for every signed-in screen (9B.2 look A): glossy header with Home, Reminders and
 * the avatar menu (a bottom tab bar on phones, declutter pass), the night background with its two soft glows, and the C portal on app
 * start. Checks the user on the server even though the proxy already did: two gates, so one
 * bug can't expose a page.
 */
export default async function AppLayout({ children }: LayoutProps<"/">) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  // Unread reminders and updates for the badge (weekly summaries don't count), and your name +
  // avatar (RLS: your own).
  const [{ count: unread }, { data: profile }] = await Promise.all([
    supabase
      .from("notifications")
      .select("id", { count: "exact", head: true })
      .eq("user_id", user.id)
      .is("read_at", null)
      .neq("kind", "digest"),
    supabase.from("profiles").select("display_name, avatar_key").eq("id", user.id).maybeSingle(),
  ]);

  const name = profile?.display_name.trim() || "You";

  return (
    <div className="relative isolate flex min-h-dvh flex-1 flex-col overflow-x-clip bg-[radial-gradient(ellipse_at_50%_0%,#24242e_0%,#131317_55%,#0b0b0e_100%)]">
      <AppPortal />
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
        <div className="absolute -top-24 -right-32 size-[34rem] rounded-full bg-accent opacity-[.12] blur-[120px]" />
        <div className="absolute top-[55%] -left-40 size-[30rem] rounded-full bg-spray opacity-[.11] blur-[120px]" />
      </div>

      <header className="sticky top-0 z-30 border-b border-white/12 bg-[linear-gradient(180deg,rgb(30_30_38/0.82),rgb(18_18_23/0.72))] shadow-[inset_0_-1px_0_rgb(255_255_255/0.04)] backdrop-blur-xl backdrop-saturate-150">
        <div className="flex min-h-16 items-center justify-between gap-3 px-4 sm:min-h-[4.5rem] sm:px-7">
          <Link
            href="/groups"
            className="flex items-center gap-2.5 rounded-xl"
            aria-label="SYNCORA, go to your groups"
          >
            <SprayMark size={38} />
            <span className="font-display text-2xl text-white" aria-hidden="true">
              SYNCORA<span className="text-accent">.</span>
            </span>
          </Link>
          <nav aria-label="Main" className="hidden items-center gap-1 sm:flex">
            <MainNav unread={unread ?? 0} />
            <div className="ml-1.5 sm:ml-2">
              <AccountMenu
                name={name}
                avatar={avatarFor(user.id, profile?.avatar_key)}
                signOut={signOut}
              />
            </div>
          </nav>
        </div>
      </header>

      <main className="mx-auto w-full max-w-5xl flex-1 px-4 pt-6 pb-[calc(6rem+env(safe-area-inset-bottom))] sm:px-6 sm:py-8">
        {children}
      </main>
      <TabBar unread={unread ?? 0} avatar={avatarFor(user.id, profile?.avatar_key)} />
    </div>
  );
}
