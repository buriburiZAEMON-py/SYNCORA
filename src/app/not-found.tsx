import Link from "next/link";
import { ProblemCard } from "@/components/app/problem-card";
import { SprayMark } from "@/components/app/spray-mark";

/** 10.6 Any address that doesn't exist (outside the signed-in app frame). */
export default function NotFound() {
  return (
    <div className="flex min-h-dvh flex-1 flex-col bg-[#0a0a0d]">
      <header className="flex w-full items-center px-4 pt-4 sm:px-6 sm:pt-6 lg:px-8">
        <Link href="/" className="flex items-center gap-2.5 rounded-xl" aria-label="SYNCORA home">
          <SprayMark size={34} />
          <span className="font-display text-lg tracking-[0.05em] text-white" aria-hidden="true">
            SYNCORA
          </span>
        </Link>
      </header>
      <main className="mx-auto w-full max-w-2xl flex-1 px-4 pt-10 pb-16 sm:px-6">
        <ProblemCard title="Page not found" body="This page doesn't exist." />
      </main>
    </div>
  );
}
