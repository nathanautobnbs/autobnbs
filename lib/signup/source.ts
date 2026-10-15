import { clampProperties } from "@/lib/billing/plans";
import { browserSupabase } from "@/lib/supabase/browser";
import { authCallbackUrl } from "@/lib/supabase/redirects";

export type SignupDetails = {
  name: string;
  email: string;
  password: string;
  properties: number;
};

export type SignupResult =
  // Signed in straight away (email confirmation is off): go here next.
  | { status: "signed_in"; redirectTo: string }
  // Supabase emailed a confirmation link; the account works once it's clicked.
  | { status: "confirm_email" };

// Creating a Host Tools account goes through here. Once billing is live,
// a signed-in result would go to a Stripe Checkout Session (subscription
// mode, HOST_TOOLS_PLAN.stripePriceId, quantity = properties) instead of
// straight to the dashboard.
export interface SignupSource {
  signUp(details: SignupDetails): Promise<SignupResult>;
}

export const MIN_PASSWORD_LENGTH = 8;

export const supabaseSignupSource: SignupSource = {
  async signUp(details) {
    const name = details.name.trim();
    const email = details.email.trim();
    if (!name) throw new Error("Please enter your name.");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("Please enter a valid email address.");
    if (details.password.length < MIN_PASSWORD_LENGTH) {
      throw new Error(`Your password needs at least ${MIN_PASSWORD_LENGTH} characters.`);
    }

    // name and properties go into the user's metadata; the database's
    // handle_new_user trigger copies them into their profile row.
    const { data, error } = await browserSupabase().auth.signUp({
      email,
      password: details.password,
      options: {
        data: { name, properties: clampProperties(details.properties) },
        emailRedirectTo: authCallbackUrl("/dashboard"),
      },
    });
    if (error) {
      if (error.code === "user_already_exists") throw new Error("There's already an account with that email. Try logging in.");
      if (error.code === "weak_password") throw new Error("Please choose a stronger password.");
      throw new Error(error.message || "Couldn't create your account. Please try again.");
    }
    // With confirmation on, an email that's already registered comes back
    // as a user with no identities (Supabase doesn't reveal it otherwise).
    if (data.user && data.user.identities?.length === 0) {
      throw new Error("There's already an account with that email. Try logging in.");
    }
    return data.session ? { status: "signed_in", redirectTo: "/dashboard" } : { status: "confirm_email" };
  },
};

export const signupSource: SignupSource = supabaseSignupSource;
