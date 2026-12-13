# Launch tonight

## Status: launched 12 December 2026 (NZ)

Live at https://www.autobnbs.com (autobnbs.com redirects to www; every
webhook, Supabase URL and cron-job.org URL uses www).

| Step | Status |
| --- | --- |
| 1, 3. Vercel environment variables | Done (Production + Preview). `RESEND_WEBHOOK_SECRET` not set (Resend webhook skipped) |
| 2. Rotate keys | Done for AI Gateway, Supabase secret, Turnstile. Resend and BytePlus kept on their current keys. **Old AI Gateway and Supabase secret keys still to delete** |
| 4. Stripe live setup | Done: product, price, 15% GST rate, FOUNDING30, Customer Portal |
| 5a. Stripe webhook | Done: `https://www.autobnbs.com/api/stripe/webhook`, 9 events |
| 5b. Hospitable webhook | Not done: Hospitable API subscription not active (`HOSPITABLE_ENABLED=false`) |
| 5c. Resend webhook | Not done (skipped) |
| 6. Supabase URLs | Done: site URL www, redirect URLs, minimum password 10. All `supabase/*.sql` files checked as run |
| 7. Founding offer | Done: ends 31 December 2026, 11:59pm NZ time |
| 8. cron-job.org | Done: cleaning and reports hourly. Newsletter skipped (emails off) |
| 9. Preview test | Done (CLI preview deploy) |
| 10. Merge to main | Done. Fixed a www/apex redirect loop on the way (www is now canonical) |
| 11. Supabase CAPTCHA | Done: Cloudflare Turnstile |
| 12. Live test | Done on a phone: signup, $0 live subscription (one-use 100% coupon, since deleted), Billing, cancel. Test subscription cancelled |
| Backup | First one taken 12 December 2026 |

Google sign-in is hidden (`GOOGLE_AUTH_ENABLED = false`) until a Google
OAuth client is set up in Supabase.

The short version of LAUNCH_CHECKLIST.md, for launching on **Vercel Hobby**
and **Supabase Free**. Do the steps in order. Never paste a key into chat,
email or a file in git.

---

## 1. Environment variables Vercel needs (names only)

Vercel > your project > **Settings > Environment Variables**. Add each one
for **Production** (and **Preview** too, so step 9 works).

**Rotate first** means: make a new key before you add it, and turn off the
old one (step 2). Those keys have been seen outside a password manager.

| Name | Notes |
| --- | --- |
| `SUPABASE_SECRET_KEY` | **Rotate first** |
| `RESEND_API_KEY` | **Rotate first**. Sending access only |
| `AI_GATEWAY_API_KEY` | **Rotate first** |
| `BYTEPLUS_API_KEY` | **Rotate first** |
| `TURNSTILE_SECRET_KEY` | **Rotate first** |
| `TURNSTILE_SITE_KEY` | Public; from the same Turnstile widget |
| `NEXT_PUBLIC_SUPABASE_URL` | |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | |
| `SITE_URL` | `https://autobnbs.com` |
| `CLEANING_LINK_SECRET` | Long random string. Make a new one for production |
| `CRON_SECRET` | Long random string. Make a new one; cron-job.org uses it too (step 8) |
| `ADMIN_EMAILS` | Your admin login email |
| `RESEND_WEBHOOK_SECRET` | From step 5c |
| `STRIPE_SECRET_KEY` | Live key (`sk_live_…`), step 4 |
| `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` | Live (`pk_live_…`) |
| `STRIPE_WEBHOOK_SECRET` | From step 5a |
| `STRIPE_HOST_TOOLS_PRICE_ID` | Printed by step 4 |
| `STRIPE_GST_TAX_RATE_ID` | Printed by step 4 |
| `STRIPE_PORTAL_CONFIGURATION_ID` | Printed by step 4 |
| `GST_NUMBER` | Your GST number. Billing stays off without it |
| `STRIPE_RETRY_WINDOW_DAYS` | Optional; leave unset for the default |
| `HOSPITABLE_API_TOKEN` | |
| `HOSPITABLE_WEBHOOK_SECRET` | 24+ characters |
| `HOSPITABLE_SEND_MESSAGES` | `false` for now (AI drafts only) |
| `HOSPITABLE_ENABLED` | `false` until your Hospitable API subscription is active (shows AI Guest Replies as Coming soon). Remove it, or set `true`, once it works |
| `EVENTFINDA_USERNAME` | |
| `EVENTFINDA_PASSWORD` | |
| `NEWSLETTER_EMAILS_ENABLED` | `false` (website-only newsletter) |

Leave these **unset** in production: `NEXT_PUBLIC_GUEST_REPLIES_DEMO`,
`CLEANING_FAKE_ICAL_DIR`, `ENABLE_DEMO_DASHBOARD`, `DEMO_BASE_URL`,
`RESEND_BROADCAST_API_KEY`, `RESEND_NEWSLETTER_SEGMENT_ID`,
`SUPABASE_DB_URL` (that one is only for your own backups).

---

## 2. Rotate the exposed keys

Do each one, then put the new value in Vercel (step 3) and in your own
`.env.local`.

- **Supabase secret key**: Supabase > Project Settings > **API Keys** >
  Secret keys > **Create new secret key**. Put it in Vercel, deploy, check
  the site works, then come back and **delete** the old secret key.
- **Resend**: Resend > **API Keys** > **Create API Key** > Permission
  **Sending access**, Domain **autobnbs.com** > Create. Then on the old key:
  **⋯ > Delete**.
- **AI Gateway**: Vercel > your team > **AI Gateway** > **API Keys** >
  **Create key**. Delete the old key on the same page.
- **BytePlus**: BytePlus console > **API Keys** (ModelArk) > **Create API
  Key**. Delete the old one.
- **Turnstile**: Cloudflare > **Turnstile** > your widget > **Settings** >
  **Rotate secret key**. Copy the new secret. The site key stays the same.

## 3. Add the Vercel environment variables

Vercel > project > **Settings > Environment Variables** > **Add New**. Paste
the name, paste the value, tick **Production** and **Preview**, **Save**.
Repeat for every row in section 1.

## 4. Stripe live setup

1. Stripe dashboard: switch off **Test mode** (top right). **Developers >
   API keys** > reveal the **Secret key**.
2. Put it in your `.env.local` as `STRIPE_SECRET_KEY` (temporarily; put the
   test key back afterwards).
3. In a terminal in the project folder run:
   `npm run stripe:setup -- --live`
4. It prints `STRIPE_HOST_TOOLS_PRICE_ID`, `STRIPE_GST_TAX_RATE_ID` and
   `STRIPE_PORTAL_CONFIGURATION_ID`. Add them to Vercel (step 3), with the
   live secret and publishable keys.
5. Put your **test** key back in `.env.local`.

## 5. Webhooks

**a. Stripe** (live mode): **Developers > Webhooks > Add endpoint**.
- URL: `https://autobnbs.com/api/stripe/webhook`
- Events: `checkout.session.completed`,
  `checkout.session.async_payment_succeeded`, `customer.subscription.created`,
  `customer.subscription.updated`, `customer.subscription.deleted`,
  `customer.subscription.paused`, `customer.subscription.resumed`,
  `invoice.paid`, `invoice.payment_failed`
- **Add endpoint**, then **Signing secret > Reveal**. Copy it to Vercel as
  `STRIPE_WEBHOOK_SECRET`.

**b. Hospitable**: Hospitable > **Apps > Webhooks > Add webhook**.
- URL: `https://autobnbs.com/api/hospitable/webhook?secret=` followed by
  your `HOSPITABLE_WEBHOOK_SECRET`
- Events: `message.created`, `reservation.created`, `reservation.changed`

**c. Resend**: Resend > **Webhooks > Add Webhook**.
- URL: `https://autobnbs.com/api/resend/webhook`
- Events: `email.bounced`, `email.complained`, `email.suppressed`
- Open it, copy the **Signing secret** (`whsec_…`) to Vercel as
  `RESEND_WEBHOOK_SECRET`.

## 6. Supabase site URL

Supabase > **Authentication > URL Configuration**.
- **Site URL**: `https://autobnbs.com`
- **Redirect URLs**: add `https://autobnbs.com/**` (keep
  `http://127.0.0.1:3000/**` if you still test locally).
- **Save**.

## 7. Founding offer end date

In `lib/billing/plans.ts`, set `FOUNDING_OFFER_ENDS_AT`, e.g.
`"2027-01-31T23:59:59+13:00"` (NZ summer time is +13:00). `null` means no
offer. Commit it on host-tools before step 9.

## 8. cron-job.org (the hourly jobs)

Vercel Hobby only runs crons once a day, so `vercel.json` keeps a daily run
of each job as a backup and cron-job.org calls them every hour.

1. Sign up at **cron-job.org** (free) and log in.
2. **Cronjobs > Create cronjob**. Make one for each row:

   | Title | URL | Schedule |
   | --- | --- | --- |
   | AutoBNBs cleaning | `https://autobnbs.com/api/cron/cleaning` | Every hour, minute 0 |
   | AutoBNBs reports | `https://autobnbs.com/api/cron/reports` | Every hour, minute 20 |
   | AutoBNBs newsletter | `https://autobnbs.com/api/cron/newsletter` | Every hour, minute 40 (does nothing while newsletter emails are off; optional) |

   The daily ones (`payment-reminders`, `cleanup`) are fine on Vercel
   Hobby as they are; you don't need cron-job.org for them.
3. For each job: **Common** tab: Title and URL as above. **Execution
   schedule**: **Every hour**, at the minute shown.
4. **Advanced** tab:
   - **Request method**: `GET`
   - **Headers > Add header**: key `Authorization`, value `Bearer ` then
     your `CRON_SECRET` (one space after Bearer).
   - **Timeout**: the largest it allows (30 seconds on the free plan).
     If a run is slower, cron-job.org shows a timeout. The job should keep
     running on Vercel anyway; check Vercel > **Logs** the first time.
   - **Treat redirects with HTTP 3xx as success**: off.
5. **Notifications**: tick **notify me when the cronjob fails**.
6. **Create**. Then open the job and click **Test run**. You want
   **200 OK**. A **401** means the header is wrong.

## 9. Preview deploy test

1. Push `host-tools` to GitHub. Vercel builds a **Preview** for it.
2. Vercel > **Deployments** > the newest host-tools one > **Visit**.
3. Check: home page, /pricing, sign up page loads, log in, the dashboard
   opens, /newsletter, /help. Vercel > the deployment > **Logs**: no red
   errors.

## 10. Merge to main

GitHub > **Pull requests > New** > base `main`, compare `host-tools` >
**Create** > **Merge**. Vercel deploys production from `main`. Wait for
**Ready**, then open https://autobnbs.com.

## 11. Turn on Supabase CAPTCHA

Only after production is live with the Turnstile keys (the login form must
already send the token).
Supabase > **Authentication > Attack Protection** > **Enable CAPTCHA
protection** > provider **Cloudflare Turnstile** > paste the **new**
Turnstile secret > **Save**. Then log out and log in again on
autobnbs.com to check it still works.

## 12. Real test signup and refund

1. In a private window, sign up on https://autobnbs.com with a real email
   of yours, and subscribe with your own card.
2. Check: the welcome email arrives, the dashboard opens, Billing shows the
   plan, Stripe (live) shows the payment.
3. Stripe > **Payments** > that payment > **Refund** > full amount >
   **Refund**.
4. Cancel the subscription: dashboard > **Billing > Cancel**, or Stripe >
   **Customers** > the customer > subscription > **Cancel**.
5. Delete the test account if you don't want it: dashboard > Account >
   **Delete account**.

---

## Weekly backup (Supabase Free has none you can download)

Once a week, in the project folder:

```
node --env-file=.env.local scripts/backup-db.mjs
```

It saves every table to `backups/<date>/` (git-ignored; never commit it,
it holds customers' personal details). Move old copies somewhere private
or delete them. For a full restorable dump, also set `SUPABASE_DB_URL`
in `.env.local` (Supabase > **Connect** > **Session pooler** string, with
your database password) and install PostgreSQL's `pg_dump`.
