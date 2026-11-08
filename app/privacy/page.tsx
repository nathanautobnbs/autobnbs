import type { Metadata } from "next";
import LegalPage, { List, Section, Strong, TextLink } from "@/components/legal/LegalPage";
import { HOST_TOOLS_PLAN } from "@/lib/billing/plans";
import { COMPANY, PRIVACY_LAST_UPDATED } from "@/lib/legal";

export const metadata: Metadata = {
  title: "Privacy Policy — AutoBNBs Host Tools",
  description: "How AutoBNBs collects, uses, stores and protects personal information under the New Zealand Privacy Act 2020.",
  alternates: {
    canonical: "https://autobnbs.com/privacy",
  },
};

const plan = HOST_TOOLS_PLAN;

const processors: { name: string; purpose: string; data: string }[] = [
  {
    name: "Supabase",
    purpose: "Database and account sign-in",
    data: "Account details, property details, booking dates, cleaner details and messages, house information, saved listing drafts, photos and walkthrough videos",
  },
  {
    name: "Stripe",
    purpose: "Payments, subscriptions and invoices",
    data: "Name, email, billing address, card details (held by Stripe, never by us), payment history",
  },
  {
    name: "Resend",
    purpose: "Sending emails to you and your cleaners",
    data: "Email addresses, names, cleaning job details, chat messages, and support requests with any screenshots attached",
  },
  {
    name: "Vercel",
    purpose: "Hosting the website and routing AI requests (Vercel AI Gateway)",
    data: "Everything passing through the site, request logs including IP addresses",
  },
  {
    name: "OpenAI, via Vercel AI Gateway",
    purpose: "AI listing text, photo advice, walkthrough photo checks and guest replies",
    data: "Listing text, house information, photos, guest messages",
  },
  {
    name: "BytePlus",
    purpose: "AI photo enhancement and walkthrough videos",
    data: "Property photos you upload",
  },
  {
    name: "Hospitable",
    purpose: "Connecting to Airbnb messaging for AI Guest Replies",
    data: "Guest names, guest messages and booking details for listings where we're a co-host",
  },
];

export default function PrivacyPage() {
  return (
    <LegalPage
      eyebrow="Legal"
      title="Privacy Policy"
      current="/privacy"
      lastUpdated={PRIVACY_LAST_UPDATED}
      intro="How we collect, use, store and protect personal information when you use AutoBNBs Host Tools, in line with the New Zealand Privacy Act 2020."
    >
      <Section title="1. Who we are">
        <p>
          This policy is from <Strong>{COMPANY.legalName}</Strong> (&quot;{COMPANY.tradingName}&quot;, &quot;we&quot;,
          &quot;us&quot;), a New Zealand company (company number {COMPANY.companyNumber}, NZBN {COMPANY.nzbn}). It
          explains how we handle personal information in the {plan.name} service and on autobnbs.com. We follow the
          Information Privacy Principles in the Privacy Act 2020.
        </p>
        <p>
          It covers information about you as a host, and about people whose details you give us, such as your cleaners
          and guests.
        </p>
      </Section>

      <Section title="2. What we collect">
        <List>
          <li>
            <Strong>Account details:</Strong> your name, email address and password (stored securely as a one-way hash,
            so we can&apos;t read it). If you sign in with Google, we receive your name, email address and profile
            picture from Google.
          </li>
          <li>
            <Strong>Billing details:</Strong> your plan, number of properties, subscription status and payment history.
            Card details are entered on Stripe&apos;s pages and held by Stripe; we never see or store your full card
            number.
          </li>
          <li>
            <Strong>Property details:</Strong> property names, addresses or locations, check-in and check-out times,
            your contact details for cleaners, house information you write for AI Guest Replies, and listing text you
            give the Listing Optimiser.
          </li>
          <li>
            <Strong>Booking dates from iCal:</Strong> the calendar links you connect and the booking information in
            them, such as check-in and check-out dates and the booking summary the platform includes.
          </li>
          <li>
            <Strong>Cleaner contact details:</Strong> names, email addresses and any other details you add for your
            cleaners, plus their responses to cleaning jobs and the chat messages between you and them.
          </li>
          <li>
            <Strong>Guest messages:</Strong> if you use AI Guest Replies and add us as a co-host on Airbnb, we receive
            guest names, messages and the booking details Airbnb shares with co-hosts for those listings, through
            Hospitable. We also keep the replies the AI drafts or sends.
          </li>
          <li>
            <Strong>Photos and videos:</Strong> property photos you upload to the Image Refinery or Walkthrough Builder, the
            enhanced versions we make, and your finished walkthrough videos. Saved listing drafts and optimised listings
            are kept with each property too.
          </li>
          <li>
            <Strong>Usage and technical information:</Strong> how many AI enhances, optimisations, videos and emails
            you&apos;ve used each month, and technical logs such as IP address, browser type, pages requested and
            errors.
          </li>
          <li>
            <Strong>Messages to us:</Strong> anything you send us through our contact form or by email.
          </li>
          <li>
            <Strong>Support requests:</Strong> the subject and message you send with the Contact support form in your
            dashboard, and any screenshot you attach. Each request also includes your name, email address, phone
            number, account ID and plan, so we know whose account it is about. We keep a record of when each request
            was sent and its subject, to limit how many can be sent.
          </li>
        </List>
      </Section>

      <Section title="3. Information about your cleaners and guests">
        <p>
          When you give us details about cleaners or connect guest messages, you&apos;re responsible for having the
          right to share that information with us and for letting those people know how it will be used, including by
          pointing them to this policy. We only use their information to provide the Service to you. For example, we
          email your cleaners about jobs you schedule, and the AI reads guest messages to draft replies.
        </p>
      </Section>

      <Section title="4. Why we use it">
        <p>We use personal information to:</p>
        <List>
          <li>create and manage your account and let you sign in;</li>
          <li>take payments, manage your subscription and send receipts;</li>
          <li>schedule cleans from your booking dates and email your cleaners;</li>
          <li>generate AI listing text, photo edits, walkthrough videos, photo advice and guest replies;</li>
          <li>track and enforce monthly usage limits;</li>
          <li>
            answer your questions and support requests. We use the messages and screenshots you send us only to help
            with your request and to fix the problems they report;
          </li>
          <li>keep the Service secure, prevent misuse and fix problems;</li>
          <li>tell you about changes to the Service, your plan or these policies; and</li>
          <li>meet our legal obligations, such as keeping tax and accounting records.</li>
        </List>
        <p>
          We don&apos;t sell personal information, and we don&apos;t use it for third-party advertising. We don&apos;t
          use your content to train our own AI models.
        </p>
      </Section>

      <Section title="5. AI processing">
        <p>
          To create AI output, we send the relevant content to our AI providers: listing text, house information and
          guest messages to OpenAI through Vercel AI Gateway, and photos to OpenAI and BytePlus. They process it to
          return a result to us, under their terms for business API customers. Please don&apos;t put sensitive personal
          information, such as health details or passwords, into listing text, house information or photos.
        </p>
      </Section>

      <Section title="6. How we store and protect it">
        <List>
          <li>
            Your account and tool data are stored in our Supabase database, with access restricted so each account can
            only reach its own data.
          </li>
          <li>Information travels to and from the site over encrypted HTTPS connections.</li>
          <li>
            Image Refinery photos, their enhanced versions and finished walkthrough videos are saved to the property in
            your account, in private storage that only your login can open, so they&apos;re there next time. Photos you
            upload to the Walkthrough Builder are only used to make the video and aren&apos;t kept. Our AI providers may
            keep photos briefly under their own terms.
          </li>
          <li>
            Support requests and their screenshots are emailed to our support inbox; screenshots aren&apos;t saved in
            our database.
          </li>
          <li>
            Some tool data and settings are kept in your own browser&apos;s storage on your device. Clearing your browser
            data removes it.
          </li>
          <li>Only people who need access to run and support the Service can reach personal information.</li>
        </List>
        <p>
          No system is completely secure. If a privacy breach is likely to cause serious harm, we&apos;ll notify the
          Office of the Privacy Commissioner and the people affected, as the Privacy Act requires.
        </p>
      </Section>

      <Section id="processors" title="7. Third-party processors">
        <p>
          We use these providers to run the Service. They process personal information on our behalf, for the purposes
          below.
        </p>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[34rem] text-sm text-left border-collapse">
            <thead>
              <tr className="border-b border-gray-900/15 text-gray-900">
                <th scope="col" className="py-2 pr-4 font-display font-semibold">Provider</th>
                <th scope="col" className="py-2 pr-4 font-display font-semibold">What for</th>
                <th scope="col" className="py-2 font-display font-semibold">Information involved</th>
              </tr>
            </thead>
            <tbody>
              {processors.map((p) => (
                <tr key={p.name} className="border-b border-gray-900/10 align-top">
                  <td className="py-3 pr-4 font-medium text-gray-900">{p.name}</td>
                  <td className="py-3 pr-4">{p.purpose}</td>
                  <td className="py-3">{p.data}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p>
          If you sign in with Google, Google also processes your sign-in under its own privacy policy. We may disclose
          information if the law requires it, or to a buyer if we sell or restructure our business.
        </p>
      </Section>

      <Section title="8. Information sent overseas">
        <p>
          Most of our providers store or process information outside New Zealand, including in the United States and,
          for BytePlus, in the Asia Pacific region (Malaysia). Before sending personal information overseas, we take
          reasonable steps to make sure it will be protected in a way that, overall, gives safeguards comparable to the
          Privacy Act 2020, as Information Privacy Principle 12 requires. This includes choosing established providers
          with published security and data protection terms.
        </p>
      </Section>

      <Section title="9. Cookies and browser storage">
        <p>
          We use cookies to keep you signed in, and your browser&apos;s local storage to remember some tool data and
          settings. We don&apos;t use advertising or cross-site tracking cookies.
        </p>
      </Section>

      <Section id="retention" title="10. How long we keep it">
        <List>
          <li>
            We keep your account and tool data, including saved photos and walkthrough videos, while you have an account
            with us. Deleting a photo, a property or your account deletes its saved files.
          </li>
          <li>
            If your subscription ends, we keep your account and property details for up to 12 months so you can pick up
            where you left off if you resubscribe. After that, we delete or anonymise them. You can ask us to delete
            them sooner.
          </li>
          <li>
            We keep billing and transaction records for seven years, as New Zealand tax law requires. Stripe keeps its
            own payment records under its own obligations.
          </li>
          <li>
            We keep support requests, and any screenshots attached, for up to two years after we last reply, so we can
            look back if the same problem comes up again. Then we delete them. You can ask us to delete them sooner.
            The record of when each request was sent is deleted with your account.
          </li>
          <li>Technical logs are kept for a short time, usually no more than a few weeks.</li>
        </List>
      </Section>

      <Section id="your-rights" title="11. Your rights: access and correction">
        <p>Under the Privacy Act 2020 you can:</p>
        <List>
          <li>ask whether we hold personal information about you, and ask to see it;</li>
          <li>ask us to correct information you think is wrong; and</li>
          <li>ask us to delete your account and the information we hold about you.</li>
        </List>
        <p>
          Many details can be updated directly in your dashboard. Otherwise, email us at{" "}
          <TextLink href={`mailto:${COMPANY.email}?subject=Privacy%20request`}>{COMPANY.email}</TextLink> with
          &quot;Privacy request&quot; in the subject line. We may need to confirm your identity first. We&apos;ll respond
          as soon as we can, and within 20 working days. There&apos;s no charge. If we can&apos;t correct information
          as you ask, you can ask us to attach a statement of the correction you wanted.
        </p>
        <p>
          Cleaners and guests can also contact us about information we hold about them. We may refer them to the host
          who gave us their details.
        </p>
      </Section>

      <Section id="contact" title="12. Privacy questions and complaints">
        <p>
          For any privacy question, request or complaint, contact our privacy officer at{" "}
          <TextLink href={`mailto:${COMPANY.email}?subject=Privacy%20request`}>{COMPANY.email}</TextLink>. If
          you&apos;re not happy with our response, you can complain to the Office of the Privacy Commissioner at{" "}
          <TextLink href="https://www.privacy.org.nz">privacy.org.nz</TextLink>.
        </p>
      </Section>

      <Section title="13. Changes to this policy">
        <p>
          We may update this policy from time to time. The &quot;Last updated&quot; date at the top shows when it last
          changed. If we make a significant change, we&apos;ll let you know by email or in the dashboard. Our{" "}
          <TextLink href="/terms">Terms of Service</TextLink> explain how the Service works.
        </p>
      </Section>
    </LegalPage>
  );
}
