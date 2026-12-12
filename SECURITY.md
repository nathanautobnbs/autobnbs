# Security runbook (internal)

Not public-facing. How AutoBNBs Host Tools is secured, who can reach what,
how to restore data, and what to do if something goes wrong. Keep it up to
date when a service, person or key changes.

Privacy Officer: Nathan Sparrow (contact@autobnbs.com).

---

## 1. Who has access to what

Only Nathan, for now. Every login below must have **two-step verification
(2FA) turned on**, ideally with an authenticator app or a security key, not
SMS. Recovery codes go in the password manager, never in this repo.

| Service | What it holds / does | Who | 2FA |
|---|---|---|---|
| Supabase (project `mpixscvboiivvpmydcxz`, Sydney) | Database, file storage (photos, videos), logins | Nathan | [ ] on |
| Vercel | Hosting, environment variables (all secrets), cron jobs, AI Gateway | Nathan | [ ] on |
| Stripe | Payments, subscriptions, invoices (billing records kept 7 years) | Nathan | [ ] on |
| Resend | Sending email; the webhook for bounces | Nathan | [ ] on |
| BytePlus (ModelArk) | AI photo enhancement, walkthrough videos | Nathan | [ ] on |
| Hospitable | Airbnb messaging for AI Guest Replies | Nathan | [ ] on |
| Cloudflare | Turnstile (bot checks) | Nathan | [ ] on |
| Eventfinda | Event search API key | Nathan | [ ] on (if offered) |
| GitHub (`nathanautobnbs/autobnbs`, **public repo**) | Source code | Nathan | [ ] on |
| Domain registrar / DNS for autobnbs.com | The domain and email records | Nathan | [ ] on |
| Google account `autobnbshosttools@gmail.com` | The Airbnb co-host account | Nathan | [ ] on |
| Host Tools `/admin` | Customer list, failing calendars, to-unlink list | `ADMIN_EMAILS` | Enforced by the app |

Rules:

- Secrets only live in Vercel's environment variables and your local
  `.env.local`. Never commit them: every `.env*` file except `.env.example` is
  in `.gitignore`, and the repo is public. A full-history scan on 18 November
  2026 found none.
- Use the narrowest key that works (Stripe restricted keys where possible).
- When someone joins, give them their own login on each service with 2FA,
  never a shared one. When they leave, remove them the same day and rotate any
  secret they could see.

## 2. Restoring from a Supabase backup

The project is on the **Free plan, which has no backups** (checked 17 November
2026). Upgrade to **Pro on launch day**: daily backups kept 7 days. Add **Point
in Time Recovery** for restores to any second.

### Daily backup (Pro)

1. Supabase > project > **Database > Backups > Scheduled backups**.
2. Pick the backup from before the problem and choose **Restore**.
3. The project is unavailable while it restores (minutes, longer for big
   databases). Everything after that backup is lost, so note what changed
   since (new sign-ups, Stripe events) to redo.
4. Storage files (photos, videos) are **not** in database backups. Deleted
   files can't be restored this way.

### Point in Time Recovery (add-on)

**Database > Backups > Point in time**, choose the moment just before the
problem, and restore. Same caveats.

### Restore to a new project (safer for checking first)

**Database > Backups > Restore to new project** restores a copy alongside the
live one. Check it, then copy across only what's needed.

### After any restore

1. Re-sync billing: Stripe is the source of truth for subscriptions. Run each
   affected customer through the sync (or wait for the next webhook), so
   `profiles.subscription_status` matches Stripe.
2. Check the hourly cron (`/api/cron/cleaning`) runs and calendars sync.
3. Check the `/admin` page for failing syncs and email problems.

### Until backups exist (Free plan)

Take a manual dump before risky changes:
`supabase db dump --db-url "<connection string>" -f backup-YYYY-MM-DD.sql`
(the connection string is under **Connect** in Supabase). Keep the file
somewhere private and encrypted, never in this repo.

## 3. If there's a breach

A privacy breach is unauthorised access to, disclosure, alteration, loss or
destruction of personal information. Examples: a leaked key, someone else
logging into an account, a bug showing one host another's data, a lost
laptop with `.env.local` on it.

### 1. Contain (straight away)

- Stop the leak: revoke the exposed key, take the affected feature offline
  (Vercel: roll back the deployment), lock the account, remove the public
  file.
- If a host account is compromised: reset its password in Supabase (Auth >
  Users), sign it out everywhere, and remove its 2FA factors if they were
  changed.

### 2. Rotate keys

Rotate every secret that could have been exposed, then redeploy on Vercel:

| Secret | Where to rotate |
|---|---|
| `SUPABASE_SECRET_KEY`, publishable key, JWT signing keys | Supabase > Settings > API Keys / JWT Keys |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` | Stripe > Developers > API keys / Webhooks |
| `RESEND_API_KEY`, `RESEND_WEBHOOK_SECRET` | Resend > API Keys / Webhooks |
| `BYTEPLUS_API_KEY` | BytePlus console > API keys |
| `AI_GATEWAY_API_KEY` | Vercel > AI Gateway > API keys |
| `HOSPITABLE_API_TOKEN`, `HOSPITABLE_WEBHOOK_SECRET` | Hospitable > Apps / webhook settings (update the webhook URL) |
| `TURNSTILE_SECRET_KEY` | Cloudflare > Turnstile > widget |
| `EVENTFINDA_*` | Eventfinda developer account |
| `CRON_SECRET`, `CLEANING_LINK_SECRET` (signs cleaner links) | Vercel env vars (rotating the link secret makes old cleaner links stop working) |

### 3. Assess the harm

Work out, and write down: what information, whose (hosts, cleaners, guests),
how many people, how it happened, whether it's still happening, and whether
it's likely to cause **serious harm** (Privacy Act 2020 s 113). Consider how
sensitive it is (passwords, door codes, payment details are high), who has it
now, and what they could do with it.

### 4. Notify

If serious harm is likely:

- **Tell the Privacy Commissioner as soon as practicable**, using the online
  NotifyUs form at privacy.org.nz. Don't wait to have every detail.
- **Tell the affected people** as soon as practicable (or publicly if you
  can't reach them individually): what happened, what information, what
  we've done, what they should do (change password, watch for phishing), and
  how to contact us.
- If cleaners' or guests' information is involved, tell the hosts too.

If unsure whether it's serious, notify. Not notifying when we should is an
offence.

### 5. Record it

Keep a record of every breach, even small ones that weren't notifiable:
date found, what happened, who and what was affected, the harm assessment,
who was notified and when, and what changed so it doesn't happen again.
Store it privately (not in this repo).

## 4. What the app does (for reference)

- Logins: passwords at least 10 characters; Cloudflare Turnstile on log in,
  sign up, forgot password, password change, contact and support forms;
  optional TOTP two-step verification for hosts, required for `/admin`; the
  database refuses a password-only session for anyone with 2FA on
  (`supabase/security.sql`).
- Lost 2FA device: the host contacts support from their account's email. We
  check it's them (reply from that address, plus account details), then
  delete their factor in Supabase > Authentication > Users > the user > MFA.
- Every API route checks the signed-in user, a signed cleaner token, a
  webhook signature/secret or the cron secret. Expensive and public routes are
  rate limited (per server instance; add Vercel Firewall rules for stronger
  limits).
- Security headers and a Content Security Policy on every page
  (`next.config.mjs`).
- Row level security on every table: each host can only reach their own rows.
- Retention: `lib/retention.ts`, run daily by `/api/cron/cleanup`.
