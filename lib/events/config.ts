// false until the Event Finder reads real events from Eventfinda (see
// ./source.ts). While false, the dashboard shows a "Coming soon" card
// instead of the sample events in ./dummy.ts, and the plan's "What's
// included" lists leave it out. Kept apart from ./source.ts so the pricing
// pages can read it without bundling the sample data.
export const EVENTS_LIVE = false;
