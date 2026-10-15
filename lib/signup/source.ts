import { clampProperties } from "@/lib/billing/plans";
import { dummyBillingSource } from "@/lib/billing/source";

export type SignupDetails = {
  name: string;
  email: string;
  password: string;
  properties: number;
};

export type SignupResult = {
  // Where to send the host next: Stripe Checkout once billing is live,
  // the dashboard for now.
  redirectTo: string;
};

// Creating a Host Tools account goes through here. A real version would:
// 1. create the user with Supabase Auth (signUp with email + password),
// 2. call our own API route, which creates a Stripe Checkout Session in
//    subscription mode for HOST_TOOLS_PLAN.stripePriceId with
//    quantity = properties, and
// 3. return the Checkout URL as redirectTo.
// Swap `signupSource` below; the page doesn't change.
export interface SignupSource {
  // False while sign-up is a front-end preview, so the page can say that
  // no account was created.
  readonly live: boolean;
  signUp(details: SignupDetails): Promise<SignupResult>;
}

export const MIN_PASSWORD_LENGTH = 8;

export const dummySignupSource: SignupSource = {
  live: false,

  async signUp(details) {
    if (!details.name.trim()) throw new Error("Please enter your name.");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(details.email.trim())) throw new Error("Please enter a valid email address.");
    if (details.password.length < MIN_PASSWORD_LENGTH) {
      throw new Error(`Your password needs at least ${MIN_PASSWORD_LENGTH} characters.`);
    }
    await new Promise((r) => setTimeout(r, 700));
    // So the dashboard's sample plan shows the number chosen here (until
    // the page is reloaded).
    await dummyBillingSource.updateProperties(clampProperties(details.properties));
    return { redirectTo: "/dashboard" };
  },
};

export const signupSource: SignupSource = dummySignupSource;
