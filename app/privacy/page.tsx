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

// Every service that handles personal information for us, and where it's
// held. Keep in step with the code (lib/ai/models.ts, lib/events, lib/email,
// app/api/contact) and SECURITY.md.
const processors: { name: string; purpose: string; data: string; where: string }[] = [
  {
    name: "Supabase",
    purpose: "Database, file storage and account sign-in",
    data: "Account details, property details, booking dates, cleaner details and messages, house information, guest messages, saved listing drafts, photos and walkthrough videos",
    where: "Sydney, Australia",
  },
  {
    name: "Vercel",
    purpose: "Hosting the website and app",
    data: "Everything passing through the site, request logs including IP addresses",
    where: "Sydney, Australia (pages and files are also cached on Vercel's global network)",
  },
  {
    name: "Stripe",
    purpose: "Payments, subscriptions and invoices",
    data: "Name, email, billing address, card details (held by Stripe, never by us), payment history",
    where: "United States",
  },
  {
    name: "Resend",
    purpose: "Sending emails to you and your cleaners, delivering contact-form enquiries and support requests to our inbox, and the newsletter (Resend holds its subscriber list)",
    data: "Email addresses, names, cleaning job details, chat messages, contact-form enquiries (name, email, phone, property details and message), support requests with any screenshots attached, and newsletter subscribers' email addresses",
    where: "United States",
  },
  {
    name: "Vercel AI Gateway, with OpenAI and Google (Gemini)",
    purpose: "AI listing text, photo advice, walkthrough photo checks, drafting replies to guest messages, and answering questions in the help chat. Requests go to OpenAI, and to Google if OpenAI is unavailable",
    data: "Listing text, house information, photos, guest messages, help chat questions",
    where: "United States",
  },
  {
    name: "BytePlus",
    purpose: "AI photo enhancement and walkthrough videos",
    data: "Property photos you upload",
    where: "Malaysia",
  },
  {
    name: "Hospitable",
    purpose: "Connecting to Airbnb messaging for AI Guest Replies",
    data: "Guest names, guest messages and booking details for listings where we're a co-host",
    where: "United States",
  },
  {
    name: "Eventfinda",
    purpose: "Finding events near your properties (Event Finder)",
    data: "The area searched (map coordinates), not your name or address",
    where: "New Zealand",
  },
  {
    name: "OpenStreetMap (Nominatim)",
    purpose: "Turning a property's address or a typed place into a map location for the Event Finder",
    data: "The address or place name searched",
    where: "Europe",
  },
  {
    name: "Cloudflare Turnstile",
    purpose: "Checking that sign-up, log-in, contact and support forms are used by people, not bots",
    data: "Browser and device signals, IP address",
    where: "Global network (United States company)",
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
        <p>
          Our Privacy Officer is <Strong>{COMPANY.privacyOfficer}</Strong>, who you can reach at{" "}
          <TextLink href={`mailto:${COMPANY.email}?subject=Privacy%20request`}>{COMPANY.email}</TextLink>.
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
            them, such as check-in and check-out dates and the booking summary the platform includes. We also keep a
            history of each booking&apos;s dates and calendar reference (not the guest or the summary), including whether
            it was later cancelled, so your reports still count stays after the platform drops them from the calendar.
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
            <Strong>Monthly reports:</Strong> totals for each property each month (nights booked, cleans, guest
            messages answered and similar), worked out from the information above, and an optional average nightly
            rate you can set to see an estimated income.
          </li>
          <li>
            <Strong>Messages to us:</Strong> anything you send us through our contact form or by email.
          </li>
          <li id="newsletter" className="scroll-mt-28">
            <Strong>Newsletter:</Strong> if you sign up, your email address. We only add you after you confirm from
            the email we send, and we only use it to send you the newsletter (hosting tips and AutoBNBs news). Every
            newsletter has an unsubscribe link, or you can email us to be taken off the list. Host Tools customers also
            see each issue in their dashboard and get an email when one comes out, which they can turn off in Email
            settings or with the link in the email; we note when you last opened the newest issue, to show the
            &quot;new&quot; dot.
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

      <Section id="ai" title="5. AI processing">
        <p>
          To create AI output, we send the relevant content to our AI providers: listing text, house information and
          guest messages to OpenAI (or, if it&apos;s unavailable, Google) through Vercel AI Gateway, and photos to
          OpenAI and BytePlus. They process it to return a result to us, under their terms for business API customers.
        </p>
        <p>
          <Strong>Help chat:</Strong> questions you type into the &quot;Ask a question&quot; chat are sent, with the
          earlier messages in that chat, to OpenAI (or Google) through Vercel AI Gateway so it can answer from our
          help pages. It can&apos;t see your account. We don&apos;t save the chat: it stays only in your open browser tab until you
          reload or leave the site. Please don&apos;t type personal details into it.
        </p>
        <p>
          <Strong>Guest messages:</Strong> if you use AI Guest Replies, each guest message for a connected listing is
          processed by AI, together with your house information, to draft a reply. Depending on your settings, the
          reply is either sent to the guest or kept as a draft for you to approve. Messages the AI can&apos;t answer are
          passed to you. Please don&apos;t put sensitive personal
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
            You can turn on two-step verification (a code from an authenticator app) in your account settings, so a
            password alone isn&apos;t enough to sign in.
          </li>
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
          <table className="w-full min-w-[44rem] text-sm text-left border-collapse">
            <thead>
              <tr className="border-b border-gray-900/15 text-gray-900">
                <th scope="col" className="py-2 pr-4 font-display font-semibold">Provider</th>
                <th scope="col" className="py-2 pr-4 font-display font-semibold">What for</th>
                <th scope="col" className="py-2 pr-4 font-display font-semibold">Information involved</th>
                <th scope="col" className="py-2 font-display font-semibold">Where it&apos;s held</th>
              </tr>
            </thead>
            <tbody>
              {processors.map((p) => (
                <tr key={p.name} className="border-b border-gray-900/10 align-top">
                  <td className="py-3 pr-4 font-medium text-gray-900">{p.name}</td>
                  <td className="py-3 pr-4">{p.purpose}</td>
                  <td className="py-3 pr-4">{p.data}</td>
                  <td className="py-3">{p.where}</td>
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
          Most of our providers store or process information outside New Zealand: our database and servers are in
          Sydney, Australia, and other providers are in the United States, Europe and, for BytePlus, Malaysia
          (see the table above). Before sending personal information overseas, we take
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
            <Strong>While you have an account:</Strong> we keep your account and tool data. Photos and walkthrough videos
            stay until you delete them, or until your account is deleted.
          </li>
          <li>
            <Strong>If your subscription ends:</Strong> we keep your account and data for 30 days, in case you come back.
            After that, the account and its data are deleted automatically. We tell you this in the email confirming
            your subscription has ended. You can ask us to delete them sooner.
          </li>
          <li>
            <Strong>If you delete your account:</Strong> your account and data, including saved photos and videos, are
            removed straight away. The only exception is billing records, which are kept for seven years as New
            Zealand tax law requires; these are held by Stripe, our payment provider.
          </li>
          <li>
            <Strong>Past cleans and cleaner chats:</Strong> deleted 12 months after the clean.
          </li>
          <li>
            <Strong>Booking history</Strong> (each booking&apos;s dates and calendar reference): kept with your account
            until you delete it.
          </li>
          <li>
            <Strong>Monthly reports:</Strong> kept with your account until you delete it. They hold totals, not
            guests&apos; or cleaners&apos; details.
          </li>
          <li>
            <Strong>Records of emails we send</Strong> (to you and your cleaners, and newsletter confirmation emails): 12
            months.
          </li>
          <li>
            <Strong>Newsletter:</Strong> your address stays on the list until you unsubscribe. After that, Resend keeps
            it marked as unsubscribed so you aren&apos;t emailed again. Ask us and we&apos;ll delete it completely.
          </li>
          <li>
            <Strong>Calendar sync records</Strong> (when each property&apos;s calendar was checked and whether it
            worked): 30 days.
          </li>
          <li>
            <Strong>Support requests</Strong>, and any screenshots attached: up to two years after we last reply, so we
            can look back if the same problem comes up again. Then we delete them. You can ask us to delete them
            sooner. The record of when each request was sent is deleted with your account.
          </li>
          <li>
            <Strong>Technical logs</Strong> are kept for a short time, usually no more than a few weeks.
          </li>
        </List>
        <p>A daily automatic cleanup deletes information once its time is up.</p>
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
          For any privacy question, request or complaint, contact our Privacy Officer, {COMPANY.privacyOfficer}, at{" "}
          <TextLink href={`mailto:${COMPANY.email}?subject=Privacy%20request`}>{COMPANY.email}</TextLink>. Please
          tell us what happened and what you&apos;d like us to do; we&apos;ll reply within 20 working days.
        </p>
        <p>
          If you&apos;re not happy with our response, you can complain to the Office of the Privacy Commissioner. You
          can make a complaint online at <TextLink href="https://www.privacy.org.nz">privacy.org.nz</TextLink>, and
          it&apos;s free.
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
