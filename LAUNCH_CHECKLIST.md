# Host Tools launch checklist

Audit of the `host-tools` branch on 25 October 2026. Work top to bottom. The
**Blockers** section lists what must be fixed or decided before real hosts pay.

---

## 1. Blockers

- [ ] **Stop AI Guest Replies for hosts who stop paying.** The Hospitable webhook
      (`/api/hospitable/webhook` → `lib/guest-replies/hospitable/sync.ts`) drafts
      and auto-sends AI replies for any linked property without checking the host's
      subscription. `/api/guest-replies` and `/api/guest-replies/action` only check
      login, so a cancelled host can still send messages to guests through our
      co-host account. Either add a `subscription_status` check in `syncReservation`
      and both routes, or have a written process to unlink a property in
      `/admin/hospitable` and leave the co-host role on the day a subscription ends.
      Terms §13 promises we remove ourselves.
- [ ] **Lock down `/api/contact`.** It's public and has no rate limit or bot check.
      It emails whatever address is posted, from `contact@autobnbs.com`, so anyone
      can use it to spam people from our domain and hurt Resend's sender reputation.
      The first name also goes into the email HTML unescaped. Add a rate limit (like
      `isRateLimited` in `lib/walkthrough/rateLimit.ts`), a honeypot or Turnstile,
      and HTML-escape `firstName`.
- [ ] **Switch Stripe to live mode** (section 4).
- [ ] **Set `HOSPITABLE_SEND_MESSAGES=true`** in Production, or every guest reply
      stays in test mode and never reaches the guest.
- [ ] **Publish the Google OAuth app** (Google Cloud > OAuth consent screen >
      Publish). While it's in "Testing", only listed test users can sign in with Google.
- [ ] **Set up custom SMTP for Supabase Auth** (Supabase > Authentication > Emails >
      SMTP, using Resend). Supabase's built-in sender only sends a few emails an hour,
      so confirmation and password-reset emails would fail at launch.

---

## 2. Environment variables (Vercel > Project > Settings > Environment Variables, Production)

| Variable | Required | Notes |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Yes | Supabase project URL. Build-time: redeploy after changing it. |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Yes | `sb_publishable_…`. Build-time. Without it nobody can log in. |
| `SUPABASE_SECRET_KEY` | Yes | `sb_secret_…`. Server-only. Webhooks, cleaner responses/chat, usage counters. |
| `STRIPE_SECRET_KEY` | Yes | **Live** key (`sk_live_` or a restricted `rk_live_`). |
| `STRIPE_WEBHOOK_SECRET` | Yes | `whsec_…` from the **live** webhook endpoint (section 5). |
| `STRIPE_HOST_TOOLS_PRICE_ID` | Yes | Printed by `npm run stripe:setup -- --live`. |
| `STRIPE_GST_TAX_RATE_ID` | Yes | Printed by the setup script. Billing stays off without it. |
| `GST_NUMBER` | Yes | Shown on every invoice. Billing stays off without it. |
| `STRIPE_PORTAL_CONFIGURATION_ID` | Recommended | Printed by the setup script. Without it Stripe uses the account's default portal, which may not cancel at period end as the Refunds page promises. |
| `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` | No | Not used by the current Checkout redirect flow. |
| `RESEND_API_KEY` | Yes | Cleaner job/chat emails and contact-form confirmations. |
| `CLEANING_LINK_SECRET` | Yes | Long random string. Signs cleaners' confirm/decline and chat links. Never change it after launch: that breaks links already sent. |
| `SITE_URL` | Yes | `https://www.autobnbs.com` (or the apex domain, whichever is canonical). Used for links in emails. Without it, production falls back to `https://www.autobnbs.com`. |
| `AI_GATEWAY_API_KEY` | Yes* | Listing Optimiser, photo advice, walkthrough photo checks. *On Vercel, `VERCEL_OIDC_TOKEN` is used if this is missing, but setting the key avoids surprises. |
| `BYTEPLUS_API_KEY` | Yes | Walkthrough videos (Seedance) and AI photo enhance (Seedream). Activate the models in `lib/ai/models.ts` on the BytePlus account. |
| `HOSPITABLE_API_TOKEN` | Yes | Needs property:read, reservation:read, message:read **and message:write**. |
| `HOSPITABLE_WEBHOOK_SECRET` | Yes | 24+ characters. Shorter values make the webhook reject everything. |
| `HOSPITABLE_SEND_MESSAGES` | Yes | `true` for launch (see Blockers). |
| `ADMIN_EMAILS` | Yes | Comma-separated. Who can open `/admin/hospitable` to link properties. |
| `NEXT_PUBLIC_GUEST_REPLIES_DEMO` | No | Leave unset or `false`. `true` shows made-up guests. Build-time. |

---

## 3. Supabase

### SQL files, in this order (SQL Editor; each one is safe to run again)

1. [ ] `supabase/cleaning_responses.sql`
2. [ ] `supabase/cleaning_messages.sql`
3. [ ] `supabase/accounts.sql`: profiles, properties, cleaners, bookings, jobs, house info, AI settings, listing drafts, walkthrough jobs, and host access to the two cleaning tables above
4. [ ] `supabase/billing.sql`: Stripe columns and the database-enforced property limit
5. [ ] `supabase/usage.sql`: monthly usage counters
6. [ ] `supabase/guest_replies.sql`: Hospitable links and guest conversations

If you ever re-run `cleaning_responses.sql` or `cleaning_messages.sql`, run
`accounts.sql` again afterwards. Otherwise hosts lose access to their cleaners'
replies.

### Auth settings

- [ ] Authentication > URL Configuration: **Site URL** = the production domain.
      **Redirect URLs** include `https://www.autobnbs.com/auth/callback` (add the
      apex domain too if both serve the site).
- [ ] Google provider enabled, with the production client ID and secret. The
      Supabase callback URL must be in the Google client's authorised redirect URIs.
- [ ] Custom SMTP (see Blockers). Brand the email templates (confirm sign-up,
      reset password).
- [ ] Decide whether email confirmation is on. The sign-up flow handles both.

---

## 4. Stripe (live mode)

- [ ] Put the live key in `.env.local` and run `npm run stripe:setup -- --live`.
      It creates the Host Tools price, GST tax rate, `FOUNDING30` coupon and
      Customer Portal configuration, and prints the IDs for section 2.
- [ ] Business details, bank account and statement descriptor are complete, and
      the account is activated for live payments.
- [ ] Customer Portal: check that cancellation is "at end of billing period"
      (the Refunds page promises this).
- [ ] Founding offer: `FOUNDING_OFFER_ENDS_AT` in `lib/billing/plans.ts` is `null`,
      so the offer is **off**. Set the end date (NZ offset) if it should run at launch.
- [ ] Do one real purchase on a live card, check the invoice shows GST and the GST
      number, then refund it.

---

## 5. Webhooks

| Service | URL | Setup |
| --- | --- | --- |
| Stripe (live) | `https://www.autobnbs.com/api/stripe/webhook` | Developers > Webhooks. Events: `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted`, `customer.subscription.paused`, `customer.subscription.resumed`, `invoice.paid`, `invoice.payment_failed`. Copy the signing secret to `STRIPE_WEBHOOK_SECRET`. |
| Hospitable | `https://www.autobnbs.com/api/hospitable/webhook?secret=<HOSPITABLE_WEBHOOK_SECRET>` | Hospitable > Apps > Webhooks. Events: `message.created`, `reservation.created`, `reservation.changed`. |

Use the exact canonical domain. A redirect (apex → www) can drop the POST body,
and Stripe doesn't follow redirects.

Other external setup:

- [ ] **Resend**: verify the `autobnbs.com` domain (SPF/DKIM). Every email is sent from `contact@autobnbs.com`.
- [ ] **Airbnb co-host account** `autobnbshosttools@gmail.com` is connected to Hospitable, and someone checks it daily for invites.
- [ ] **Web3Forms**: the contact form's access key is hard-coded in `app/api/contact/route.ts`. That's fine, but make sure enquiries go to an inbox someone reads.

---

## 6. Dummy, test and placeholder data still in the code

| What | Where | Status |
| --- | --- | --- |
| Sample properties on the dashboard Properties tab | `components/dashboard/Dashboard.tsx` | **Fixed**: the tab now shows the host's real Supabase properties. |
| Sample events | `lib/events/dummy.ts`, used by `lib/events/source.ts` | **Hidden**: `EVENTS_LIVE = false` (`lib/events/config.ts`) shows a "Coming soon" card instead. Before turning it on, build the Eventfinda source; flipping the flag alone shows the sample events again. |
| Made-up guest conversations | `lib/guest-replies/dummy.ts` | Off unless `NEXT_PUBLIC_GUEST_REPLIES_DEMO=true`. |
| Guest replies test mode | `HOSPITABLE_SEND_MESSAGES` | Must be `true` in production. |
| Stripe test keys/IDs | env | Swap for live (section 4). |
| Footer social links | `components/layout/Footer.tsx` | Instagram, Facebook and LinkedIn all point to `#`. Add the real URLs or remove them. |
| Homepage testimonials | `components/home/Testimonials.tsx` | They're for the management service. Make sure they're from real clients (NZ Fair Trading Act). |
| Terms list Event Finder as a feature | `app/terms/page.tsx` §1 | Fine to leave ("anything else we include"). Or remove it at the next Terms update. |

---

## 7. Route protection

The middleware (`middleware.ts`) requires a **login** for `/dashboard`, `/subscribe`,
`/admin` and the API prefixes listed in it. The **subscription** check happens in
`/dashboard` (it redirects to `/subscribe`) and in `requireSubscriber()` on the
routes that cost money.

**Login + subscription:** `/dashboard`, `/api/cleaning/send`,
`/api/cleaning/messages/send`, `/api/listing/optimise`, `/api/images/ai-enhance`,
`/api/images/advice`, `/api/walkthrough/generate`.

**Login only, no subscription check:**

| Route | Risk |
| --- | --- |
| `/api/guest-replies`, `/api/guest-replies/action` | **Medium**: a cancelled host can still read their inbox and send messages to guests through our co-host account. See Blockers. |
| `/api/images/enhance` | Low: local image processing (server CPU only, rate limited). |
| `/api/cleaning/ical` | Low: fetches Airbnb calendars only (host allowlist), rate limited. |
| `/api/cleaning/responses`, `/api/cleaning/messages/thread`, `/read`, `/unread` | Low: reads the host's own data. |
| `/api/walkthrough/[id]`, `/api/walkthrough/[id]/video` | Low: only jobs the host already created while subscribed (checks ownership). |
| `/api/billing/*`, `/api/account/terms`, `/subscribe`, `/subscribe/complete` | Intended: needed before subscribing. |
| `/admin/hospitable`, `/api/admin/hospitable` | Login plus `ADMIN_EMAILS` check (404 otherwise). |

**Public by design:**

| Route | Protected by |
| --- | --- |
| `/api/stripe/webhook` | Stripe signature |
| `/api/hospitable/webhook` | Secret in the URL (24+ characters) |
| `/cleaning/respond`, `/cleaning/chat`, `/api/cleaning/respond`, `/api/cleaning/chat/*` | Signed per-job tokens in cleaners' emails |
| `/auth/callback`, `/login`, `/signup`, `/forgot-password`, `/reset-password` | Supabase auth flow |
| `/api/contact` | **Nothing**: see Blockers |
| Marketing pages, `/help`, `/terms`, `/privacy`, `/refunds` | Public content |

---

## 8. Smaller things worth knowing

- iCal links are only accepted from `airbnb.com` and `airbnb.co.nz`
  (`lib/cleaning/icalUrl.ts`). Hosts who copy an `airbnb.com.au` (or other
  country) link get an error. Add more domains if you expect hosts outside NZ.
- Canonical URLs and the sitemap use `https://autobnbs.com`, but emails and
  `SITE_URL` default to `https://www.autobnbs.com`. Pick one and redirect the other.
- There are no scheduled jobs (no `vercel.json` crons). Calendars sync when a
  host opens the dashboard, and guest replies run off the Hospitable webhook.

---

## 9. Final smoke test on production

- [ ] Sign up with email, then with Google. Accept terms, subscribe, land on the dashboard.
- [ ] Add a property with a real iCal link on **Properties**. It appears in the Cleaning Scheduler. Adding past the plan limit shows "Upgrade plan".
- [ ] Send a cleaning job to your own email. Confirm from the link, then reply in chat.
- [ ] Run one listing optimisation, one AI enhance and one walkthrough video. Usage drops under Billing.
- [ ] Invite the co-host on one listing, link it in `/admin/hospitable`, send a guest message from another account and see the AI reply.
- [ ] Add a property in Billing, then cancel from the portal. The profile updates through the webhook.
- [ ] `/help` loads from the dashboard sidebar and the footer.
