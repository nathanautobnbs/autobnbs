// Shared by the form (instant feedback) and the API route (the real gate —
// the server fetches this URL, so it must never be trusted from the client).

// Airbnb's own country domains. An explicit list rather than "airbnb.*",
// because anyone could register airbnb.<some other TLD> and point it at our
// server. Add a domain here if a host's real link is refused.
const AIRBNB_TLDS = [
  "com", "co.nz", "com.au", "co.uk", "ca", "ie",
  "de", "at", "ch", "fr", "be", "nl", "lu", "es", "pt", "it",
  "se", "dk", "no", "fi", "is", "pl", "cz", "gr", "hu", "ru", "com.tr",
  "ae", "co.in", "co.id", "com.my", "com.sg", "com.hk", "com.tw", "jp", "co.kr", "cn",
  "co.za", "mx", "com.br", "com.ar", "cl", "com.co", "com.pe", "co.cr", "com.ec", "co.ve",
];
const AIRBNB_HOSTS = AIRBNB_TLDS.map((tld) => `airbnb.${tld}`);
// Other calendars (beta): VRBO's export lists bookings as "Reserved" and
// blocked dates as "Blocked", like Airbnb's, so its cleans come out right.
const VRBO_HOSTS = ["vrbo.com", "homeaway.com"];
// Booking.com's export marks every unavailable date "CLOSED - Not
// available", bookings and closed dates alike, so we can't tell when guests
// check out.
const BOOKING_HOSTS = ["booking.com"];

export type CalendarPlatform = "airbnb" | "vrbo";

export const PLATFORM_NAMES: Record<CalendarPlatform, string> = { airbnb: "Airbnb", vrbo: "VRBO" };

export type ICalUrlCheck = { ok: true; url: URL; platform: CalendarPlatform } | { ok: false; error: string };

const onHost = (host: string, list: string[]) => list.some((h) => host === h || host.endsWith(`.${h}`));

export function validateICalUrl(raw: string): ICalUrlCheck {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return { ok: false, error: "That isn't a valid link." };
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    return { ok: false, error: "The link must start with https://." };
  }
  if (url.username || url.password || url.port) {
    return { ok: false, error: "That doesn't look like a calendar link." };
  }
  const host = url.hostname.toLowerCase();
  if (onHost(host, AIRBNB_HOSTS)) return { ok: true, url, platform: "airbnb" };
  if (onHost(host, VRBO_HOSTS)) return { ok: true, url, platform: "vrbo" };
  if (onHost(host, BOOKING_HOSTS)) {
    return {
      ok: false,
      error:
        "Booking.com calendars can't be used: they show every unavailable date the same way, so we can't tell when guests check out. Use your Airbnb calendar link instead.",
    };
  }
  return {
    ok: false,
    error: "Use your Airbnb calendar link (e.g. airbnb.co.nz, airbnb.com.au or airbnb.com). VRBO links work too, in beta.",
  };
}

// For the form: a beta note when the link is from another site.
export function calendarPlatformOf(raw: string): CalendarPlatform | null {
  const check = validateICalUrl(raw);
  return check.ok ? check.platform : null;
}
