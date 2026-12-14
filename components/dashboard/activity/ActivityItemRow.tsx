"use client";

import {
  AlertTriangle,
  Bell,
  CalendarCheck,
  CalendarClock,
  CalendarX,
  CheckCircle2,
  CreditCard,
  House,
  Image as ImageIcon,
  MailWarning,
  MessageSquareText,
  Route,
  Send,
  Sparkles,
  XCircle,
  type LucideIcon,
} from "lucide-react";
import type { ActivityItem } from "@/lib/activity/client";
import SuggestionActions from "./SuggestionActions";

function iconFor(type: string): { Icon: LucideIcon; tone: string } {
  if (
    type === "cleaning.declined" ||
    type === "cleaning.no_response" ||
    type === "cleaning.alert"
  )
    return { Icon: AlertTriangle, tone: "text-red-700" };
  if (type === "cleaning.cancelled")
    return { Icon: CalendarX, tone: "text-gray-700" };
  if (type === "cleaning.suggested")
    return { Icon: CalendarClock, tone: "text-amber-700" };
  if (type === "cleaning.confirmed")
    return { Icon: CheckCircle2, tone: "text-green-700" };
  if (type === "cleaning.sent") return { Icon: Send, tone: "text-gray-700" };
  if (type === "cleaning.undeliverable")
    return { Icon: MailWarning, tone: "text-red-700" };
  if (type === "cleaning.sync_failed")
    return { Icon: CalendarX, tone: "text-red-700" };
  if (type === "cleaning.sync_fixed")
    return { Icon: CheckCircle2, tone: "text-green-700" };
  if (type.startsWith("cleaning."))
    return { Icon: CalendarCheck, tone: "text-gray-700" };
  if (type === "walkthrough.failed")
    return { Icon: XCircle, tone: "text-red-700" };
  if (type.startsWith("walkthrough."))
    return { Icon: Route, tone: "text-gray-700" };
  if (type.startsWith("listing."))
    return { Icon: Sparkles, tone: "text-gray-700" };
  if (type.startsWith("images."))
    return { Icon: ImageIcon, tone: "text-gray-700" };
  if (type.startsWith("guest."))
    return { Icon: MessageSquareText, tone: "text-red-700" };
  if (type.startsWith("property."))
    return { Icon: House, tone: "text-gray-700" };
  if (type === "billing.payment_failed")
    return { Icon: CreditCard, tone: "text-red-700" };
  if (type.startsWith("billing."))
    return { Icon: CreditCard, tone: "text-green-700" };
  return { Icon: Bell, tone: "text-gray-700" };
}

// "just now", "5 min ago", "3 h ago", "2 days ago", then the date.
export function timeAgo(iso: string, now = Date.now()): string {
  const s = Math.max(0, (now - Date.parse(iso)) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86_400) return `${Math.floor(s / 3600)} h ago`;
  if (s < 7 * 86_400)
    return `${Math.floor(s / 86_400)} day${s < 2 * 86_400 ? "" : "s"} ago`;
  return new Date(iso).toLocaleDateString("en-NZ", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Pacific/Auckland",
  });
}

// One activity item as a button: unread ones in bold with a dot. A
// cleaner's suggested time also gets its buttons (Accept, backup, Ignore).
export default function ActivityItemRow({
  item,
  onOpen,
  propertyName,
}: {
  item: ActivityItem;
  onOpen: (item: ActivityItem) => void;
  propertyName?: string;
}) {
  const { Icon, tone } = iconFor(item.type);
  const unread = !item.readAt;
  return (
    <>
      <button
        type="button"
        onClick={() => onOpen(item)}
        className="w-full text-left flex items-start gap-3 px-3 py-2.5 rounded-xl hover:bg-gold-600/60 focus-visible:bg-gold-600/60"
      >
        <Icon size={17} className={`shrink-0 mt-0.5 ${tone}`} aria-hidden />
        <span className="flex-1 min-w-0">
          <span
            className={`block text-sm leading-snug break-words ${unread ? "font-semibold text-gray-900" : "text-gray-700"}`}
          >
            {item.title}
          </span>
          <span className="block text-xs text-gray-500 mt-0.5">
            {timeAgo(item.createdAt)}
            {propertyName && ` · ${propertyName}`}
          </span>
        </span>
        {unread && (
          <span
            className="shrink-0 mt-1.5 w-2 h-2 rounded-full bg-red-600"
            aria-label="Unread"
          />
        )}
      </button>
      {item.type === "cleaning.suggested" && <SuggestionActions item={item} />}
    </>
  );
}
