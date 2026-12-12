import type { Metadata } from "next";
import LegalPage, { List, Section, Strong, TextLink } from "@/components/legal/LegalPage";
import { HOST_TOOLS_PLAN, formatPrice } from "@/lib/billing/plans";
import { COMPANY } from "@/lib/legal";

export const metadata: Metadata = {
  title: "Cancellation & Refund Policy — AutoBNBs Host Tools",
  description: "How cancelling, changing properties and refunds work for your AutoBNBs Host Tools subscription.",
  alternates: {
    canonical: "https://www.autobnbs.com/refunds",
  },
};

const plan = HOST_TOOLS_PLAN;
const extra = formatPrice(plan.additionalPropertyPrice);
const gst = plan.pricesIncludeGst ? "including GST" : "plus GST";

// Matches lib/billing/planChanges.ts (no proration either way) and the
// Stripe portal's at_period_end cancellation (scripts/stripe-setup.ts).
export default function RefundsPage() {
  return (
    <LegalPage
      eyebrow="Legal"
      title="Cancellation & Refund Policy"
      current="/refunds"
      intro={`How cancelling, changing your properties and refunds work for your ${plan.name} subscription.`}
    >
      <Section title="The short version">
        <List>
          <li>You pay monthly in advance, and you can cancel anytime.</li>
          <li>Cancelling takes effect at the end of your current billing period. You keep access until then.</li>
          <li>
            Adding a property charges {extra} ({gst}) per property straight away. Removing one lowers your bill from your
            next billing date.
          </li>
          <li>We don&apos;t give refunds or credits for part of a billing period, unused properties or unused allowances.</li>
          <li>If we charge you by mistake, we&apos;ll refund it.</li>
        </List>
      </Section>

      <Section title="1. How billing works">
        <p>
          Your {plan.name} subscription is billed monthly in advance, in {plan.currency}, on the day you subscribed and
          then on the same day each month (your &quot;billing date&quot;). It renews automatically until you cancel.
          Payments are processed by Stripe.
        </p>
      </Section>

      <Section id="cancelling" title="2. Cancelling">
        <p>
          To cancel, open the <Strong>Billing</Strong> section of your dashboard and choose to cancel your subscription.
          This opens Stripe&apos;s secure billing portal, where you confirm the cancellation.
        </p>
        <List>
          <li>Your subscription ends at the end of the billing period you&apos;ve already paid for.</li>
          <li>You keep full access to every tool until then.</li>
          <li>You won&apos;t be charged again after you cancel.</li>
          <li>We don&apos;t refund the rest of the billing period you cancel in.</li>
          <li>
            Changed your mind? You can keep your subscription from the billing portal at any time before it ends, and
            nothing changes.
          </li>
          <li>
            While your subscription is set to end, you can&apos;t change the number of properties on it. Keep the
            subscription first, then make the change.
          </li>
        </List>
      </Section>

      <Section id="adding" title="3. Adding properties">
        <List>
          <li>
            Each property you add is charged in full straight away: {extra} per property, {gst}. We don&apos;t prorate
            it for the days left in your billing period.
          </li>
          <li>The charge goes to the payment method on your subscription, and the new properties unlock once it&apos;s paid.</li>
          <li>From your next billing date, your monthly price includes the added properties.</li>
          <li>
            If the payment doesn&apos;t go through, you aren&apos;t charged, your plan doesn&apos;t change, and the charge
            isn&apos;t retried later. Update your payment method and try again.
          </li>
          <li>
            If you removed properties earlier in the same billing period, you can add back up to the number you&apos;d
            already paid for at no extra charge.
          </li>
        </List>
      </Section>

      <Section id="removing" title="4. Removing properties">
        <List>
          <li>Removing properties takes effect from your next billing date, when you&apos;re billed the lower amount.</li>
          <li>There&apos;s no refund or credit for the current billing period.</li>
          <li>You keep the properties you&apos;ve already paid for until your next billing date.</li>
          <li>
            If you have more properties saved than your new plan covers, delete the extra ones in the Cleaning Scheduler
            first.
          </li>
        </List>
      </Section>

      <Section title="5. Usage allowances">
        <p>
          Monthly allowances (walkthrough videos, AI enhances, listing optimisations and cleaner emails) reset on the 1st
          of each month, New Zealand time. Unused allowances don&apos;t roll over and can&apos;t be refunded or credited,
          including when you cancel or remove properties.
        </p>
      </Section>

      <Section id="refunds" title="6. When we do give refunds">
        <p>We&apos;ll refund you if:</p>
        <List>
          <li>we charged you by mistake, for example a duplicate charge or the wrong amount; or</li>
          <li>
            we end your subscription for a reason other than you breaking our{" "}
            <TextLink href="/terms">Terms of Service</TextLink> or not paying. We&apos;ll refund the fees you paid for the
            period after it ends.
          </li>
        </List>
        <p>
          Refunds go back to your original payment method through Stripe. They usually appear within 5 to 10 business
          days, depending on your bank. The {plan.name} service is supplied for business purposes, so the Consumer
          Guarantees Act 1993 doesn&apos;t apply to the extent permitted by section 43 of that Act (see our{" "}
          <TextLink href="/terms">Terms of Service</TextLink>).
        </p>
      </Section>

      <Section title="7. Failed payments">
        <p>
          If a monthly payment fails, Stripe will retry it and you&apos;ll keep access for a short time while it does.
          Update your payment method from the Billing section of your dashboard. If the payment still can&apos;t be
          collected, your subscription may be suspended or ended.
        </p>
      </Section>

      <Section title="8. Questions about a charge">
        <p>
          If something on your bill doesn&apos;t look right, email us at{" "}
          <TextLink href={`mailto:${COMPANY.email}?subject=Billing%20question`}>{COMPANY.email}</TextLink> before
          disputing it with your bank, and we&apos;ll sort it out. You can see all your invoices in the billing portal
          from the Billing section of your dashboard.
        </p>
      </Section>
    </LegalPage>
  );
}
