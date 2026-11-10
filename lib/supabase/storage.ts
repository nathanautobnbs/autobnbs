// Server-only: the property-media bucket (supabase/property_profiles.sql)
// with SUPABASE_SECRET_KEY, which bypasses its policies. Never import from
// a client component. Used to save finished walkthrough videos, and to
// delete everything of an account's when it's deleted.

import { SupabaseNotConfiguredError } from "@/lib/cleaning/supabase";

export const MEDIA_BUCKET = "property-media";

function config() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/+$/, "");
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) throw new SupabaseNotConfiguredError("NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SECRET_KEY is missing.");
  return { url: `${url}/storage/v1`, headers: { apikey: key, Authorization: `Bearer ${key}` } };
}

async function storage(path: string, init: RequestInit & { timeoutMs?: number }): Promise<Response> {
  const { url, headers } = config();
  const res = await fetch(`${url}/${path}`, {
    ...init,
    headers: { ...headers, ...init.headers },
    cache: "no-store",
    signal: AbortSignal.timeout(init.timeoutMs ?? 10_000),
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`Supabase storage ${init.method ?? "GET"} ${path.split("?")[0]} failed (${res.status}): ${body.slice(0, 200)}`);
  }
  return res;
}

const encodePath = (path: string) => path.split("/").map(encodeURIComponent).join("/");

export async function uploadMedia(path: string, body: ArrayBuffer, contentType: string): Promise<void> {
  await storage(`object/${MEDIA_BUCKET}/${encodePath(path)}`, {
    method: "POST",
    headers: { "Content-Type": contentType, "x-upsert": "true", "Cache-Control": "max-age=3600" },
    body,
    timeoutMs: 120_000,
  });
}

export async function downloadMedia(path: string): Promise<Buffer> {
  const res = await storage(`object/authenticated/${MEDIA_BUCKET}/${encodePath(path)}`, { method: "GET", timeoutMs: 60_000 });
  return Buffer.from(await res.arrayBuffer());
}

// The file as a response to pass on (for a <video>), with any Range header.
export async function streamMedia(path: string, range: string | null): Promise<Response> {
  return storage(`object/authenticated/${MEDIA_BUCKET}/${encodePath(path)}`, {
    method: "GET",
    headers: range ? { Range: range } : undefined,
    timeoutMs: 60_000,
  });
}

export async function deleteMediaFiles(paths: string[]): Promise<void> {
  for (let i = 0; i < paths.length; i += 100) {
    await storage(`object/${MEDIA_BUCKET}`, {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ prefixes: paths.slice(i, i + 100) }),
    });
  }
}

// Every file under a folder, however deep.
async function listFiles(prefix: string): Promise<string[]> {
  const files: string[] = [];
  for (let offset = 0; ; offset += 1000) {
    const res = await storage(`object/list/${MEDIA_BUCKET}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ prefix, limit: 1000, offset, sortBy: { column: "name", order: "asc" } }),
    });
    const items = (await res.json()) as { name: string; id: string | null }[];
    for (const item of items) {
      const path = `${prefix}/${item.name}`;
      // Folders have no id.
      if (item.id) files.push(path);
      else files.push(...(await listFiles(path)));
    }
    if (items.length < 1000) return files;
  }
}

// Deletes a folder's files (e.g. an account's: its user id).
export async function deleteMediaFolder(prefix: string): Promise<number> {
  const files = await listFiles(prefix.replace(/\/+$/, ""));
  for (let i = 0; i < files.length; i += 100) {
    await storage(`object/${MEDIA_BUCKET}`, {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ prefixes: files.slice(i, i + 100) }),
    });
  }
  return files.length;
}
