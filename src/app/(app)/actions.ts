"use server";

import { redirect } from "next/navigation";

import { createClient } from "@/lib/supabase/server";

/** Logs the user out: ends the Supabase session and clears the auth cookies. */
export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}
