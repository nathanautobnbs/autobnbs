import { Clock, TrendingUp, type LucideIcon } from "lucide-react";
import type { MarketingTool, Payoff } from "./tools";

const BADGES: Record<Payoff, { label: string; icon: LucideIcon; className: string }> = {
  saves_time: { label: "Saves time", icon: Clock, className: "bg-sky-50 text-sky-900 border-sky-200" },
  earn_more: { label: "Earn more", icon: TrendingUp, className: "bg-emerald-50 text-emerald-900 border-emerald-200" },
};

// "Saves time" / "Earn more" pills for a tool card.
export function PayoffBadges({ tags, className = "" }: { tags: Payoff[]; className?: string }) {
  return (
    <span className={`flex flex-wrap gap-1.5 ${className}`}>
      {tags.map((tag) => {
        const { label, icon: Icon, className: colours } = BADGES[tag];
        return (
          <span
            key={tag}
            className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-display font-semibold leading-none ${colours}`}
          >
            <Icon size={12} aria-hidden />
            {label}
          </span>
        );
      })}
    </span>
  );
}

// The tool's payoff, set apart from the description.
export function PayoffLine({ tool, className = "" }: { tool: MarketingTool; className?: string }) {
  return (
    <p className={`rounded-xl bg-host/40 border border-host-deep/70 px-4 py-3 text-sm font-medium text-gray-900 leading-relaxed ${className}`}>
      {tool.payoff.text}
    </p>
  );
}
