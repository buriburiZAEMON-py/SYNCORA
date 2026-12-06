import Link from "next/link";
import { redirect } from "next/navigation";

import { AccountMenu } from "@/components/app/account-menu";
import { AppPortal } from "@/components/app/app-portal";
import { DeleteAccountSheet } from "@/components/app/delete-account-sheet";
import { MainNav } from "@/components/app/main-nav";
import { SprayMark } from "@/components/app/spray-mark";
import { avatarFor } from "@/lib/profiles/avatars";
import { createClient } from "@/lib/supabase/server";

import { deleteAccount, signOut } from "./actions";

/**
 * Shell for every signed-in screen (9B.2 look A): glossy header with Groups, Reminders and
 * the avatar menu, the night background with its two soft glows, and the C portal on app
 * start. Checks the user on the server even though the proxy already did: two gates, so one
 * bug can't expose a page.
 */
export default async function AppLayout({ children }: LayoutProps<"/">) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  // Unread in-app reminders for the header badge, and your name + avatar (RLS: your own).
  const [{ count: unread }, { data: profile }] = await Promise.all([
    supabase
      .from("notifications")
      .select("id", { count: "exact", head: true })
      .eq("user_id", user.id)
      .is("read_at", null),
    supabase.from("profiles").select("display_name, avatar_key").eq("id", user.id).maybeSingle(),
  ]);

  const name = profile?.display_name.trim() || "You";

  return (
    <div className="relative isolate flex min-h-dvh flex-1 flex-col overflow-x-clip bg-[#0a0a0d]">
      <AppPortal />
      {/* Glass dock (owner pick D): a lime glow top-left and a pink one bottom-right. */}
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
        <div className="absolute -top-56 -left-48 size-[44rem] rounded-full bg-accent opacity-[.10] blur-[140px]" />
        <div className="absolute -right-48 -bottom-56 size-[44rem] rounded-full bg-spray opacity-[.10] blur-[140px]" />
      </div>

      {/* Full width: logo at the far left, avatar at the far right, the menu in the exact
          centre (two equal 1fr side columns keep it centred whatever their contents). */}
      <header className="grid w-full grid-cols-[1fr_auto_1fr] items-center gap-2 px-4 pt-4 sm:px-6 sm:pt-6 lg:px-8">
        <Link
          href="/groups"
          className="flex items-center gap-2.5 justify-self-start rounded-xl"
          aria-label="SYNCORA, go to your groups"
        >
          <SprayMark size={34} />
          <span
            className="hidden font-display text-lg tracking-[0.05em] text-white md:inline"
            aria-hidden="true"
          >
            SYNCORA
          </span>
        </Link>
        <nav aria-label="Main">
          <MainNav unread={unread ?? 0} />
        </nav>
        <div className="flex justify-end">
          <AccountMenu
            name={name}
            avatar={avatarFor(user.id, profile?.avatar_key)}
            signOut={signOut}
          />
        </div>
      </header>
      <DeleteAccountSheet action={deleteAccount} />

      <main className="mx-auto w-full max-w-[70rem] flex-1 px-4 py-7 sm:px-6 sm:py-10">
        {children}
      </main>
    </div>
  );
}
