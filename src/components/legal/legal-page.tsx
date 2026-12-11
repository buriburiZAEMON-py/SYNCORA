import Link from "next/link";

/** 10.4 Shared look for the privacy policy and terms: a plain, readable article. */
export const LEGAL_LAST_UPDATED = "11 December 2026";
export const PROJECT_URL = "https://github.com/buriburiZAEMON-py/SYNCORA";

export function LegalPage({
  title,
  intro,
  other,
  children,
}: {
  title: string;
  intro: string;
  other: { href: "/privacy" | "/terms"; label: string };
  children: React.ReactNode;
}) {
  return (
    <article className="panel p-6 sm:p-10">
      <h1 className="font-display text-3xl text-white sm:text-4xl">{title}</h1>
      <p className="mt-2 text-sm text-white/50">Last updated {LEGAL_LAST_UPDATED}</p>
      <p className="mt-6 text-base leading-relaxed text-white/85">{intro}</p>
      <div className="legal-body mt-2 text-[15px] leading-relaxed text-white/75 [&_a]:text-accent [&_a]:underline [&_a]:underline-offset-2 [&_h2]:mt-9 [&_h2]:mb-3 [&_h2]:text-lg [&_h2]:font-semibold [&_h2]:text-white [&_li]:mt-1.5 [&_p]:mt-3 [&_strong]:text-white [&_ul]:mt-3 [&_ul]:list-disc [&_ul]:pl-5">
        {children}
      </div>
      <p className="mt-10 border-t border-white/10 pt-5 text-sm text-white/50">
        Also read our{" "}
        <Link href={other.href} className="text-accent underline underline-offset-2">
          {other.label}
        </Link>
        .
      </p>
    </article>
  );
}
