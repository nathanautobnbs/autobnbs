import { NextRequest, NextResponse } from "next/server";
import { adminGuard, storeError } from "@/lib/newsletter/http";
import { adminIssue, allIssues, cleanDraft, createIssue } from "@/lib/newsletter/store";

export const runtime = "nodejs";

// /admin/newsletter: every issue (GET), or a new draft (POST { title, summary, body }).
export async function GET() {
  const denied = await adminGuard();
  if (denied) return denied;
  try {
    return NextResponse.json({ issues: await allIssues() });
  } catch (err) {
    return storeError(err, "load the issues");
  }
}

export async function POST(req: NextRequest) {
  const denied = await adminGuard();
  if (denied) return denied;
  const draft = cleanDraft(await req.json().catch(() => null));
  if ("error" in draft) return NextResponse.json({ error: draft.error }, { status: 400 });
  try {
    return NextResponse.json({ issue: adminIssue(await createIssue(draft)) });
  } catch (err) {
    return storeError(err, "save the draft");
  }
}
