// Whether the newsletter sends any email. Off for now: the newsletter is
// website-only (/admin/newsletter, the dashboard's Newsletter page and the
// public /newsletter archive).
//
// With NEWSLETTER_EMAILS_ENABLED=true:
// - publishing an issue for the first time emails current customers "New
//   issue: <title>" and sends the Resend broadcast to the Newsletter segment
//   (needs RESEND_BROADCAST_API_KEY and RESEND_NEWSLETTER_SEGMENT_ID);
// - the hourly /api/cron/newsletter finishes those customer emails;
// - the "Newsletter" switch shows in email settings;
// - the footer sign-up API (/api/newsletter/subscribe, /confirm) works.
//
// next.config.mjs copies the value into the build so the browser sees it
// too, so change it in Vercel and redeploy. Issues published while it's off
// never email anyone later.
export const NEWSLETTER_EMAILS_ENABLED = process.env.NEWSLETTER_EMAILS_ENABLED === "true";
