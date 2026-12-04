import { publicEnv } from "@/lib/env";

export default function Home() {
  // Shows only the host name, to prove .env.local was read. Never render keys.
  const supabaseHost = new URL(publicEnv.NEXT_PUBLIC_SUPABASE_URL).host;

  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-4 p-8 text-center">
      <h1 className="text-4xl font-bold tracking-widest">SYNCORA</h1>
      <p className="text-lg text-zinc-600 dark:text-zinc-400">
        Never miss an important date, together.
      </p>
      <p className="text-sm text-zinc-500">
        Under construction. Environment loaded (Supabase host: <code>{supabaseHost}</code>).
      </p>
    </main>
  );
}
