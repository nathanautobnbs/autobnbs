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
const ALLOWED_HOSTS = AIRBNB_TLDS.map((tld) => `airbnb.${tld}`);

export type ICalUrlCheck = { ok: true; url: URL } | { ok: false; error: string };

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
    return { ok: false, error: "That doesn't look like an Airbnb calendar link." };
  }
  const host = url.hostname.toLowerCase();
  if (!ALLOWED_HOSTS.some((h) => host === h || host.endsWith(`.${h}`))) {
    return {
      ok: false,
      error: "Only Airbnb calendar links are supported (e.g. airbnb.co.nz, airbnb.com.au or airbnb.com).",
    };
  }
  return { ok: true, url };
}
