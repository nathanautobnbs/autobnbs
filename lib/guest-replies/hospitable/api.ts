// Server-only: Hospitable Public API v2, using HOSPITABLE_API_TOKEN.
// Never import from a client component.
//
// Endpoints used (https://developer.hospitable.com/docs/public-api-docs/):
//   GET  /properties                    (property:read)
//   GET  /reservations?properties[]=…   (reservation:read)
//   GET  /reservations/{uuid}           (reservation:read)
//   GET  /reservations/{uuid}/messages  (message:read)
//   POST /reservations/{uuid}/messages  (message:write: Hospitable adds this
//        scope on request, via team-platform@hospitable.com)
//
// Rate limits: sending is 2 messages a minute per reservation and 50 every
// 5 minutes per token; other limits aren't published. A 429 is retried
// once after Retry-After for reads, and reported for sends.
//
// Sending is OFF unless HOSPITABLE_SEND_MESSAGES=true: until then a send
// is logged and recorded as "test mode" but never reaches the guest.

const BASE_URL = "https://public.api.hospitable.com/v2";
const TIMEOUT_MS = 20_000;

export class HospitableNotConfiguredError extends Error {}
export class HospitableRateLimitError extends Error {}

export function isHospitableConfigured(): boolean {
  return !!process.env.HOSPITABLE_API_TOKEN;
}

// Whether replies really go to guests (see above).
export function isSendingEnabled(): boolean {
  return process.env.HOSPITABLE_SEND_MESSAGES === "true";
}

function token(): string {
  const t = process.env.HOSPITABLE_API_TOKEN;
  if (!t) throw new HospitableNotConfiguredError("HOSPITABLE_API_TOKEN is missing.");
  return t;
}

async function call(path: string, init: RequestInit = {}, retried = false): Promise<Response> {
  const res = await fetch(`${BASE_URL}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${token()}`,
      Accept: "application/json",
      "Content-Type": "application/json",
      ...init.headers,
    },
    cache: "no-store",
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (res.status === 429) {
    const wait = Math.min(30, Number(res.headers.get("retry-after")) || 5);
    if (!retried && (init.method ?? "GET") === "GET") {
      await new Promise((r) => setTimeout(r, wait * 1000));
      return call(path, init, true);
    }
    throw new HospitableRateLimitError(`Hospitable rate limit reached; try again in ${wait} seconds.`);
  }
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`Hospitable ${init.method ?? "GET"} ${path.split("?")[0]} failed (${res.status}): ${body.slice(0, 200)}`);
  }
  return res;
}

async function get<T>(path: string): Promise<T> {
  return (await call(path)).json() as Promise<T>;
}

type Page<T> = { data: T[]; meta?: { current_page?: number; last_page?: number } };

async function allPages<T>(path: string, maxPages = 20): Promise<T[]> {
  const out: T[] = [];
  const sep = path.includes("?") ? "&" : "?";
  for (let page = 1; page <= maxPages; page++) {
    const res = await get<Page<T>>(`${path}${sep}per_page=100&page=${page}`);
    out.push(...(res.data ?? []));
    if (!res.meta?.last_page || page >= res.meta.last_page) break;
  }
  return out;
}

// --- Shapes (only the fields used here) -----------------------------------

export type HospitableProperty = {
  id: string;
  name: string;
  public_name?: string;
  address?: { display?: string };
  timezone?: string;
};

export type HospitableGuest = { first_name?: string | null; last_name?: string | null };

export type HospitableReservation = {
  id: string;
  conversation_id?: string;
  platform?: string;
  arrival_date?: string;
  departure_date?: string;
  check_in?: string;
  check_out?: string;
  last_message_at?: string | null;
  guest?: HospitableGuest | null;
  properties?: HospitableProperty[] | HospitableProperty | null;
};

export type HospitableMessage = {
  platform?: string;
  platform_id?: number | string | null;
  conversation_id?: string;
  reservation_id?: string | null;
  body?: string | null;
  sender_type?: string | null; // "guest" or "host"
  sender_role?: string | null;
  sender?: { first_name?: string; full_name?: string } | null;
  created_at: string;
  source?: string | null;
  sent_reference_id?: string | null;
};

// --- Calls -------------------------------------------------------------------

export function listProperties(): Promise<HospitableProperty[]> {
  return allPages<HospitableProperty>("/properties");
}

// Reservations for some properties, with check-in between the two dates.
export function listReservations(propertyIds: string[], startDate: string, endDate: string): Promise<HospitableReservation[]> {
  const props = propertyIds.map((id) => `properties[]=${encodeURIComponent(id)}`).join("&");
  return allPages<HospitableReservation>(
    `/reservations?${props}&start_date=${startDate}&end_date=${endDate}&include=guest,properties`
  );
}

export async function getReservation(id: string): Promise<HospitableReservation> {
  return (await get<{ data: HospitableReservation }>(`/reservations/${encodeURIComponent(id)}?include=guest,properties`)).data;
}

export async function getMessages(reservationId: string): Promise<HospitableMessage[]> {
  return (await get<{ data: HospitableMessage[] }>(`/reservations/${encodeURIComponent(reservationId)}/messages`)).data ?? [];
}

// Sends a message to the guest, or, while sending is off, only pretends to.
export async function sendMessage(
  reservationId: string,
  body: string
): Promise<{ sentReferenceId: string; testMode: boolean }> {
  if (!isSendingEnabled()) {
    console.info(`Hospitable: test mode, not sending to reservation ${reservationId} (${body.length} characters).`);
    return { sentReferenceId: `test-${crypto.randomUUID()}`, testMode: true };
  }
  const res = await call(`/reservations/${encodeURIComponent(reservationId)}/messages`, {
    method: "POST",
    body: JSON.stringify({ body }),
  });
  const json = (await res.json().catch(() => null)) as { data?: { sent_reference_id?: string } } | null;
  return { sentReferenceId: json?.data?.sent_reference_id ?? `sent-${crypto.randomUUID()}`, testMode: false };
}

// --- Helpers -----------------------------------------------------------------

export function reservationPropertyId(r: HospitableReservation): string | null {
  const p = Array.isArray(r.properties) ? r.properties[0] : r.properties;
  return p?.id ?? null;
}

// Hospitable messages have no id of their own; the platform's message id
// is unique, with the time and text as a fallback.
export function messageKey(m: HospitableMessage): string {
  if (m.platform_id !== null && m.platform_id !== undefined && m.platform_id !== "") {
    return `${m.platform ?? "msg"}:${m.platform_id}`;
  }
  let h = 0;
  for (const ch of `${m.created_at}|${m.body ?? ""}`) h = (h * 31 + ch.charCodeAt(0)) | 0;
  return `${m.conversation_id ?? "c"}:${m.created_at}:${(h >>> 0).toString(36)}`.slice(0, 200);
}

export const isGuestMessage = (m: HospitableMessage) => (m.sender_type ?? "").toLowerCase() === "guest";
