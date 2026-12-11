import type { Metadata } from "next";

import { LegalPage } from "@/components/legal/legal-page";

export const metadata: Metadata = { title: "Privacy Policy · SYNCORA" };

/** 10.4 Privacy Policy (prd.md: basic privacy). Formal tone; every statement is accurate. */
export default function PrivacyPage() {
  return (
    <LegalPage
      title="Privacy Policy"
      intro="This Privacy Policy describes how SYNCORA (“SYNCORA”, “we”, “us”) collects, uses and protects information when you use our application and related services (the “Service”). By using the Service, you acknowledge the practices described in this policy."
      other={{ href: "/terms", label: "Terms of Service" }}
    >
      <h2>1. Information we collect</h2>
      <p>
        <strong>Account information.</strong> When you sign in with Google, we receive your name,
        email address, profile image reference and time zone. You may change your display name and
        avatar at any time.
      </p>
      <p>
        <strong>Content you provide.</strong> This includes the groups you create or join, events
        and deadlines, completion status, assignments, reminders, and any updates, replies or
        reactions you submit within a group.
      </p>
      <p>
        <strong>Device and integration information.</strong> If you enable notifications, we store
        the technical address needed to deliver them to your device. If you enable calendar
        features, we store a protected calendar link and, where you connect Google Calendar, an
        encrypted authorization credential.
      </p>

      <h2>2. How we use information</h2>
      <p>We use information solely to:</p>
      <ul>
        <li>provide, operate and maintain the Service;</li>
        <li>deliver reminders, notifications and calendar updates you have requested;</li>
        <li>protect the security and integrity of the Service and prevent misuse; and</li>
        <li>diagnose and resolve technical issues.</li>
      </ul>
      <p>
        We do not sell personal information, and we do not use it for advertising or for profiling
        unrelated to the Service.
      </p>

      <h2>3. Group content and visibility</h2>
      <p>
        Content you submit to a group is visible to the members of that group, together with your
        display name and avatar. It is not visible to people outside the group.
      </p>
      <p>
        Content is stored on our infrastructure so that it can be delivered to your group. Access to
        stored content is restricted and limited to what is necessary to operate, secure and
        maintain the Service.
      </p>

      <h2>4. Service providers</h2>
      <p>
        We rely on trusted third-party providers that process information on our behalf, solely to
        deliver the Service:
      </p>
      <ul>
        <li>Supabase: database hosting and authentication;</li>
        <li>Vercel: application hosting;</li>
        <li>Google: sign-in and, where enabled by you, Google Calendar integration;</li>
        <li>
          browser push services (such as those operated by Google, Mozilla and Apple): delivery of
          notifications;
        </li>
        <li>Inngest: scheduling of reminders, using identifiers only; and</li>
        <li>
          Sentry: error monitoring, with personal details such as email addresses removed before
          transmission.
        </li>
      </ul>
      <p>
        These providers may process information in countries other than your own. We may also
        disclose information where required by law.
      </p>

      <h2>5. Cookies</h2>
      <p>
        We use only essential cookies, required to keep you signed in and to complete a Google
        Calendar connection. We do not use analytics or advertising cookies.
      </p>

      <h2>6. Data retention</h2>
      <p>
        Events, together with their associated completion records, reminders and updates, are
        automatically and permanently deleted shortly after their deadline has passed. Limited
        technical records used to monitor reminder delivery are retained for up to 30 days. Other
        information is retained for as long as your account remains active. Our service providers
        may retain operational and security logs for limited periods in accordance with their own
        policies.
      </p>

      <h2>7. Security</h2>
      <p>
        We apply technical and organizational measures designed to protect your information,
        including encrypted connections, access controls that restrict each user to their own
        groups, and encryption of sensitive credentials. No method of transmission or storage is
        completely secure, and we cannot guarantee absolute security.
      </p>

      <h2>8. Your choices and account deletion</h2>
      <p>
        You may update your profile, manage notification and calendar settings, and leave any group
        at any time. You may permanently delete your account from the account menu. Deletion removes
        your profile, memberships, content you have posted, reminders, notifications, devices and
        calendar connections, including the SYNCORA calendar created in your Google account. Events
        you created remain available to the other members of their groups without your name.
        Ownership of groups you share with others is transferred to another member, and groups in
        which you are the only member are deleted.
      </p>

      <h2>9. Children</h2>
      <p>
        The Service is not directed at children under the age of 13, and we do not knowingly collect
        personal information from them.
      </p>

      <h2>10. Changes to this policy</h2>
      <p>
        We may update this Privacy Policy from time to time. The revised version takes effect when
        published on this page, as indicated by the date above.
      </p>
    </LegalPage>
  );
}
