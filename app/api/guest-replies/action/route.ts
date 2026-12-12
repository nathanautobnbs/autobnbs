import { NextRequest, NextResponse } from "next/server";
import { isSupabaseConfigured } from "@/lib/cleaning/supabase";
import { HospitableRateLimitError, isHospitableConfigured } from "@/lib/guest-replies/hospitable/api";
import * as store from "@/lib/guest-replies/hospitable/store";
import { sendAndRecord } from "@/lib/guest-replies/hospitable/sync";
import { requireSubscriber } from "@/lib/billing/entitlement";
import { isRateLimited } from "@/lib/walkthrough/rateLimit";

export const runtime = "nodejs";

const MAX_TEXT = 5000;

type Body = {
  action?: "reply" | "send_draft" | "discard_draft" | "mark_read" | "resolve_flag" | "dismiss_unanswered";
  conversationId?: string;
  questionId?: string;
  text?: string;
};

// Everything the host does in the guest inbox. Each action checks the
// conversation (or question) is theirs before touching it.
export async function POST(req: NextRequest) {
  if (!isSupabaseConfigured() || !isHospitableConfigured()) {
    return NextResponse.json(
      { error: "Guest messaging isn't set up yet (HOSPITABLE_API_TOKEN or SUPABASE_SECRET_KEY missing)." },
      { status: 503 }
    );
  }
  // Paying hosts only: this sends messages to guests as our co-host account.
  const auth = await requireSubscriber();
  if ("error" in auth) return auth.error;
  const userId = auth.user.id;
  if (isRateLimited(`guest-replies:${userId}`, { windowMs: 60_000, max: 60 })) {
    return NextResponse.json({ error: "Too many requests. Please wait a moment." }, { status: 429 });
  }

  const body = (await req.json().catch(() => null)) as Body | null;
  const action = body?.action;

  try {
    if (action === "dismiss_unanswered") {
      if (typeof body?.questionId !== "string") return bad("Missing question.");
      await store.dismissUnanswered(body.questionId, userId);
      return NextResponse.json({ ok: true });
    }

    if (typeof body?.conversationId !== "string") return bad("Missing conversation.");
    const conversation = await store.getConversation(body.conversationId, userId);
    if (!conversation) return NextResponse.json({ error: "That conversation wasn't found." }, { status: 404 });
    const id = conversation.id;

    switch (action) {
      case "reply": {
        const text = cleanText(body.text);
        if (!text) return bad("Write a reply first.");
        await sendAndRecord(id, userId, text, "host");
        break;
      }
      case "send_draft": {
        const text = cleanText(body.text);
        if (!text || !conversation.draft_text) return bad("There's no draft to send.");
        // Sent as the AI's unless the host changed it.
        const edited = text !== conversation.draft_text.trim();
        await sendAndRecord(id, userId, text, edited ? "host" : "ai");
        await store.updateConversation(id, userId, { draft_text: null, draft_created_at: null });
        break;
      }
      case "discard_draft":
        await store.updateConversation(id, userId, { draft_text: null, draft_created_at: null });
        break;
      case "mark_read":
        await store.updateConversation(id, userId, { last_read_at: new Date().toISOString() });
        break;
      case "resolve_flag":
        await store.updateConversation(id, userId, { flag_reason: null, flag_summary: null });
        break;
      default:
        return bad("Unknown action.");
    }
    return NextResponse.json({ ok: true });
  } catch (err) {
    if (err instanceof HospitableRateLimitError) {
      return NextResponse.json(
        { error: "Airbnb only takes 2 messages a minute per guest. Wait a minute, then send again." },
        { status: 429 }
      );
    }
    console.error(`Guest replies: ${action} failed:`, err);
    return NextResponse.json({ error: "Couldn't do that. Please try again." }, { status: 502 });
  }
}

const bad = (error: string) => NextResponse.json({ error }, { status: 400 });

function cleanText(text: unknown): string {
  return typeof text === "string" ? text.trim().slice(0, MAX_TEXT) : "";
}
