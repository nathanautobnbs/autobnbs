// Server-only: uses SUPABASE_SECRET_KEY. Never import from a client component.
//
// Talks to Supabase's REST API (PostgREST) directly rather than through
// supabase-js. New-style secret keys (sb_secret_…) go in the `apikey`
// header only — they aren't JWTs, so not `Authorization: Bearer`.

export class SupabaseNotConfiguredError extends Error {}

const TIMEOUT_MS = 8000;

// Job ids are checked against this before they're put into a query, so
// nothing needs escaping inside the quoted in.(…) lists below.
export const JOB_ID_RE = /^[\w:-]{1,120}$/;

export function isSupabaseConfigured(): boolean {
  return !!process.env.NEXT_PUBLIC_SUPABASE_URL && !!process.env.SUPABASE_SECRET_KEY;
}

function config(): { url: string; key: string } {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/+$/, "");
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) {
    throw new SupabaseNotConfiguredError("NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SECRET_KEY is missing.");
  }
  return { url, key };
}

export async function supabaseRest(path: string, init: RequestInit): Promise<Response> {
  const { url, key } = config();
  const res = await fetch(`${url}/rest/v1/${path}`, {
    ...init,
    headers: { apikey: key, "Content-Type": "application/json", ...init.headers },
    cache: "no-store",
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`Supabase ${init.method ?? "GET"} ${path.split("?")[0]} failed (${res.status}): ${body.slice(0, 200)}`);
  }
  return res;
}

// in.("a","b") filter value for already-validated job ids.
export function jobIdList(ids: string[]): string {
  return `in.(${ids.map((id) => `"${id}"`).join(",")})`;
}

export function validJobIds(jobIds: string[]): string[] {
  return Array.from(new Set(jobIds)).filter((id) => JOB_ID_RE.test(id));
}
