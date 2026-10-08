// Shared by the form (instant feedback) and the API route (the real gate —
// the server fetches this URL, so it must never be trusted from the client).
const ALLOWED_HOSTS = ["airbnb.com", "airbnb.co.nz"];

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
    return { ok: false, error: "Only Airbnb calendar links (airbnb.com or airbnb.co.nz) are supported." };
  }
  return { ok: true, url };
}
