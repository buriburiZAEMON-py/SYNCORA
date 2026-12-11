import { redirect } from "next/navigation";

import { DEFAULT_AFTER_LOGIN } from "@/lib/auth/redirects";

// There is no separate landing site: "/" just opens the app.
// Logged-out visitors are sent on to /login by the proxy.
export default function Home() {
  redirect(DEFAULT_AFTER_LOGIN);
}
