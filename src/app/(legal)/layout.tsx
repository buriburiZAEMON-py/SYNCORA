import Link from "next/link";

import { SprayMark } from "@/components/app/spray-mark";

/**
 * 10.4 Shell for the privacy policy and terms. Public: anyone can read them before signing
 * in (they are in PUBLIC_PATHS), and signed-in people can open them too.
 */
export default function LegalLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="relative isolate flex min-h-dvh flex-1 flex-col overflow-x-clip bg-[#0a0a0d]">
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
        <div className="absolute -top-56 -left-48 size-[44rem] rounded-full bg-accent opacity-[.08] blur-[140px]" />
        <div className="absolute -right-48 -bottom-56 size-[44rem] rounded-full bg-spray opacity-[.08] blur-[140px]" />
      </div>
      <header className="flex w-full items-center px-4 pt-4 sm:px-6 sm:pt-6 lg:px-8">
        <Link href="/" className="flex items-center gap-2.5 rounded-xl" aria-label="SYNCORA home">
          <SprayMark size={34} />
          <span className="font-display text-lg tracking-[0.05em] text-white" aria-hidden="true">
            SYNCORA
          </span>
        </Link>
      </header>
      <main className="mx-auto w-full max-w-2xl flex-1 px-4 pt-10 pb-16 sm:px-6">{children}</main>
    </div>
  );
}
