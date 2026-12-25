import type { Metadata } from "next";
import type { ReactNode } from "react";
import Link from "next/link";
import {
  LegalDocument,
  LegalList,
  LegalSection,
  LegalSubheading,
} from "@/components/marketing/legal-page";

export const metadata: Metadata = {
  title: "Privacy",
  description:
    "What Lifevels stores, why it stores it, and how to export or delete your data. Privacy policy for the Lifevels life planner.",
};

const GOOGLE_USER_DATA_POLICY =
  "https://developers.google.com/terms/api-services-user-data-policy";

function Ext({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer noopener"
      className="text-accent-text underline-offset-2 hover:underline"
    >
      {children}
    </a>
  );
}

export default function PrivacyPage() {
  return (
    <LegalDocument title="Privacy Policy">
      <p className="text-text-muted">
        Lifevels is a personal planner for goals, habits, money, learning, journaling and gym
        training. It is run by one individual in India (“Lifevels”, “we”, “us”). This policy
        explains what we store, why we store it, who can see it and how you can export or delete
        it. It covers the website at lifevels.cloud and the installable app on your phone and
        laptop.
      </p>
      <p className="text-text-muted">
        Questions or requests:{" "}
        <a
          href="mailto:hello@lifevels.cloud"
          className="text-accent-text underline-offset-2 hover:underline"
        >
          hello@lifevels.cloud
        </a>
        . See also our{" "}
        <Link href="/terms" className="text-accent-text underline-offset-2 hover:underline">
          Terms of Service
        </Link>
        .
      </p>

      <LegalSection title="What we store">
        <LegalSubheading>Account and sign-in details</LegalSubheading>
        <p>
          Your email address (stored once, lowercased and unique), an optional name, and the
          profile photo URL from Google if you sign in with Google. We also store whether your
          email is verified, your role and account status, when the account was created, when you
          last signed in, and any scheduled account deletion.
        </p>
        <p>
          If you set a password, we store only a bcrypt hash of it, never the password itself.
          One-time verification and password-reset links are stored as SHA-256 hashes with an
          expiry time. API tokens for the agent API are stored as a SHA-256 hash plus a short
          prefix so you can tell them apart.
        </p>

        <LegalSubheading>Sign-in and security metadata</LegalSubheading>
        <p>
          To protect accounts and limit abuse we keep a record of sign-in attempts with a masked
          email address (for example{" "}
          <code className="rounded-sm bg-bg-muted px-1 py-0.5 font-mono text-[12px]">
            j***@example.com
          </code>
          ), a truncated IP address, the browser family, the method used, and whether the attempt
          succeeded and why. We also keep fixed-window rate-limit counters, admin action audit
          rows, and redacted error reports. These records never include your planner content or
          passwords.
        </p>

        <LegalSubheading>Waitlist</LegalSubheading>
        <p>
          If you join the waitlist on the home page, we store your email address, the page or
          source you joined from, and the time you joined. We use it only to manage invites when
          sign-ups are limited. You can ask us to remove it at any time by emailing{" "}
          <a
            href="mailto:hello@lifevels.cloud"
            className="text-accent-text underline-offset-2 hover:underline"
          >
            hello@lifevels.cloud
          </a>
          .
        </p>

        <LegalSubheading>Your planner content</LegalSubheading>
        <p>
          Each account gets its own SQLite database file on our server. It holds the content you
          create: goals, tasks, habits and daily entries, reviews, wins, journal entries, tracker
          logs, body metrics, finance accounts, transactions, budgets, savings goals, investments
          and recurring rules, imported bank CSV or PDF statements and mutual fund CAS
          statements, learning items and notes, workouts, gym quests and XP, settings, notification
          subscriptions, and your AI assistant conversations and action proposals.
        </p>
        <p>
          That file is reachable only through your signed-in session or an agent API token you
          create. Other accounts have separate database files.
        </p>

        <LegalSubheading>Connected integrations</LegalSubheading>
        <p>
          If you connect an integration, we store OAuth access and refresh tokens encrypted at
          rest with AES-256-GCM using a key derived from the server secret, plus the small amount
          of data needed to run the sync:
        </p>
        <LegalList>
          <li>
            <strong className="font-medium text-text">Google Calendar:</strong> selected calendar
            IDs, calendar list basics (name, colour), the connected Google account email, and a
            cache of events in the next 30 days.
          </li>
          <li>
            <strong className="font-medium text-text">Strava:</strong> athlete id and name,
            recently synced activities, and a record of activities imported into your workouts.
          </li>
          <li>
            <strong className="font-medium text-text">Gmail alerts:</strong> an optional, off by
            default feature for the instance owner. It stores the sender addresses you choose and a
            lightweight list of matched bank or card alert messages so you can confirm or reject
            suggested spending entries. It never stores entire mailboxes.
          </li>
        </LegalList>
        <p>
          Disconnecting an integration in Settings → Integrations deletes its stored tokens.
          Disconnecting Google Calendar also clears the cached calendar events. Disconnecting
          Strava or Gmail leaves items already saved into your planner, such as imported workouts
          or parsed alert rows, until you remove them (Strava lets you remove imported workouts
          when you disconnect) or delete your account.
        </p>

        <LegalSubheading>AI assistant</LegalSubheading>
        <p>
          The in-app assistant is optional. If you enable it and save an API key for a model
          provider, the key is encrypted at rest and only its last four characters are shown
          later. When you send a message, your text and the planner data relevant to the tools
          the assistant uses are sent to the provider you configured (for example Anthropic,
          OpenAI, Google Gemini, or a compatible endpoint such as your own Ollama server) under
          that provider’s terms. We store the last 50 messages per conversation in your database
          and delete messages older than 30 days. “Clear chat” removes the conversation messages.
          Voice input runs on-device in your browser; microphone audio is not sent to our server.
        </p>

        <LegalSubheading>What we do not collect</LegalSubheading>
        <p>
          Lifevels is a free beta and does not take payments or card details. We do not run
          advertising, cross-site trackers or third-party analytics scripts. We do not sell or
          rent personal data, and we do not use your content for advertising.
        </p>
      </LegalSection>

      <LegalSection title="How we use your data">
        <LegalList>
          <li>Provide the planner: save and show your entries, totals, streaks and reviews.</li>
          <li>Sign you in, verify your email, reset passwords and keep sessions secure.</li>
          <li>Run the integrations and AI assistant features you turn on.</li>
          <li>Send transactional emails such as verification, welcome, password reset and account deletion notices through our email provider (MSG91 in production).</li>
          <li>Keep the service reliable: backups, rate limits, abuse prevention, debugging and security audits.</li>
          <li>Manage the waitlist and invites when sign-ups are limited.</li>
          <li>Respond when you contact us for support.</li>
        </LegalList>
        <p>
          Under India’s Digital Personal Data Protection Act, 2023 and comparable laws, we rely on
          your consent (for example for optional integrations and the waitlist), performing the
          service you asked for, our legitimate interests in keeping the service secure, and legal
          obligations where they apply.
        </p>
      </LegalSection>

      <LegalSection title="Google API Services — Limited Use disclosure">
        <p>
          Lifevels offers Google Calendar sync and, when enabled for the owner, read-only Gmail
          alerts. Lifevels’s use and transfer to any other app of information received from
          Google APIs will adhere to the{" "}
          <Ext href={GOOGLE_USER_DATA_POLICY}>Google API Services User Data Policy</Ext>,
          including the Limited Use requirements.
        </p>
        <LegalList>
          <li>
            Google Calendar data is used only to sync and show the events on the calendars you
            select inside Lifevels.
          </li>
          <li>
            Gmail data is read only to detect bank or card transaction alerts from senders you
            list, so Lifevels can suggest entries you confirm or dismiss.
          </li>
          <li>
            Google user data is not sold, is not used or transferred for advertising, and is not
            used to develop, improve or train generalised AI or machine learning models.
          </li>
          <li>
            No one at Lifevels reads your Google data except with your permission to help with a
            specific support request, when required for security or legal reasons, or where the
            data is already aggregated and anonymised.
          </li>
          <li>
            You can disconnect at any time in Settings → Integrations, which deletes the stored
            tokens, or revoke access from your Google Account permissions page.
          </li>
        </LegalList>
      </LegalSection>

      <LegalSection title="Who can see your data">
        <p>
          You can see all of your planner content. The operator of this Lifevels runs the server
          and keeps it secure, but the admin panel is metadata-only: it shows sign-in attempts,
          when you were last active and which area you used, activity counts, redacted error
          reports, assistant run counts and outcomes, and email delivery status. It does not show
          your tasks, notes, journal, money, chat text or API keys.
        </p>
        <p>
          Like any hosted service, the operator can technically access server files and backups.
          We only do that to operate and protect the service, to act on a support request you
          send, or where the law requires it. We do not browse planner content out of curiosity.
        </p>
        <p>We share data only with the processors needed to run the features you use:</p>
        <LegalList>
          <li>Our hosting provider, for the server, database files and backups.</li>
          <li>MSG91, to deliver transactional email.</li>
          <li>Google, for Google sign-in, Google Calendar and optional Gmail alerts; Strava, for Strava sync.</li>
          <li>The AI provider you choose, when you send an assistant message.</li>
        </LegalList>
        <p>
          Some of these providers process data outside India. We do not sell your personal data.
          We may disclose information if required by a valid legal order, or to investigate abuse
          or protect the safety and rights of users.
        </p>
      </LegalSection>

      <LegalSection title="Cookies and browser storage">
        <p>
          We use one essential session cookie to keep you signed in. Short-lived cookies hold OAuth
          state during Google or Strava connections and support recent sign-in confirmation for
          admin actions. Your theme choice and a few interface flags are stored in your browser’s
          local storage, and the installable app caches its shell and assets so it can open
          offline. There are no advertising cookies or third-party tracking cookies.
        </p>
      </LegalSection>

      <LegalSection title="Export and account deletion">
        <p>
          <strong className="font-medium text-text">Export.</strong> Go to Settings → Account and
          choose “Download my data” for a JSON copy of your planner, or use Settings → Data to
          download JSON or a zip of per-table CSV files. The export is generated from your own
          database and contains only your data. Store it somewhere private.
        </p>
        <p>
          <strong className="font-medium text-text">Deletion.</strong> Go to Settings → Account →
          Delete my account. After you confirm, deletion is scheduled 24 hours ahead and every
          device is signed out. Signing in before the deadline cancels it. Once the deadline
          passes, a cleanup job deletes your account row, password hash, sign-in tokens, API
          tokens and your per-user SQLite database file. The instance owner account cannot be
          deleted while other accounts exist, so their data stays reachable.
        </p>
        <p>
          Copies of your data may remain in nightly backups for up to 30 days until those backups
          rotate out. Email queue rows and security metadata are removed on the schedules listed
          below.
        </p>
      </LegalSection>

      <LegalSection title="How long we keep data">
        <LegalList>
          <li>Planner content and connected integration data: until you delete the item, disconnect, or delete your account.</li>
          <li>Waitlist entries: until you are invited and the entry is no longer needed, or until you ask us to remove it.</li>
          <li>Account deletion cooling-off: 24 hours.</li>
          <li>Rate-limit counters: up to 24 hours after their window.</li>
          <li>Transactional email queue: 14 days.</li>
          <li>Sign-in attempt history: 180 days.</li>
          <li>Last-active presence rows: 30 days.</li>
          <li>Activity counts and assistant run metadata: 90 days.</li>
          <li>AI assistant conversation messages: 30 days, or sooner when you clear the chat.</li>
          <li>Resolved error reports: 30 days. Unresolved error reports and admin audit rows are kept only as long as needed for security and debugging.</li>
          <li>Nightly backups: 30 days.</li>
        </LegalList>
      </LegalSection>

      <LegalSection title="Your rights under the DPDP Act, 2023">
        <p>
          As a data principal under India’s Digital Personal Data Protection Act, 2023, you can ask
          to access a summary of your personal data, correct or complete it, erase it, withdraw
          consent for optional processing, and nominate someone to exercise these rights if you
          die or become incapacitated. Most of this you can do directly in Settings:
        </p>
        <LegalList>
          <li>Access and correct content in each planner section and in Settings.</li>
          <li>Export a copy in Settings → Account or Settings → Data.</li>
          <li>Delete your account in Settings → Account.</li>
          <li>Disconnect integrations in Settings → Integrations and delete API tokens in Settings → Agent access.</li>
        </LegalList>
        <p>
          For anything else, or to withdraw consent, email{" "}
          <a
            href="mailto:hello@lifevels.cloud"
            className="text-accent-text underline-offset-2 hover:underline"
          >
            hello@lifevels.cloud
          </a>
          . We will acknowledge your request and respond within a reasonable time, usually within
          30 days, after verifying that the request is yours. If you are not satisfied with our
          response, you can raise a grievance with the Data Protection Board of India under the
          Act. You also have the right to complain to the appropriate authority in your country.
        </p>
      </LegalSection>

      <LegalSection title="Security">
        <p>
          We use HTTPS in production, bcrypt for passwords, SHA-256 for one-time link tokens,
          encryption at rest for integration tokens and AI provider keys, per-user database files,
          rate limits on sign-in and waitlist forms, and metadata-only admin access. No online
          service can promise perfect security. If you notice suspicious activity or a
          vulnerability, email{" "}
          <a
            href="mailto:hello@lifevels.cloud"
            className="text-accent-text underline-offset-2 hover:underline"
          >
            hello@lifevels.cloud
          </a>{" "}
          and we will look into it. Keep your own copy of anything you cannot afford to lose.
        </p>
      </LegalSection>

      <LegalSection title="Children">
        <p>
          Lifevels is not intended for children under 18, and we do not knowingly collect their
          personal data. If you believe a child has created an account, contact us and we will
          delete it.
        </p>
      </LegalSection>

      <LegalSection title="Changes to this policy">
        <p>
          We may update this policy as the product changes. The new version will be posted here
          with a new date. If a change materially affects how we use your data, we will tell you
          in the app or by email before it takes effect, and you can export or delete your data if
          you do not agree.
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
          for privacy questions, data requests or security reports. This policy is governed by
          the laws of India.
        </p>
      </LegalSection>
    </LegalDocument>
  );
}
