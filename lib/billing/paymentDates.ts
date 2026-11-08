// The "update your card by" date, worded the same in the emails and the
// dashboard banner. New Zealand time, so both show the same calendar date.

export function formatDueDate(iso: string | Date): string {
  return new Date(iso).toLocaleDateString("en-NZ", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "Pacific/Auckland",
  });
}

export function paymentFailedMessage(dueBy: string | Date | null): string {
  return dueBy
    ? `Your payment didn't go through. Please update your card by ${formatDueDate(dueBy)} to keep access to Host Tools.`
    : "Your payment didn't go through. Please update your card to keep access to Host Tools.";
}
