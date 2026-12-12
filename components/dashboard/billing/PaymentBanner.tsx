import { AlertCircle, CreditCard } from "lucide-react";
import { paymentFailedMessage } from "@/lib/billing/paymentDates";
import { updateCardPath } from "@/lib/billing/paymentLinks";
import { secondaryButton } from "../cleaning/ui";

// At the top of every dashboard section while a renewal payment is
// failing, with the same "update your card by" date as the emails
// (profiles.payment_due_by: Stripe's last retry). The button opens the
// Stripe portal on updating the card, and the overdue payment is taken as
// soon as it's saved (app/dashboard/update-card).
export default function PaymentBanner({ dueBy, declined }: { dueBy: string | null; declined?: boolean }) {
  return (
    <div
      role="alert"
      className="rounded-2xl border border-red-200 bg-red-50 px-5 py-4 mb-6 flex flex-wrap items-center gap-3 text-sm text-red-800"
    >
      <AlertCircle size={16} className="shrink-0" />
      <p className="flex-1 min-w-[12rem]">
        {declined && "That card was declined too. "}
        {paymentFailedMessage(dueBy)}
      </p>
      <a href={updateCardPath} className={secondaryButton}>
        <CreditCard size={16} /> Update your card
      </a>
    </div>
  );
}
