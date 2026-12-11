import type { Metadata } from "next";

import { LegalPage, PROJECT_URL } from "@/components/legal/legal-page";

export const metadata: Metadata = { title: "Terms of use · SYNCORA" };

/** 10.4 Short terms of use. Plain words. */
export default function TermsPage() {
  return (
    <LegalPage
      title="Terms of use"
      intro="By signing in to SYNCORA you agree to these terms. They are short on purpose."
      other={{ href: "/privacy", label: "privacy policy" }}
    >
      <h2>The service</h2>
      <ul>
        <li>SYNCORA is free and non-commercial. There are no paid plans.</li>
        <li>
          It runs on free hosting plans, so it can be slow, paused or unavailable at times, and new
          sign-ups can be closed.
        </li>
        <li>
          Reminders are sent on a best-effort basis. Don&apos;t rely on SYNCORA alone for anything
          where a missed deadline would cause serious harm.
        </li>
        <li>
          The service is provided as it is, without warranties of any kind. As far as the law
          allows, we are not liable for losses from using it or from it being unavailable.
        </li>
      </ul>

      <h2>Your account</h2>
      <ul>
        <li>You sign in with your own Google account and keep it secure.</li>
        <li>You are responsible for what you post and for the groups you run.</li>
        <li>You can delete your account at any time from the avatar menu.</li>
      </ul>

      <h2>Using it fairly</h2>
      <p>Don&apos;t use SYNCORA to:</p>
      <ul>
        <li>post anything illegal, hateful or harassing, or other people&apos;s private data;</li>
        <li>send spam, or flood groups with invites, nudges or updates;</li>
        <li>
          try to get into groups, accounts or data that aren&apos;t yours, or overload the app.
        </li>
      </ul>
      <p>
        We may remove content or close accounts that break these rules or put other people at risk.
      </p>

      <h2>Your content</h2>
      <p>
        What you post stays yours. You let SYNCORA store it and show it to the members of the group
        you posted it in, only to run the app.
      </p>

      <h2>Changes</h2>
      <p>
        We may update these terms. The date at the top shows the latest version, and using SYNCORA
        after a change means you accept it. Questions? Open an issue on the{" "}
        <a href={PROJECT_URL} rel="noopener noreferrer" target="_blank">
          SYNCORA project page
        </a>
        .
      </p>
    </LegalPage>
  );
}
