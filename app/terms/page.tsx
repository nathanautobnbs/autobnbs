import type { Metadata } from "next";
import LegalPage, { List, Section, Strong, TextLink } from "@/components/legal/LegalPage";
import { FOUNDING_DISCOUNT, FOUNDING_OFFER_TAGLINE, FOUNDING_PRICES, HOST_TOOLS_PLAN, formatPrice } from "@/lib/billing/plans";
import { CO_HOST_EMAIL, COMPANY, TERMS_LAST_UPDATED } from "@/lib/legal";

export const metadata: Metadata = {
  title: "Terms of Service — AutoBNBs Host Tools",
  description: "The terms that apply to your AutoBNBs Host Tools subscription.",
  alternates: {
    canonical: "https://www.autobnbs.com/terms",
  },
};

const plan = HOST_TOOLS_PLAN;
const first = formatPrice(plan.firstPropertyPrice);
const extra = formatPrice(plan.additionalPropertyPrice);
const foundingFirst = formatPrice(FOUNDING_PRICES.first);
const gst = plan.pricesIncludeGst ? "including GST" : "plus GST";

export default function TermsPage() {
  return (
    <LegalPage
      eyebrow="Legal"
      title="Terms of Service"
      current="/terms"
      lastUpdated={TERMS_LAST_UPDATED}
      intro={`These terms cover your ${plan.name} subscription. Please read them before you sign up. They're written in plain English, but they're still a binding agreement.`}
    >
      <Section title="1. Who we are">
        <p>
          {plan.name} is provided by <Strong>{COMPANY.legalName}</Strong> (&quot;{COMPANY.tradingName}&quot;,
          &quot;we&quot;, &quot;us&quot;), a New Zealand company (company number {COMPANY.companyNumber}, NZBN{" "}
          {COMPANY.nzbn}) based at {COMPANY.location}. You can contact us at{" "}
          <TextLink href={`mailto:${COMPANY.email}`}>{COMPANY.email}</TextLink>.
        </p>
        <p>
          These terms apply to the {plan.name} subscription (the &quot;Service&quot;): the Cleaning Scheduler, Listing
          Optimiser, Image Refinery, Walkthrough Builder, Event Finder, AI Guest Replies and anything else we include in
          the {plan.name} dashboard. Our full-management services are covered by a separate agreement.
        </p>
        <p>
          &quot;You&quot; means the person or business that signs up. If you sign up on behalf of a business, you
          confirm you have authority to bind that business to these terms.
        </p>
      </Section>

      <Section title="2. Business use and the Consumer Guarantees Act">
        <p>
          The Service is supplied for business purposes: it&apos;s a tool for running short-term rental properties. By
          signing up, you confirm that you&apos;re acquiring the Service for the purposes of a business.
        </p>
        <p>
          Because of that, we both agree that, to the extent permitted by section 43 of the Consumer Guarantees Act 1993,
          the Consumer Guarantees Act 1993 does not apply to the Service or to these terms.
        </p>
      </Section>

      <Section title="3. Eligibility">
        <p>To use the Service, you must:</p>
        <List>
          <li>be at least 18 years old;</li>
          <li>use the Service for a genuine short-term rental or hosting business; and</li>
          <li>
            have the right to manage each property you add, including the right to share its details, booking calendar
            and messages with us.
          </li>
        </List>
      </Section>

      <Section title="4. Your account">
        <List>
          <li>Give us accurate details when you sign up, and keep them up to date.</li>
          <li>
            Keep your password secure. You&apos;re responsible for everything done through your account, including by
            anyone you share access with.
          </li>
          <li>
            Tell us straight away at <TextLink href={`mailto:${COMPANY.email}`}>{COMPANY.email}</TextLink> if you think
            someone has used your account without permission.
          </li>
        </List>
      </Section>

      <Section id="billing" title="5. Subscription and billing">
        <p>
          The {plan.name} plan costs <Strong>{first} a month for your first property</Strong> and{" "}
          <Strong>{extra} a month for each additional property</Strong>, {gst}, in {plan.currency}. For example, three
          properties cost {formatPrice(plan.firstPropertyPrice + 2 * plan.additionalPropertyPrice)} a month, {gst}. A
          plan can cover between {plan.minProperties} and {plan.maxProperties} properties.
        </p>
        <List>
          <li>
            You pay monthly in advance, on the day you subscribe and then on the same day each month (your
            &quot;billing date&quot;). Your subscription renews automatically each month until you cancel.
          </li>
          <li>
            Payments are processed by Stripe. You authorise us to charge your payment method on each billing date and
            for any properties you add, as described below.
          </li>
          <li>
            If a payment fails, Stripe will retry it and you&apos;ll keep access for a short time while it does. If the
            payment still can&apos;t be collected, we may suspend or end your subscription.
          </li>
          <li>
            We may change our prices. We&apos;ll give you at least 30 days&apos; notice by email, and the new price
            will apply from your first billing date after the notice period ends. If you don&apos;t want to pay the new
            price, you can cancel before then.
          </li>
        </List>
      </Section>

      <Section id="founding-members" title="6. Founding member offer">
        <p>
          If you subscribed during our founding member offer, you get{" "}
          <Strong>{FOUNDING_OFFER_TAGLINE}</Strong>: your first property costs{" "}
          <Strong>{foundingFirst} a month</Strong>, {gst}, which is {formatPrice(FOUNDING_DISCOUNT)} a month off the
          standard price. Stripe shows it as a discount on each invoice.
        </p>
        <List>
          <li>
            <Strong>First property only.</Strong> The discount applies to the first property on your plan. Each
            additional property is charged at the standard {extra} a month, {gst}.
          </li>
          <li>
            <Strong>For as long as your subscription stays active.</Strong> It continues each month while your
            subscription does, including when you add or remove properties and while Stripe retries a failed payment.
            We won&apos;t raise your founding member price for your first property while your subscription continues,
            even if we change our standard prices under section 5. Prices for additional properties can change as set
            out in section 5.
          </li>
          <li>
            <Strong>Lost if your subscription ends.</Strong> If you cancel and your subscription ends, or it ends
            because a payment couldn&apos;t be collected, the discount ends with it. If you subscribe again later, you
            pay the standard price at that time, and the founding member price can&apos;t be restored. If you cancel
            but keep your subscription from the billing portal before it ends, you keep the discount.
          </li>
          <li>
            It&apos;s only available on subscriptions started at checkout before the offer&apos;s end date shown on
            our website. It&apos;s added automatically, applies once per account, can&apos;t be transferred, and
            can&apos;t be exchanged for cash or credit.
          </li>
        </List>
      </Section>

      <Section title="7. Adding and removing properties">
        <p>
          You can change the number of properties on your plan at any time from the Billing section of your dashboard.
          We don&apos;t prorate changes in either direction.
        </p>
        <p>
          <Strong>Adding properties.</Strong> Each property you add is charged in full straight away, at {extra} per
          property ({gst}), using your payment method on file. The extra properties are unlocked once that payment
          goes through. From your next billing date, your monthly price includes them. If the payment doesn&apos;t go
          through, you aren&apos;t charged and your plan stays as it was. If you removed properties earlier in the
          same billing period, you can add back up to the number you had already paid for at no extra charge.
        </p>
        <p>
          <Strong>Removing properties.</Strong> Removing properties takes effect from your next billing date, when
          you&apos;ll be billed the lower amount. There&apos;s no refund or credit for the current billing period, and
          you keep the properties you&apos;ve already paid for until your next billing date. You&apos;ll need to delete
          a saved property from the Cleaning Scheduler before your plan can go below the number of properties you have
          saved.
        </p>
      </Section>

      <Section title="8. Cancelling">
        <p>
          You can cancel at any time from the Billing section of your dashboard, which opens Stripe&apos;s secure
          billing portal. Your cancellation takes effect at the end of your current billing period. You keep full
          access until then, and you won&apos;t be charged again. We don&apos;t refund the remainder of a billing
          period after you cancel.
        </p>
        <p>
          You can change your mind and keep your subscription from the billing portal any time before it ends. You
          can&apos;t change the number of properties while your subscription is set to end. See our{" "}
          <TextLink href="/refunds">Cancellation &amp; Refund Policy</TextLink> for the full details.
        </p>
      </Section>

      <Section title="9. Usage limits">
        <p>
          Each {plan.name} account includes the following each month. The limits are per account, not per property, and
          reset on the 1st of each month, New Zealand time:
        </p>
        <List>
          <li>{plan.walkthroughVideosPerMonth} AI walkthrough videos (Walkthrough Builder)</li>
          <li>{plan.aiEnhancesPerMonth} AI photo enhances (Image Refinery)</li>
          <li>
            {plan.listingOptimisationsPerMonth} listing optimisations (Listing Optimiser). A full optimisation covers
            every section of a listing; regenerating one section counts as a fifth of an optimisation.
          </li>
          <li>{plan.cleaningEmailsPerMonth} cleaner emails, including cleaning job emails and chat emails to cleaners</li>
        </List>
        <p>
          Unused allowances don&apos;t roll over and can&apos;t be exchanged for a refund or credit. Once you reach a
          limit, that feature is unavailable until it resets. We may also apply reasonable rate limits to protect the
          Service, and we may change these limits with notice as described in section 20.
        </p>
      </Section>

      <Section title="10. Acceptable use">
        <p>You must not use the Service to:</p>
        <List>
          <li>break any law, or Airbnb&apos;s or any other platform&apos;s terms and policies;</li>
          <li>create listings, photos or messages that are false, misleading or deceptive;</li>
          <li>harass, discriminate against or mislead guests, cleaners or anyone else;</li>
          <li>upload content you don&apos;t have the right to use, or that is unlawful or offensive;</li>
          <li>send spam, or contact cleaners who haven&apos;t agreed to hear from you;</li>
          <li>
            try to get around usage limits, access other people&apos;s accounts or data, or interfere with, probe,
            reverse engineer or overload the Service; or
          </li>
          <li>resell the Service or let people outside your business use your account.</li>
        </List>
      </Section>

      <Section id="ai" title="11. AI-generated content">
        <p>
          Several tools use artificial intelligence to create listing text, edited photos, walkthrough videos, photo
          advice and replies to guests. AI can make mistakes. It can get facts wrong, describe features your property
          doesn&apos;t have, or change a photo in ways you didn&apos;t intend.
        </p>
        <p>
          <Strong>
            You must check all AI-generated listings, photos, videos and guest replies before you rely on or publish
            them.
          </Strong>{" "}
          You are responsible for anything you publish or send, including AI Guest Replies sent automatically under the
          settings you choose. The AI only knows what you give it, so keep your house information accurate and up to
          date.
        </p>
        <p>
          <Strong>Photos must accurately represent your property.</Strong> Airbnb requires listing photos to show the
          property as it really is. Don&apos;t use AI enhance or Tidy up to add things that aren&apos;t there, remove
          permanent features or damage, change the view, make a room look larger, or otherwise make a space look different from what guests
          will find. Use the results to improve lighting, clarity and presentation, and compare every edited photo with
          the original before you use it. You are responsible for making sure your listing photos accurately show the property.
        </p>
        <p>
          AI output is provided as-is. We don&apos;t promise that it will be accurate, complete, original or suitable
          for your purposes, or that it will improve your bookings or revenue.
        </p>
      </Section>

      <Section title="12. Airbnb and other platforms">
        <p>
          {COMPANY.tradingName} is not affiliated with, endorsed by or sponsored by Airbnb. You are responsible for
          complying with Airbnb&apos;s Terms of Service, host policies, content and photo rules and community
          standards, and with any other platform you list on. You&apos;re also responsible for complying with local
          laws that apply to your properties, such as registrations, consents, health and safety, and tax.
        </p>
        <p>
          We aren&apos;t responsible for any action Airbnb or another platform takes against your listing or account,
          including removing a listing, lowering its ranking or suspending your account.
        </p>
      </Section>

      <Section id="co-host" title="13. Co-host access for AI Guest Replies">
        <p>
          AI Guest Replies works by adding us ({CO_HOST_EMAIL}) as a co-host on your Airbnb listings. When you invite us
          as a co-host, you authorise us, and our messaging provider Hospitable, to:
        </p>
        <List>
          <li>read guest messages and the booking details Airbnb shares with co-hosts for those listings; and</li>
          <li>send replies to your guests on your behalf, as drafts for your approval or automatically, depending on your settings.</li>
        </List>
        <p>
          We use this access only to provide AI Guest Replies and related support. We won&apos;t change your listing,
          pricing, calendar or payout settings. We recommend giving us the lowest co-host permission level Airbnb allows
          for messaging.
        </p>
        <p>
          You can remove us as a co-host at any time in Airbnb. AI Guest Replies stops working for that listing as soon
          as you do. You can also ask us to remove ourselves. When your subscription ends, we&apos;ll stop using
          co-host access and remove ourselves from your listings.
        </p>
      </Section>

      <Section title="14. Cleaners and other people's information">
        <p>
          When you add cleaners or connect booking calendars and guest messages, you give us information about other
          people. You confirm that you have the right to share it with us and that you&apos;ve told those people how it
          will be used, as described in our <TextLink href="/privacy">Privacy Policy</TextLink>. Your arrangements with
          your cleaners, including paying them, are between you and them.
        </p>
      </Section>

      <Section title="15. Third-party services">
        <p>
          The Service relies on third-party providers, including Stripe for payments, Supabase for data storage and
          sign-in, Resend for email, Vercel for hosting, BytePlus and OpenAI (through Vercel AI Gateway) for AI
          features, Hospitable for Airbnb messaging, and the booking calendars (iCal feeds) you connect. Their services
          are subject to their own terms. We choose our providers carefully, but we aren&apos;t responsible for their
          outages, errors or changes, and we may change providers at any time.
        </p>
      </Section>

      <Section title="16. Your content and our service">
        <p>
          You keep ownership of the content you give us, such as property details, photos and house information. You
          give us permission to store, copy, process and adapt it, and to send it to our providers, only as needed to
          provide and support the Service. As between you and us, you can use the AI output we generate for you in
          your business.
        </p>
        <p>
          We own the Service, including its software, design and branding. These terms don&apos;t give you any rights
          in it beyond using the Service while you&apos;re subscribed.
        </p>
      </Section>

      <Section title="17. Availability">
        <p>
          We work hard to keep the Service running, but we can&apos;t promise it will always be available, error-free or
          uninterrupted. We may need to pause it for maintenance, and we may change, add or remove features over time.
          If we remove a major feature, we&apos;ll let you know.
        </p>
      </Section>

      <Section id="liability" title="18. Limitation of liability">
        <p>To the maximum extent permitted by law:</p>
        <List>
          <li>
            the Service is provided &quot;as is&quot;, and we make no promises about it beyond those set out in these
            terms;
          </li>
          <li>
            we aren&apos;t liable for any indirect or consequential loss, or for lost bookings, revenue, profits,
            reputation or data, or for any action Airbnb or another platform takes against you, however it arises
            (including in negligence);
          </li>
          <li>
            our total liability to you for all claims relating to the Service or these terms is limited to the
            subscription fees you paid us in the three months before the event that gave rise to the claim; and
          </li>
          <li>
            you&apos;re responsible for, and will cover our reasonable costs of, any claim made against us because of
            content you publish or send through the Service, or because you broke these terms or a platform&apos;s
            rules.
          </li>
        </List>
        <p>Nothing in these terms limits any liability that cannot be limited or excluded by law.</p>
      </Section>

      <Section title="19. Suspension and termination">
        <p>
          You can end your subscription at any time by cancelling it (see section 8). We may suspend or end your
          account, with notice where reasonable, if you break these terms, don&apos;t pay what you owe, or use the
          Service in a way that could harm us, our providers, other users, guests or cleaners. If we end your
          subscription for any other reason, we&apos;ll give you at least 30 days&apos; notice and refund any fees
          you&apos;ve paid for the period after it ends.
        </p>
        <p>
          When your subscription ends, your access to the {plan.name} dashboard ends too. What happens to your data
          after that is described in our <TextLink href="/privacy">Privacy Policy</TextLink>. Sections 10, 11, 15, 17
          and 20 continue to apply after your subscription ends.
        </p>
      </Section>

      <Section title="20. Changes to these terms">
        <p>
          We may update these terms from time to time. If a change materially affects you, we&apos;ll email you at
          least 14 days before it takes effect. The &quot;Last updated&quot; date at the top shows when they last
          changed. If you keep using the Service after a change takes effect, you accept the updated terms. If you
          don&apos;t agree, you can cancel before then.
        </p>
      </Section>

      <Section title="21. Governing law">
        <p>
          These terms are governed by the laws of New Zealand, and the courts of New Zealand have jurisdiction over any
          dispute about them. Before going to court, we both agree to try to resolve any dispute by talking to each
          other in good faith.
        </p>
      </Section>

      <Section title="22. General">
        <List>
          <li>
            These terms, together with our <TextLink href="/privacy">Privacy Policy</TextLink> and{" "}
            <TextLink href="/refunds">Cancellation &amp; Refund Policy</TextLink>, are the whole agreement between us
            about the Service.
          </li>
          <li>If any part of these terms can&apos;t be enforced, the rest still applies.</li>
          <li>If we don&apos;t enforce a right straight away, we haven&apos;t given it up.</li>
          <li>
            You can&apos;t transfer your account or these terms to someone else without our written agreement. We may
            transfer them as part of selling or restructuring our business.
          </li>
          <li>We&apos;ll send notices to the email address on your account.</li>
        </List>
      </Section>
    </LegalPage>
  );
}
