// "What are you interested in?" on the contact form. Shared by the form,
// /api/contact (the enquiry email to us and the confirmation email) and
// the links that pre-select it: /contact?interest=host-tools.
export const INTERESTS = ["management", "host-tools", "unsure"] as const;
export type Interest = (typeof INTERESTS)[number];

export const INTEREST_OPTIONS: Record<
  Interest,
  { title: string; detail: string; summary: string; addressRequired: boolean; messagePlaceholder: string }
> = {
  management: {
    title: "Management",
    detail: "We run it for you",
    summary: "Management (we run it for you)",
    addressRequired: true,
    messagePlaceholder:
      "Share anything that would help us understand your property: number of bedrooms, current situation, goals, questions…",
  },
  "host-tools": {
    title: "Host Tools",
    detail: "You run it, with our tools",
    summary: "Host Tools (you run it, with our tools)",
    addressRequired: false,
    messagePlaceholder:
      "Tell us how you host now: how many listings, what takes up your time, and which tools you'd like to try…",
  },
  unsure: {
    title: "Not sure yet",
    detail: "Help me decide",
    summary: "Not sure yet, help me decide",
    addressRequired: false,
    messagePlaceholder:
      "Tell us where you're at: are you already hosting, or just getting started? What would you like help with?",
  },
};

export function parseInterest(value: unknown): Interest | null {
  return typeof value === "string" && (INTERESTS as readonly string[]).includes(value) ? (value as Interest) : null;
}
