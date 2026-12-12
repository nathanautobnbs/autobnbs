import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { adminGuard } from "@/lib/newsletter/http";

export const runtime = "nodejs";

// A picture for an issue (multipart "file"): saved in the public
// newsletter-images bucket (supabase/newsletter.sql). Returns its address
// for the editor to put in the body as ![description](url).
const TYPES: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif" };
const MAX_BYTES = 5 * 1024 * 1024;
const BUCKET = "newsletter-images";

export async function POST(req: NextRequest) {
  const denied = await adminGuard();
  if (denied) return denied;
  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) return NextResponse.json({ error: "Choose a picture." }, { status: 400 });
  const ext = TYPES[file.type];
  if (!ext) return NextResponse.json({ error: "Use a JPEG, PNG, WebP or GIF picture." }, { status: 400 });
  if (file.size > MAX_BYTES) return NextResponse.json({ error: "Pictures can be up to 5 MB." }, { status: 400 });

  const base = process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/+$/, "");
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!base || !key) return NextResponse.json({ error: "Supabase isn't configured." }, { status: 503 });
  const path = `${new Date().getUTCFullYear()}/${randomUUID()}.${ext}`;
  const res = await fetch(`${base}/storage/v1/object/${BUCKET}/${path}`, {
    method: "POST",
    headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": file.type, "Cache-Control": "max-age=31536000" },
    body: await file.arrayBuffer(),
    signal: AbortSignal.timeout(60_000),
  }).catch(() => null);
  if (!res?.ok) {
    const detail = res ? await res.text().catch(() => "") : "no response";
    console.error("Newsletter image upload failed:", res?.status, detail.slice(0, 200));
    const missing = /bucket not found/i.test(detail);
    return NextResponse.json(
      { error: missing ? "The picture store isn't set up yet: run supabase/newsletter.sql." : "Couldn't upload the picture. Please try again." },
      { status: missing ? 503 : 502 }
    );
  }
  return NextResponse.json({ url: `${base}/storage/v1/object/public/${BUCKET}/${path}` });
}
