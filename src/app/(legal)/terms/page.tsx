import type { Metadata } from "next";

import { LegalPage } from "@/components/legal/legal-page";

export const metadata: Metadata = { title: "Terms of Service · SYNCORA" };

/** 10.4 Terms of Service. Formal tone. */
export default function TermsPage() {
  return (
    <LegalPage
      title="Terms of Service"
      intro="These Terms of Service (“Terms”) govern your access to and use of SYNCORA (the “Service”). By signing in to or using the Service, you agree to be bound by these Terms."
      other={{ href: "/privacy", label: "Privacy Policy" }}
    >
      <h2>1. The Service</h2>
      <p>
        SYNCORA is a free, non-commercial service for coordinating shared deadlines within groups.
        We may modify, suspend or discontinue any part of the Service, and may limit or close new
        registrations, at any time.
      </p>

      <h2>2. Eligibility and accounts</h2>
      <p>
        You must be at least 13 years old, or the minimum age required in your country, to use the
        Service. You access the Service through your Google account and are responsible for keeping
        it secure and for all activity under your account.
      </p>

      <h2>3. Acceptable use</h2>
      <p>You agree not to:</p>
      <ul>
        <li>submit content that is unlawful, abusive, hateful, harassing or infringing;</li>
        <li>share another person&apos;s personal information without their consent;</li>
        <li>send spam or misuse invitations, nudges or updates;</li>
        <li>
          attempt to access accounts, groups or data without authorization, or interfere with the
          operation or security of the Service.
        </li>
      </ul>

      <h2>4. Your content</h2>
      <p>
        You retain ownership of the content you submit. You grant us a limited licence to store,
        process and display that content to the members of the relevant group, solely to operate the
        Service. You are responsible for the content you submit and for the groups you manage.
      </p>

      <h2>5. Reminders and availability</h2>
      <p>
        Reminders and notifications are provided on a best-effort basis and may be delayed or fail
        to arrive. The Service should not be relied upon as the sole means of meeting deadlines
        where a missed deadline could result in significant loss or harm.
      </p>

      <h2>6. Suspension and termination</h2>
      <p>
        We may remove content, or suspend or terminate access, where we reasonably believe these
        Terms have been breached or where necessary to protect other users or the Service. You may
        stop using the Service and delete your account at any time.
      </p>

      <h2>7. Disclaimer</h2>
      <p>
        The Service is provided “as is” and “as available”, without warranties of any kind, whether
        express or implied, including warranties of merchantability, fitness for a particular
        purpose and non-infringement.
      </p>

      <h2>8. Limitation of liability</h2>
      <p>
        To the fullest extent permitted by law, we shall not be liable for any indirect, incidental,
        special or consequential damages, or for any loss of data or opportunity, arising from your
        use of or inability to use the Service.
      </p>

      <h2>9. Changes to these Terms</h2>
      <p>
        We may update these Terms from time to time. The revised Terms take effect when published on
        this page, as indicated by the date above. Continued use of the Service after that date
        constitutes acceptance of the revised Terms.
      </p>
    </LegalPage>
  );
}
