# Host Tools launch checklist

Audit of the `host-tools` branch, 25 October 2026, updated 26 October 2026.
Work top to bottom. **Blockers** must be done before real hosts pay.

The canonical domain is **https://autobnbs.com** (no www; `lib/site.ts`). Every
URL below uses it. `www.autobnbs.com` redirects there (`next.config.mjs`).

---

## 1. Blockers

- [ ] **Switch Stripe to live mode** (section 4).
- [ ] **Set `HOSPITABLE_SEND_MESSAGES=true`** in Production. Otherwise every guest
      reply stays in test mode and never reaches the guest.
- [ ] **Set up Cloudflare Turnstile** and add `TURNSTILE_SITE_KEY` /
      `TURNSTILE_SECRET_KEY`. Without them in production, the contact form refuses
      every enquiry (it fails closed).
- [ ] **Set up custom SMTP for Supabase Auth** (Supabase > Authentication > Emails >
      SMTP, using Resend). Supabase's built-in sender only sends a few emails an hour,
      so confirmation and password-reset emails would fail at launch.
- [ ] **Run the updated `supabase/guest_replies.sql`.** It adds
      `hospitable_links.needs_unlink_at`. Without it, the cancellation flow can't
      mark properties. The AI still stops for cancelled hosts, but nobody gets emailed.
- [ ] **Point the domain at Vercel with `autobnbs.com` as primary.** Add
      `www.autobnbs.com` as well so the redirect works.

### Fixed on 26 October

- [x] AI Guest Replies stops for hosts who aren't subscribed. `syncReservation`
      (used by the webhook and the admin "Sync now") skips any property whose owner
      isn't active, trialing or past due, or that's marked for unlinking. It stores,
      drafts and sends nothing. `/api/guest-replies/action` (host replies, sending
      drafts) now requires a subscription.
- [x] When the Stripe webhook sees a subscription end (cancelled, unpaid or none),
      the host's linked properties get `needs_unlink_at`, and `ADMIN_EMAILS` get one
      email listing them. They show under **To unlink** on `/admin/hospitable`. After
      you remove us as co-host in Airbnb, click "Co-host removed, unlink". If the host
      resubscribes first, the marks clear and the AI resumes.
- [x] `/api/contact`: per-IP rate limit (5 an hour), hidden honeypot, Turnstile,
      field validation and length limits. Nothing is sent until all of them pass.
      The name is HTML-escaped in the confirmation email.
- [x] Google sign-in hidden: `GOOGLE_AUTH_ENABLED = false` in `lib/supabase/config.ts`.
- [x] iCal links accepted from Airbnb's country domains (`airbnb.com.au`, `.co.uk`,
      `.ca`, most of Europe, Asia and the Americas). The list is in
      `lib/cleaning/icalUrl.ts`.
- [x] Footer social links removed.
- [x] One canonical domain, `https://autobnbs.com`, in emails, `SITE_URL` fallbacks
      and logos, with `www` redirecting to it.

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
| `STRIPE_RETRY_WINDOW_DAYS` | Recommended | Days Stripe retries a failed renewal (Revenue recovery > Retries, "within N days/weeks"). The failed payment emails and dashboard banner say "update your card by" Stripe's last retry, worked out from this; Stripe doesn't expose it through the API. Default 14 (8 retries within 2 weeks). Change it if the retry setting changes. |
| `CRON_SECRET` | Yes | Long random string. Vercel sends it to the crons in `vercel.json` (the full list is in section 8): `/api/cron/payment-reminders` (daily: the final reminder 3 days before access ends) and `/api/cron/cleaning` (hourly via cron-job.org: syncs every host's Airbnb calendars, keeps cleans up to date, sends Automatic-mode jobs, reminds cleaners, alerts hosts). Without it the crons refuse to run, and walkthrough videos only move along while the host has the page open (the background worker that finishes them and emails the host uses it too). On Vercel Hobby, `vercel.json` crons run once a day only, so they are a daily backup; cron-job.org calls the jobs every hour with this secret (LAUNCH_TONIGHT.md, step 8). |
| `CLEANING_FAKE_ICAL_DIR` | No | Development only, never set in production (it's ignored there anyway). Points `https://www.airbnb.co.nz/calendar/ical/test-<name>.ics` links at `<dir>/<name>.ics` files, for testing the scheduler with made-up calendars. |
| `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` | No | Not used by the current Checkout redirect flow. |
| `RESEND_API_KEY` | Yes | Every email the site sends (all through `lib/email/send.ts`). |
| `RESEND_WEBHOOK_SECRET` | Yes | Signing secret of the Resend webhook (section 5). Without it, bounces and spam complaints aren't recorded: hosts aren't told when a cleaner's email bounces, and `/admin` can't list hosts whose own email bounces. |
| `NEWSLETTER_EMAILS_ENABLED` | No (leave unset) | Unset or `false`: the newsletter is website-only, with no emails at all. `true` turns on the "New issue" emails, the broadcast on publish, the hourly newsletter cron, the "Newsletter" switch in email settings and the sign-up API (needs the two rows below; redeploy after changing it). |
| `RESEND_BROADCAST_API_KEY` | Only if `NEWSLETTER_EMAILS_ENABLED=true` | A second Resend key with **Full access** (only Full access can manage contacts and broadcasts; it can't be limited to a domain). Used only for newsletter subscribers and the broadcast on publish. Keep `RESEND_API_KEY` as Sending access. |
| `RESEND_NEWSLETTER_SEGMENT_ID` | Only if `NEWSLETTER_EMAILS_ENABLED=true` | Resend > Audience > Segments > create **Newsletter** > its id. People who confirm their footer sign-up are added to it. Without it the sign-up says it isn't available. See "Newsletter" in section 8. |
| `CLEANING_LINK_SECRET` | Yes | Long random string. Signs cleaners' confirm/decline and chat links. Never change it after launch: that breaks links already sent. |
| `SITE_URL` | No | Leave unset in production: links in emails default to `https://autobnbs.com`. Only set it for a staging deployment. |
| `TURNSTILE_SITE_KEY` | Yes | Cloudflare > Turnstile > Add widget (domain `autobnbs.com`, mode Managed). Read when the contact page is built, so redeploy after setting it. |
| `TURNSTILE_SECRET_KEY` | Yes | Same widget. Server-only. |
| `AI_GATEWAY_API_KEY` | Yes* | Listing Optimiser, photo advice, walkthrough photo checks. *On Vercel, `VERCEL_OIDC_TOKEN` is used if this is missing, but setting the key avoids surprises. |
| `BYTEPLUS_API_KEY` | Yes | Walkthrough videos (Seedance) and AI photo enhance (Seedream). Activate the models in `lib/ai/models.ts` on the BytePlus account. |
| `HOSPITABLE_API_TOKEN` | Yes | Needs property:read, reservation:read, message:read **and message:write**. |
| `HOSPITABLE_WEBHOOK_SECRET` | Yes | 24+ characters. Shorter values make the webhook reject everything. |
| `HOSPITABLE_SEND_MESSAGES` | Yes | `true` for launch (see Blockers). |
| `ADMIN_EMAILS` | Yes | Comma-separated. Who can open `/admin` (subscribers, MRR, every customer's plan) and `/admin/hospitable`, and who gets the "remove co-host" emails. |
| `NEXT_PUBLIC_GUEST_REPLIES_DEMO` | No | Leave unset or `false`. `true` shows made-up guests. Build-time. |

---

## 3. Supabase

### SQL files, in this order (SQL Editor; each one is safe to run again)

1. [ ] `supabase/cleaning_responses.sql`
2. [ ] `supabase/cleaning_messages.sql`
3. [ ] `supabase/accounts.sql`: profiles, properties, cleaners, bookings, jobs, house info, AI settings, listing drafts, walkthrough jobs, and host access to the two cleaning tables above
4. [ ] `supabase/billing.sql`: Stripe columns and the database-enforced property limit
5. [ ] `supabase/usage.sql`: monthly usage counters
6. [ ] `supabase/guest_replies.sql`: Hospitable links (now with `needs_unlink_at`) and guest conversations. **Re-run it if you ran it before 26 October.**
7. [ ] `supabase/property_profiles.sql`: the property switcher, per-property listing history, photos and videos (private `property-media` bucket)
8. [ ] `supabase/payment_reminders.sql`: the billing emails record (`billing_emails`: failed payments, cancelling, resuming, access ended) and the "update your card by" date on profiles. **Re-run it if you ran it before the cancellation emails were added.**
9. [ ] `supabase/cleaning_reliability.sql`: cleaning settings per property, every clean stored server-side (`cleaning_jobs`, copying in existing bookings' cleans and manual cleans), and the cleaning emails/notices record (`cleaning_notices`). Run after `payment_reminders.sql`. **Re-run it after `accounts.sql` whenever you re-run that** (it replaces `owns_job()`).
10. [ ] `supabase/image_refinery.sql`: the Image Refinery photo accuracy acknowledgement (`profiles.photo_accuracy_accepted_at`, ticked once and timestamped) and originals that can never be overwritten (only the `auto` and `ai` versions can be replaced). Run after `property_profiles.sql`. **Re-run it whenever you re-run `property_profiles.sql`** (it replaces the "Hosts replace their own photos" storage policy).
11. [ ] `supabase/walkthrough_clips.sql`: the Walkthrough Builder's one-clip-per-photo videos (`walkthrough_jobs.clips`, `lease_until`, `notified_at`, `error`). Run after `usage.sql` and `property_profiles.sql`. Already run on production (10 November 2026).
12. [ ] `supabase/emails.sql`: customer emails (`email_log`: the send-once record and bounces; `profiles.email_settings`; `email_changes` and the updated email-change trigger, for "Your email was changed"; the AI Guest Replies `safety` and `lockout` flag reasons). Run after `accounts.sql` and `guest_replies.sql`. Already run on production (16 November 2026).
13. [ ] `supabase/activity.sql`: the dashboard activity feed (the bell, the Activity page and Recent activity on the Overview): the `activity` table (hosts read their own rows and can only mark them read) and the trigger that records properties added and removed. Run after `accounts.sql`. Already run on production (16 November 2026).
14. [ ] `supabase/sync_health.sql`: integrations and data. Adds `properties.time_zone` (default Pacific/Auckland), the calendar sync health columns (`sync_fail_count`, `sync_alerted_at`), the 30-day `calendar_syncs` log (hosts read their own rows) and `hospitable_links.needs_unlink_reason` (a host's own Disconnect isn't undone by a subscription change). Run after `cleaning_reliability.sql` and `guest_replies.sql`. Already run on production (17 November 2026).

15. [ ] `supabase/security.sql`: `profiles.access_ended_at` (an account is deleted 30 days after its access ends; see `lib/retention.ts`) and a rule on every table and on stored files that a host with two-step verification on must have entered their code. Run last; run again after adding any table. Already run on production (18 November 2026).

16. [ ] `supabase/reports.sql`: the Reports page. Adds the optional `properties.average_nightly_rate` (for estimated income), `report_events` (photos enhanced per property) and `monthly_reports` (one frozen report per host and month, saved by the hourly `/api/cron/reports` on the first days of each NZ month). Server-only tables with no host access, so `security.sql` needn't be re-run for them. Run after `sync_health.sql`. Until it's run, Reports shows this month only, nightly rates can't be set, and photo enhancements aren't counted. Already run on production (24 November 2026).

17. [ ] `supabase/booking_history.sql`: `booking_history`, every booking the calendar sync has seen (dates and iCal UID, listed / cancelled / completed), so Reports still counts stays after Airbnb drops them from the feed. Hosts can read their own rows; only the server writes them, inside `replace_bookings_for` (which this file redefines, so run it after `cleaning_reliability.sql` and again whenever that file is re-run). Includes the two-step-verification rule from `security.sql`. Until it's run, Reports counts nights from the live calendar. Already run on production (24 November 2026).

18. [ ] `supabase/newsletter.sql`: `newsletter_issues` (issues written at `/admin/newsletter`; server-only, no host access), `profiles.newsletter_read_at` (the dashboard Newsletter red dot) and the public `newsletter-images` storage bucket for pictures in issues (5 MB, JPEG/PNG/WebP/GIF; only the server uploads). Until it's run, /newsletter and the dashboard show no issues and the admin page says to run it.

### Security settings in Supabase (Authentication)

- [ ] **Sign In / Providers > Email > Minimum password length: 10** (it's 6). The
      app asks for 10, but sign up and reset go straight to Supabase.
- [ ] **Attack Protection > Enable CAPTCHA protection**: Turnstile, with the same
      `TURNSTILE_SECRET_KEY`. Only **after** the Turnstile code is deployed (log in,
      sign up and forgot password send the token), or everyone's login fails. Add
      `localhost` and `127.0.0.1` to the Turnstile widget's hostnames in Cloudflare
      first if you use the dev server against production.
- [ ] Attack Protection > Prevent use of leaked passwords (needs Pro).
- [x] Multi-Factor > TOTP enabled, AAL1 sessions limited to 15 minutes (already on).
- Current auth rate limits (17 November 2026): emails 30/hour; sign-ups and
  sign-ins 30 per 5 minutes per IP; token refreshes 150 per 5 minutes per IP;
  OTP/magic link verifications 30 per 5 minutes per IP.

### Backups

- [ ] The project is on the **Free plan, which has no backups** (Database > Backups:
      "Free Plan does not include project backups"). Upgrade to Pro on launch day
      for daily backups kept 7 days; add Point in Time Recovery if you want restores
      to any moment.

If you ever re-run `cleaning_responses.sql` or `cleaning_messages.sql`, run
`accounts.sql` again afterwards. Otherwise hosts lose access to their cleaners'
replies.

### Auth settings

- [ ] Authentication > URL Configuration: **Site URL** = `https://autobnbs.com`.
      **Redirect URLs** include `https://autobnbs.com/auth/callback`.
- [ ] Custom SMTP (see Blockers). Brand the email templates (confirm sign-up,
      reset password).
- [ ] Decide whether email confirmation is on. The sign-up flow handles both.
- [ ] Google sign-in is off (`GOOGLE_AUTH_ENABLED = false`). To turn it on later:
      enable the Google provider in Supabase, add Supabase's callback URL to the
      Google client's authorised redirect URIs, **publish** the OAuth consent screen
      (in "Testing" only listed users can sign in), then set the flag to `true`.

---

## 4. Stripe (live mode)

- [ ] Put the live key in `.env.local` and run `npm run stripe:setup -- --live`.
      It creates the Host Tools price, GST tax rate, `FOUNDING30` coupon and
      Customer Portal configuration, and prints the IDs for section 2.
- [ ] Business details, bank account and statement descriptor are complete, and
      the account is activated for live payments.
- [ ] Customer Portal: check that cancellation is "at end of billing period"
      (the Refunds page promises this). The portal's return URL uses the
      request's site, so open it from `https://autobnbs.com`.
- [ ] Founding offer: `FOUNDING_OFFER_ENDS_AT` in `lib/billing/plans.ts` is `null`,
      so the offer is **off**. Set the end date (NZ offset) if it should run at launch.
- [ ] Do one real purchase on a live card, check the invoice shows GST and the GST
      number, then refund it.

---

## 5. Webhooks

| Service | URL | Setup |
| --- | --- | --- |
| Stripe (live) | `https://autobnbs.com/api/stripe/webhook` | Developers > Webhooks. Events: `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted`, `customer.subscription.paused`, `customer.subscription.resumed`, `invoice.paid`, `invoice.payment_failed`. Copy the signing secret to `STRIPE_WEBHOOK_SECRET`. `customer.subscription.deleted` is what triggers the "remove co-host" email. |
| Hospitable | `https://autobnbs.com/api/hospitable/webhook?secret=<HOSPITABLE_WEBHOOK_SECRET>` | Hospitable > Apps > Webhooks. Events: `message.created`, `reservation.created`, `reservation.changed`. |
| Resend | `https://autobnbs.com/api/resend/webhook` | Resend > Webhooks > Add endpoint. Events: `email.bounced`, `email.complained`, `email.suppressed`. Copy the signing secret (`whsec_…`) to `RESEND_WEBHOOK_SECRET`. |

Use the apex domain exactly. `www` answers with a redirect, and Stripe treats a
redirect as a failed delivery.

Other external setup:

- [ ] **Resend**: verify the `autobnbs.com` domain (SPF/DKIM). Every email is sent from `contact@autobnbs.com`.
- [ ] **Airbnb co-host account** `autobnbshosttools@gmail.com` is connected to Hospitable, and someone checks it daily for invites and the "To unlink" list.
- [ ] **Cloudflare Turnstile** widget for `autobnbs.com` (and `localhost` if you want to test it locally).
- [ ] **Contact form enquiries** go to contact@autobnbs.com through Resend (Reply-To the enquirer): make sure someone reads that inbox.

---

## 6. Dummy, test and placeholder data still in the code

| What | Where | Status |
| --- | --- | --- |
| Sample properties on the dashboard Properties tab | `components/dashboard/Dashboard.tsx` | **Fixed**: real Supabase properties. |
| Sample events | was `lib/events/dummy.ts` | **Fixed**: the Event Finder reads real events from Eventfinda (`lib/events/eventfinda`, via `/api/events/search`) and is live (`EVENTS_LIVE = true`). Set `EVENTFINDA_USERNAME` and `EVENTFINDA_PASSWORD` in Vercel. Addresses are geocoded with OpenStreetMap's free Nominatim (about one lookup a second, cached a week); move to a paid geocoder if usage grows. |
| Made-up guest conversations | `lib/guest-replies/dummy.ts` | Off unless `NEXT_PUBLIC_GUEST_REPLIES_DEMO=true`. |
| Guest replies test mode | `HOSPITABLE_SEND_MESSAGES` | Must be `true` in production. |
| Stripe test keys/IDs | env | Swap for live (section 4). |
| Footer social links | `components/layout/Footer.tsx` | **Removed.** Add them back with real URLs when the accounts exist. |
| Homepage testimonials | `components/home/Testimonials.tsx` | They're for the management service. Make sure they're from real clients (NZ Fair Trading Act). |
| Terms list Event Finder as a feature | `app/terms/page.tsx` §1 | Fine now that it's live. |

---

## 7. Route protection

The middleware (`middleware.ts`) requires a **login** for `/dashboard`, `/subscribe`,
`/admin` and the API prefixes listed in it. The **subscription** check happens in
`/dashboard` (it redirects to `/subscribe`) and in `requireSubscriber()`.

**Login + subscription:** `/dashboard`, `/api/cleaning/send`,
`/api/cleaning/messages/send`, `/api/listing/optimise`, `/api/images/ai-enhance`,
`/api/images/advice`, `/api/walkthrough/generate`, `/api/guest-replies/action`.

**Login only, no subscription check:**

| Route | Risk |
| --- | --- |
| `/api/guest-replies` | Low: reads the host's own inbox. Nothing new syncs once they've stopped paying. |
| `/api/images/enhance` | Low: local image processing (server CPU only, rate limited). |
| `/api/cleaning/ical` | Low: fetches Airbnb calendars only (domain allowlist, redirects re-checked), rate limited. |
| `/api/cleaning/responses`, `/api/cleaning/messages/thread`, `/read`, `/unread` | Low: reads the host's own data. |
| `/api/walkthrough/[id]`, `/api/walkthrough/[id]/video` | Low: only jobs the host already created while subscribed (checks ownership). |
| `/api/walkthrough/drive` | None for visitors: left out of the login check in `middleware.ts` because the server calls it (the background worker that finishes walkthrough videos), and it refuses anything without `CRON_SECRET`. |
| `/api/resend/webhook` | None for visitors: public (Resend calls it), and it refuses anything without a valid `RESEND_WEBHOOK_SECRET` signature. |
| `/api/account/email-settings`, `/api/account/password-changed` | Low: the host's own email settings; "Your password was changed" only when the account was updated in the last 10 minutes, rate limited. |
| `/api/billing/*`, `/api/account/terms`, `/subscribe`, `/subscribe/complete` | Intended: needed before subscribing. |
| `/admin`, `/admin/hospitable`, `/api/admin/hospitable` | Login plus `ADMIN_EMAILS` check. The pages answer 404 to everyone else, logged in or not (log in at `/login?next=/admin`). |

**Public by design:**

| Route | Protected by |
| --- | --- |
| `/api/stripe/webhook` | Stripe signature |
| `/api/hospitable/webhook` | Secret in the URL (24+ characters), plus the owner's subscription check |
| `/cleaning/respond`, `/cleaning/chat`, `/api/cleaning/respond`, `/api/cleaning/chat/*` | Signed per-job tokens in cleaners' emails |
| `/auth/callback`, `/login`, `/signup`, `/forgot-password`, `/reset-password` | Supabase auth flow |
| `/api/contact` | Rate limit, honeypot, Turnstile |
| Marketing pages, `/help`, `/terms`, `/privacy`, `/refunds` | Public content |

---

## 8. Smaller things worth knowing

- The contact form's rate limit lives in each server instance's memory
  (`lib/walkthrough/rateLimit.ts`), so it's a coarse guard. Turnstile is the real
  protection, which is why the form fails closed without its keys.
- If the admin email fails (Resend down, `ADMIN_EMAILS` empty), the properties still
  show under **To unlink**. That list includes every linked property whose owner
  isn't subscribed, marked or not. Check it regularly rather than relying only on
  the email.
- An Airbnb iCal link on a country domain that isn't in the list gets a clear
  error. Add the domain to `AIRBNB_TLDS` in `lib/cleaning/icalUrl.ts`.
- **Newsletter**: website-only for now. Write issues at `/admin/newsletter` (stored in
  `newsletter_issues`); publishing shows one on `/newsletter` and dashboard >
  Newsletter (red dot until the newest is opened). No emails: the footer just links
  to `/newsletter`. The email code is kept behind `NEWSLETTER_EMAILS_ENABLED=true`
  (lib/newsletter/flags.ts): then the first publish emails every current customer
  "New issue: …" (optional "Newsletter" email, one-click unsubscribe) and sends one
  Resend broadcast to the **Newsletter** segment, and the sign-up API works (the
  footer box, components/layout/NewsletterSignup.tsx, would need putting back).
  Issues published while it's off never email anyone later. Before switching it on,
  update the privacy policy (newsletter emails and sign-ups).
- The help chat ("Ask a question" bubble) answers only from a text snapshot of the
  public pages in `lib/help/knowledge.generated.ts`. After changing Help, FAQ, Pricing,
  Host Tools, How it works, Services, About, Refunds or Contact, run
  `npm run help:knowledge` (with `npm run dev` running) and commit the result. It
  needs Turnstile and `CLEANING_LINK_SECRET` in production (it fails closed without
  them), uses `openai/gpt-4.1` then `google/gemini-2.5-flash` so visitors can't use up
  the paid tools' AI limits, and saves nothing.
- Scheduled jobs (`vercel.json` crons, all needing `CRON_SECRET`): `/api/cron/cleaning`
  hourly (syncs every Airbnb calendar, updates cleans, sends Automatic-mode jobs,
  reminds cleaners, alerts hosts), `/api/cron/reports` hourly (saves last month's
  reports on NZ days 1–7), `/api/cron/newsletter` hourly (finishes "New issue" emails
  to customers; does nothing while newsletter emails are off), `/api/cron/payment-reminders` daily and `/api/cron/cleanup` daily
  (retention). Calendars also sync when a host opens the dashboard, and guest replies
  run off the Hospitable webhook. On Vercel Hobby the `vercel.json` crons are daily backups; cron-job.org runs them hourly (LAUNCH_TONIGHT.md, step 8).

---

## 9. Final smoke test on production

- [ ] Sign up with email (no Google button showing). Accept terms, subscribe, land on the dashboard.
- [ ] Add a property with a real iCal link on **Properties**. It appears in the Cleaning Scheduler. Adding past the plan limit shows "Upgrade plan".
- [ ] Send a cleaning job to your own email. Confirm from the link, then reply in chat. Links in the emails point to `https://autobnbs.com`.
- [ ] Run one listing optimisation, one AI enhance and one walkthrough video. Usage drops under Billing.
- [ ] Invite the co-host on one listing, link it in `/admin/hospitable`, send a guest message from another account and see the AI reply.
- [ ] Cancel a test subscription immediately in the Stripe dashboard. You get the "remove co-host" email, the property shows under **To unlink**, and a new guest message gets no AI reply.
- [ ] Submit the contact form. The Turnstile widget shows, and the confirmation email arrives.
- [ ] `https://www.autobnbs.com/help` redirects to `https://autobnbs.com/help`.
