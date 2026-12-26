import type { Metadata } from "next";
import Link from "next/link";
import {
  LegalDocument,
  LegalList,
  LegalSection,
} from "@/components/marketing/legal-page";

export const metadata: Metadata = {
  title: "Terms",
  description:
    "Terms of Service for Lifevels, a personal life planner for goals, habits, money, journaling and gym training.",
};

export default function TermsPage() {
  return (
    <LegalDocument title="Terms of Service">
      <p className="text-text-muted">
        These terms are an agreement between you and Lifevels, a personal planner operated by one
        individual in India (“Lifevels”, “we”, “us”). They apply to lifevels.cloud and the
        installable app on your phone and laptop. By creating an account, joining the waitlist or
        using the service, you agree to these terms. If you do not agree, do not use Lifevels.
      </p>
      <p className="text-text-muted">
        Questions:{" "}
        <a
          href="mailto:hello@lifevels.cloud"
          className="text-accent-text underline-offset-2 hover:underline"
        >
          hello@lifevels.cloud
        </a>
        . Our{" "}
        <Link href="/privacy" className="text-accent-text underline-offset-2 hover:underline">
          Privacy Policy
        </Link>{" "}
        explains how data is handled.
      </p>

      <LegalSection title="What Lifevels does">
        <p>
          Lifevels is a personal planning tool for the year: goals, tasks, habits, daily entries,
          reviews, journaling, finance tracking in Indian rupees (including imports from bank CSV
          or PDF statements and mutual fund CAS statements), learning, and a gym and training
          section with levels, quests and XP. It can also connect Google Calendar, Strava and an
          AI assistant that proposes changes for you to approve.
        </p>
        <p>
          Lifevels is a record-keeping and planning tool. It does not move money, place trades,
          file taxes or provide medical, legal, tax or investment advice. See the section below on
          advice and third-party services.
        </p>
      </LegalSection>

      <LegalSection title="Accounts and the waitlist">
        <LegalList>
          <li>You must be at least 18 years old to use Lifevels.</li>
          <li>
            Sign-up may be open or limited to an allowlist and may have a cap on the number of
            accounts. Joining the waitlist stores your email so we can manage invites; it does not
            create an account or guarantee an invite.
          </li>
          <li>
            Use an email address you control. Keep your password, devices and API tokens secure.
            You are responsible for activity under your account. Tell us promptly at{" "}
            <a
              href="mailto:hello@lifevels.cloud"
              className="text-accent-text underline-offset-2 hover:underline"
            >
              hello@lifevels.cloud
            </a>{" "}
            if you think someone else has access.
          </li>
          <li>
            One account per person. Do not share an account to get around limits or attempt to
            access another person’s database.
          </li>
        </LegalList>
      </LegalSection>

      <LegalSection title="Acceptable use">
        <p>You agree not to:</p>
        <LegalList>
          <li>break any law or infringe anyone’s rights while using Lifevels;</li>
          <li>access, probe or attempt to interfere with another user’s account, database, sessions or data;</li>
          <li>bypass authentication, rate limits, caps or the AI assistant’s approval steps for money actions;</li>
          <li>scan, scrape, overload or attack the service, or upload malware or harmful code;</li>
          <li>send spam, harassment or unlawful content through the service or any connected integration;</li>
          <li>resell, sublicense or white-label Lifevels, or copy and redistribute its code or content, except where the law expressly allows it;</li>
          <li>use the service to build a competing dataset from other users’ data or to train models on data that is not yours.</li>
        </LegalList>
        <p>
          We may investigate suspected abuse and suspend accounts that put the service, other
          users or us at risk.
        </p>
      </LegalSection>

      <LegalSection title="Your content and data">
        <p>
          You keep ownership of the content you put into Lifevels. You give us permission to host,
          copy for backups, process and transmit it only as needed to run the service for you,
          including sending the parts needed for an integration or AI request you enable. Our{" "}
          <Link href="/privacy" className="text-accent-text underline-offset-2 hover:underline">
            Privacy Policy
          </Link>{" "}
          describes the data we store and how to export or delete it.
        </p>
        <p>
          You are responsible for the accuracy of what you enter and import. Bank, card and
          mutual fund statement parsers can misread amounts, dates or categories; check imported
          entries against your statements before relying on them. Keep your own copies of
          anything irreplaceable. You can export your data from Settings → Account or Settings →
          Data at any time.
        </p>
      </LegalSection>

      <LegalSection title="Free beta">
        <p>
          Lifevels is currently a free beta. No payment details are collected today. During the
          beta the service may change, break, lose features or be interrupted, and data could be
          lost or restored from an earlier backup. We make no uptime or availability promise, and
          we may apply fair-use limits such as caps on AI assistant calls, storage or request
          rates.
        </p>
        <p>
          If we introduce paid plans or limits that affect you, we will give reasonable notice in
          the app or by email before charging anything. You can choose not to continue. To the
          extent permitted by law, we are not liable for beta interruptions or data loss, so keep
          your own copy of important data.
        </p>
      </LegalSection>

      <LegalSection title="Integrations and the AI assistant">
        <p>
          Connected services are optional and run through each provider’s own terms and
          permissions. Google Calendar sync reads the events on the calendars you select and shows
          them in Lifevels. Gmail alerts are read-only, off by default and available to the
          instance owner. Strava sync reads your activities. Disconnect any integration in Settings
          → Integrations to delete the stored tokens, and revoke access with the provider as well
          if you wish.
        </p>
        <p>
          The AI assistant uses a provider and API key you configure. AI output can be wrong or
          incomplete. Money proposals are never applied automatically and always wait for you to
          approve them in the browser. Review every preview before applying a change. We do not
          control your chosen provider and are not responsible for its availability, pricing or
          handling of data you send to it under its terms.
        </p>
      </LegalSection>

      <LegalSection title="Not professional advice">
        <p>
          Lifevels shows the numbers and notes you record. It is not a bank, broker, portfolio
          manager, tax adviser, doctor, physiotherapist or lawyer. Investment values and returns
          are estimates and can be wrong or out of date; markets fall as well as rise. Exercise
          and training carry risk. Consult a qualified professional before making financial,
          medical, legal or tax decisions, and verify financial figures against your bank,
          registrar or adviser before acting on them.
        </p>
      </LegalSection>

      <LegalSection title="Changes, suspension and termination">
        <p>
          You can stop using Lifevels at any time and delete your account in Settings → Account.
          Deletion is scheduled 24 hours ahead, signs out all devices, and runs as described in
          the Privacy Policy. The instance owner account cannot be deleted while other accounts
          exist.
        </p>
        <p>
          We may suspend or terminate access if you breach these terms, if required by law, or to
          protect the service and its users. Where practical we will tell you and give you a
          chance to export your data; serious abuse or security risks may need immediate action.
          We may also add, change or remove features during the beta.
        </p>
      </LegalSection>

      <LegalSection title="Disclaimers and limitation of liability">
        <p>
          To the maximum extent permitted by applicable law, Lifevels is provided “as is” and “as
          available”, without warranties of any kind, express or implied, including
          merchantability, fitness for a particular purpose, accuracy and non-infringement. We do
          not warrant that the service will be uninterrupted, secure or error-free, or that data
          will never be lost.
        </p>
        <p>
          To the maximum extent permitted by law, we are not liable for indirect, incidental,
          special, consequential or punitive losses, or for loss of profits, data, opportunities
          or goodwill, arising from your use of Lifevels. Our total liability for any claim
          relating to the service is limited to the greater of INR 5,000 and the amount you paid
          us in the 12 months before the claim (currently zero during the free beta).
        </p>
        <p>
          Nothing in these terms limits liability that cannot be limited by law, such as fraud or
          wilful misconduct, or any rights you have that cannot be waived under Indian consumer
          law.
        </p>
      </LegalSection>

      <LegalSection title="Indemnity">
        <p>
          To the extent permitted by law, you agree to indemnify us against claims, losses and
          reasonable costs arising from your misuse of Lifevels, your content, or your breach of
          these terms or another person’s rights.
        </p>
      </LegalSection>

      <LegalSection title="Governing law and disputes">
        <p>
          These terms are governed by the laws of India. Before starting formal proceedings,
          email{" "}
          <a
            href="mailto:hello@lifevels.cloud"
            className="text-accent-text underline-offset-2 hover:underline"
          >
            hello@lifevels.cloud
          </a>{" "}
          so we can try to resolve the issue in good faith. Subject to any mandatory consumer
          protections that apply where you live, courts in India have jurisdiction over disputes
          relating to these terms or the service.
        </p>
      </LegalSection>

      <LegalSection title="Changes to these terms">
        <p>
          We may update these terms as the service or the law changes. The updated version will be
          posted here with a new date. If a change is material, we will tell you in the app or by
          email before it takes effect. Continued use after that date means you accept the
          updated terms; if you do not agree, stop using Lifevels and delete your account.
        </p>
      </LegalSection>

      <LegalSection title="Contact">
        <p>
          Lifevels is operated by an individual in India. Email{" "}
          <a
            href="mailto:hello@lifevels.cloud"
            className="text-accent-text underline-offset-2 hover:underline"
          >
            hello@lifevels.cloud
          </a>{" "}
          for questions about these terms.
        </p>
      </LegalSection>
    </LegalDocument>
  );
}
