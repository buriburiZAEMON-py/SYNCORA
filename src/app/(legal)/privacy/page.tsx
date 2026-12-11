import type { Metadata } from "next";

import { LegalPage, PROJECT_URL } from "@/components/legal/legal-page";

export const metadata: Metadata = { title: "Privacy policy · SYNCORA" };

/** 10.4 Short privacy policy (prd.md: basic privacy). Plain words, what we really do. */
export default function PrivacyPage() {
  return (
    <LegalPage
      title="Privacy policy"
      intro="SYNCORA is a free, non-commercial app for keeping shared deadlines with your crew. This page explains what it stores about you, who else handles it, and how to delete it. We collect only what the app needs to work."
      other={{ href: "/terms", label: "terms of use" }}
    >
      <h2>What we store</h2>
      <ul>
        <li>
          <strong>Your account:</strong> from Google sign-in we keep your name, e-mail address, the
          link to your Google profile photo and your time zone. You can change the name and pick an
          avatar on your profile.
        </li>
        <li>
          <strong>What you do in groups:</strong> the groups you are in and your role, events and
          their deadlines, who marked what done, assignments, nudges, and the event updates, replies
          and reactions you post.
        </li>
        <li>
          <strong>Reminders:</strong> the reminders and notifications sent to you, snoozes and your
          weekly summary settings.
        </li>
        <li>
          <strong>Devices and calendars, if you turn them on:</strong> the push address of each
          device you enable notifications on, a secret calendar feed link (we keep only a scrambled
          version of it), and, if you connect Google Calendar, an encrypted access key for it.
        </li>
      </ul>
      <p>
        Other members of your groups see your name, avatar, role, done marks and what you post in
        those groups. Nobody outside your groups does.
      </p>

      <h2>What we don&apos;t do</h2>
      <ul>
        <li>No ads, no selling or sharing of your data for marketing, no tracking across sites.</li>
        <li>
          Cookies are used only to keep you signed in and, for a few minutes, while you connect
          Google Calendar. There are no analytics or advertising cookies.
        </li>
        <li>We never read your e-mail, contacts or other Google data.</li>
      </ul>

      <h2>Services that handle your data for us</h2>
      <ul>
        <li>
          <strong>Supabase</strong> stores the database and runs sign-in.
        </li>
        <li>
          <strong>Google</strong> handles sign-in. If you connect Google Calendar, your deadlines
          are written into a SYNCORA calendar in your Google account.
        </li>
        <li>
          <strong>Push services</strong> run by your browser&apos;s maker (for example Google,
          Mozilla or Apple) deliver notifications. They carry the event title and a short message.
        </li>
        <li>
          <strong>Inngest</strong> runs reminders on time. It sees only ids and times, not names or
          titles.
        </li>
        <li>
          <strong>Sentry</strong> receives error reports so we can fix bugs. E-mail addresses,
          cookies, tokens and message text are removed before a report is sent.
        </li>
        <li>
          <strong>Vercel</strong> hosts the website.
        </li>
      </ul>
      <p>These services may store data outside your country.</p>

      <h2>How long we keep it</h2>
      <ul>
        <li>
          An event is deleted with everything about it (done marks, reminders, updates and replies)
          shortly after its deadline passes.
        </li>
        <li>
          A technical log of reminder deliveries (ids and times only) is kept for 30 days to find
          problems.
        </li>
        <li>Everything else stays until you delete it or delete your account.</li>
        <li>
          Our providers may keep short-lived security and system logs of their own for a limited
          time.
        </li>
      </ul>

      <h2>Deleting your account</h2>
      <p>
        Open the avatar menu, choose <strong>Delete account</strong> and type DELETE. This
        permanently deletes your profile, memberships, done marks, reminders, notifications,
        devices, calendar links (including the SYNCORA calendar in your Google account and our
        access to it), and your updates, replies and reactions. Where our hosting provider allows
        it, the sign-in records that mention your name or e-mail are removed too.
      </p>
      <p>
        Events and nudges you created stay in their groups for the other members, without your name.
        In a group you own with others, an admin (or the member who joined first) becomes the owner.
        A group you own alone is deleted.
      </p>

      <h2>Your choices</h2>
      <ul>
        <li>
          Change your name and avatar, and turn notifications and the weekly summary on or off.
        </li>
        <li>Turn off your calendar link or disconnect Google Calendar on your profile.</li>
        <li>Leave any group, or delete your account at any time.</li>
      </ul>

      <h2>Questions and changes</h2>
      <p>
        SYNCORA is open source. For questions about this policy, open an issue on the{" "}
        <a href={PROJECT_URL} rel="noopener noreferrer" target="_blank">
          SYNCORA project page
        </a>
        . If this policy changes, the date at the top changes too.
      </p>
    </LegalPage>
  );
}
