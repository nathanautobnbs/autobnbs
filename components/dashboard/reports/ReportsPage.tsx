"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  ArrowDownRight,
  ArrowUpRight,
  BedDouble,
  CalendarCheck,
  ChevronDown,
  Clock,
  Loader2,
  Megaphone,
  MessageSquareText,
  Minus,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { formatDate } from "@/lib/cleaning/dates";
import {
  formatMinutes,
  formatMoney,
  monthLabel,
  previousMonth,
  summarise,
  type Report,
  type ReportsResponse,
  type Summary,
} from "@/lib/reports/types";
import { EVENTS_RADIUS_KM } from "@/lib/reports/types";
import { usePropertySelection } from "../PropertyContext";
import { secondaryButton } from "../cleaning/ui";

// Dashboard > Reports: "This month so far" (worked out live), then every
// saved monthly report, newest first, each collapsible, with arrows for the
// change from the month before. Follows the property switcher.

const CARD = "rounded-2xl border border-gray-200 bg-white";

type Load = { status: "loading" } | { status: "error"; error: string } | { status: "done"; data: ReportsResponse };

export default function ReportsPage({ onSetRate }: { onSetRate: (propertyId: string | null) => void }) {
  const { selectedId, selected } = usePropertySelection();
  const [load, setLoad] = useState<Load>({ status: "loading" });
  const [open, setOpen] = useState<Record<string, boolean>>({});

  const fetchReports = useCallback(async () => {
    setLoad({ status: "loading" });
    try {
      const res = await fetch("/api/reports");
      const body = await res.json().catch(() => null);
      if (!res.ok) throw new Error(body?.error || "Couldn't load your reports.");
      setLoad({ status: "done", data: body as ReportsResponse });
    } catch (err) {
      setLoad({ status: "error", error: err instanceof Error ? err.message : "Couldn't load your reports." });
    }
  }, []);
  useEffect(() => {
    fetchReports();
  }, [fetchReports]);

  if (load.status === "loading") {
    return (
      <p className="flex items-center gap-2 text-sm text-gray-500">
        <Loader2 size={16} className="animate-spin" /> Loading your reports…
      </p>
    );
  }
  if (load.status === "error") {
    return (
      <div role="alert" className={`${CARD} p-6 text-sm text-red-800 flex flex-wrap items-center gap-3`}>
        <AlertCircle size={16} className="shrink-0" /> <span className="flex-1">{load.error}</span>
        <button type="button" className={secondaryButton} onClick={fetchReports}>
          Try again
        </button>
      </div>
    );
  }

  const { live, saved } = load.data;
  const scope = selected ? selected.name : "all your properties";
  // Saved months that include this property (a property added later has
  // none before it existed).
  const months = saved
    .map((r) => ({ report: r, summary: summarise(r, selectedId) }))
    .filter((m): m is { report: Report; summary: Summary } => m.summary !== null);
  const previousOf = (month: string) => {
    const want = previousMonth(month);
    const r = saved.find((s) => s.month === want);
    return r ? summarise(r, selectedId) : null;
  };
  const liveSummary = summarise(live, selectedId);
  const isOpen = (month: string, index: number) => open[month] ?? index === 0;

  return (
    <div className="space-y-6">
      <p className="text-gray-500 text-sm -mt-1">
        How {scope} {selected ? "is" : "are"} doing, month by month. Each month&apos;s report is saved on the 1st and doesn&apos;t change after that.
      </p>

      <section aria-labelledby="live-heading" className={`${CARD} p-5 sm:p-6`}>
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 mb-5">
          <h2 id="live-heading" className="font-display font-bold text-xl text-gray-900">
            This month so far
          </h2>
          <span className="inline-flex items-center gap-1.5 text-xs font-display font-semibold text-gray-700 bg-gray-900/8 px-2.5 py-1 rounded-full">
            <span className="w-1.5 h-1.5 rounded-full bg-green-600" aria-hidden /> Live
          </span>
          <span className="text-sm text-gray-500">
            {formatDate(live.from)} to {formatDate(live.to)}
          </span>
        </div>
        {liveSummary ? (
          <ReportBody
            summary={liveSummary}
            previous={previousOf(live.month)}
            previousLabel={monthLabel(previousMonth(live.month), false)}
            live
            onSetRate={() => onSetRate(selectedId)}
          />
        ) : (
          <p className="text-sm text-gray-500">No numbers for this property yet.</p>
        )}
      </section>

      <div className="space-y-3">
        <h2 className="font-display font-bold text-lg text-gray-900 pt-2">Monthly reports</h2>
        {months.length === 0 ? (
          <p className={`${CARD} p-6 text-sm text-gray-500`}>
            Your first monthly report will be saved on 1 {monthLabel(nextMonth(live.month))}.
          </p>
        ) : (
          months.map(({ report, summary }, i) => {
            const expanded = isOpen(report.month, i);
            const id = `report-${report.month}`;
            return (
              <section key={report.month} className={CARD} aria-labelledby={`${id}-title`}>
                <button
                  type="button"
                  onClick={() => setOpen((o) => ({ ...o, [report.month]: !expanded }))}
                  aria-expanded={expanded}
                  aria-controls={id}
                  className="w-full flex items-center gap-3 px-5 sm:px-6 py-4 text-left min-h-14 rounded-2xl hover:bg-gray-50"
                >
                  <span className="flex-1 min-w-0">
                    <span id={`${id}-title`} className="block font-display font-bold text-gray-900">
                      {monthLabel(report.month)}
                    </span>
                    <span className="block text-sm text-gray-500">{headline(summary)}</span>
                  </span>
                  <ChevronDown size={18} className={`shrink-0 text-gray-500 transition-transform ${expanded ? "rotate-180" : ""}`} aria-hidden />
                </button>
                {expanded && (
                  <div id={id} className="px-5 sm:px-6 pb-6 pt-1 border-t border-gray-100">
                    <div className="pt-5">
                      <ReportBody
                        summary={summary}
                        previous={previousOf(report.month)}
                        previousLabel={monthLabel(previousMonth(report.month), false)}
                        onSetRate={() => onSetRate(selectedId)}
                      />
                    </div>
                  </div>
                )}
              </section>
            );
          })
        )}
      </div>
    </div>
  );
}

function nextMonth(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
}

function headline(s: Summary): string {
  const parts = [`${s.nightsBooked} ${s.nightsBooked === 1 ? "night" : "nights"} booked`];
  if (s.occupancy != null) parts.push(`${pct(s.occupancy)} occupancy`);
  parts.push(`${s.cleansCompleted} ${s.cleansCompleted === 1 ? "clean" : "cleans"}`);
  if (s.timeSaved.minutes > 0) parts.push(`about ${formatMinutes(s.timeSaved.minutes)} saved`);
  return parts.join(" · ");
}

const pct = (n: number) => `${Math.round(n * 100)}%`;
const nights = (n: number) => `${n.toFixed(1).replace(/\.0$/, "")} ${n === 1 ? "night" : "nights"}`;

// --- One report ----------------------------------------------------------------

type Better = "up" | "down" | null;
type Tile = {
  label: string;
  value: number | null;
  show: (n: number) => string;
  better: Better;
  // How the change is described: a % change, percentage points, or the difference.
  change: "pct" | "pts" | "diff";
  // A count (compared only for complete months: "so far" isn't comparable).
  count?: boolean;
  previous?: number | null;
  note?: React.ReactNode;
};

function ReportBody({
  summary: s,
  previous: p,
  previousLabel,
  live,
  onSetRate,
}: {
  summary: Summary;
  previous: Summary | null;
  previousLabel: string;
  live?: boolean;
  onSetRate: () => void;
}) {
  const count = (n: number) => n.toLocaleString("en-NZ");
  const groups: { title: string; icon: LucideIcon; tiles: Tile[] }[] = [
    {
      title: "Bookings",
      icon: BedDouble,
      tiles: [
        { label: "Nights booked", value: s.nightsBooked, previous: p?.nightsBooked, show: count, better: "up", change: "pct", count: true },
        { label: "Occupancy", value: s.occupancy, previous: p?.occupancy, show: pct, better: "up", change: "pts" },
        { label: "Stays", value: s.stays, previous: p?.stays, show: count, better: "up", change: "pct", count: true },
        { label: "Average stay", value: s.averageStay, previous: p?.averageStay, show: nights, better: null, change: "diff" },
      ],
    },
    {
      title: "Cleaning",
      icon: CalendarCheck,
      tiles: [
        { label: "Cleans completed", value: s.cleansCompleted, previous: p?.cleansCompleted, show: count, better: "up", change: "pct", count: true },
        { label: "Cleaner confirm rate", value: s.confirmRate, previous: p?.confirmRate, show: pct, better: "up", change: "pts" },
        {
          label: "Average time to confirm",
          value: s.averageConfirmMinutes,
          previous: p?.averageConfirmMinutes,
          show: formatMinutes,
          better: "down",
          change: "pct",
        },
        {
          label: "Problems caught",
          value: s.problems,
          previous: p?.problems,
          show: count,
          better: null,
          change: "diff",
          count: true,
          note: `${s.noCleaner} no cleaner · ${s.declines} ${s.declines === 1 ? "decline" : "declines"} · ${s.doubleBookings} double ${
            s.doubleBookings === 1 ? "booking" : "bookings"
          }`,
        },
      ],
    },
    {
      title: "Guest messages",
      icon: MessageSquareText,
      tiles: [
        { label: "Answered by AI", value: s.aiAnswered, previous: p?.aiAnswered, show: count, better: "up", change: "pct", count: true },
        {
          label: "Average AI reply time",
          value: s.averageReplyMinutes,
          previous: p?.averageReplyMinutes,
          show: formatMinutes,
          better: "down",
          change: "pct",
        },
        { label: "Handed to you", value: s.handedToHost, previous: p?.handedToHost, show: count, better: null, change: "diff", count: true },
      ],
    },
    {
      title: "Listing and marketing",
      icon: Megaphone,
      tiles: [
        { label: "Photos enhanced", value: s.photosEnhanced, previous: p?.photosEnhanced, show: count, better: null, change: "diff", count: true },
        { label: "Videos made", value: s.videosMade, previous: p?.videosMade, show: count, better: null, change: "diff", count: true },
        {
          label: "Listing optimisations",
          value: s.listingOptimisations,
          previous: p?.listingOptimisations,
          show: count,
          better: null,
          change: "diff",
          count: true,
        },
        ...(s.events.length
          ? [
              s.events.length === 1
                ? {
                    label: `Events within ${EVENTS_RADIUS_KM} km`,
                    value: s.events[0].count,
                    previous: p?.events.length === 1 ? p.events[0].count : null,
                    show: count,
                    better: null,
                    change: "diff" as const,
                    note: live ? "This whole month, from Eventfinda" : "From Eventfinda",
                  }
                : {
                    label: `Events within ${EVENTS_RADIUS_KM} km`,
                    value: null,
                    show: count,
                    better: null,
                    change: "diff" as const,
                    note: (
                      <ul className="space-y-0.5 mt-1">
                        {s.events.map((e) => (
                          <li key={e.name} className="flex justify-between gap-2">
                            <span className="truncate">{e.name}</span>
                            <span className="font-semibold text-gray-900 tabular-nums">{count(e.count)}</span>
                          </li>
                        ))}
                      </ul>
                    ),
                  },
            ]
          : []),
      ],
    },
  ];

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Income summary={s} previous={p} previousLabel={previousLabel} live={live} onSetRate={onSetRate} />
        <TimeSaved summary={s} />
      </div>
      {groups.map((g) => (
        <div key={g.title}>
          <h3 className="flex items-center gap-2 font-display font-semibold text-sm text-gray-900 mb-2.5">
            <g.icon size={16} className="shrink-0" /> {g.title}
          </h3>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            {g.tiles.map((t) => (
              <StatTile key={t.label} tile={t} previousLabel={previousLabel} compare={!!p && !(live && t.count)} />
            ))}
          </div>
        </div>
      ))}
      {live && p && <p className="text-xs text-gray-500">Totals are compared with {previousLabel} once this month is complete; rates and averages are compared now.</p>}
    </div>
  );
}

function StatTile({ tile: t, previousLabel, compare }: { tile: Tile; previousLabel: string; compare: boolean }) {
  return (
    <div className="rounded-xl border border-gray-100 bg-gray-50/60 p-3.5 sm:p-4 min-w-0">
      <p className="text-xs text-gray-500 leading-snug">{t.label}</p>
      {t.value !== null && <p className="mt-1 font-display font-bold text-xl sm:text-2xl text-gray-900 tabular-nums break-words">{t.show(t.value)}</p>}
      {t.value === null && !t.note && <p className="mt-1 font-display font-bold text-xl sm:text-2xl text-gray-400">–</p>}
      {t.note && <div className="mt-1 text-xs text-gray-500">{t.note}</div>}
      {compare && t.value !== null && t.previous != null && <Change tile={t} previousLabel={previousLabel} />}
    </div>
  );
}

// "▲ 12% vs October" / "▼ 4 pts vs October" / "Same as October". Green when
// it went the good way, red the bad way, grey when neither; always with the
// arrow and the words, never colour alone.
function Change({ tile: t, previousLabel }: { tile: Tile; previousLabel: string }) {
  const now = t.value!;
  const before = t.previous!;
  const diff = now - before;
  let text: string;
  if (t.change === "pts") text = `${Math.abs(Math.round(diff * 100))} pts`;
  else if (t.change === "pct" && before > 0) text = `${Math.abs(Math.round((diff / before) * 100))}%`;
  else text = t.show(Math.abs(diff));
  const same = t.change === "pts" ? Math.round(diff * 100) === 0 : t.change === "pct" && before > 0 ? Math.round((diff / before) * 100) === 0 : Math.abs(diff) < 0.05;
  if (same) {
    return (
      <p className="mt-1.5 flex items-center gap-1 text-xs text-gray-500">
        <Minus size={13} className="shrink-0" aria-hidden /> Same as {previousLabel}
      </p>
    );
  }
  const up = diff > 0;
  const good = t.better === null ? null : (t.better === "up") === up;
  const tone = good === null ? "text-gray-600" : good ? "text-green-700" : "text-red-700";
  const Icon = up ? ArrowUpRight : ArrowDownRight;
  return (
    <p className={`mt-1.5 flex items-center gap-1 text-xs font-medium ${tone}`}>
      <Icon size={14} className="shrink-0" aria-hidden />
      <span>
        <span className="sr-only">{up ? "Up" : "Down"} </span>
        {text} vs {previousLabel}
      </span>
    </p>
  );
}

function Income({
  summary: s,
  previous: p,
  previousLabel,
  live,
  onSetRate,
}: {
  summary: Summary;
  previous: Summary | null;
  previousLabel: string;
  live?: boolean;
  onSetRate: () => void;
}) {
  const income = s.income;
  if (!income) {
    // No payouts and no nightly rate: no figure, rather than a guess.
    return (
      <div className="rounded-xl border border-dashed border-gray-300 p-4 sm:p-5">
        <p className="flex items-center gap-2 font-display font-semibold text-sm text-gray-900">
          <Wallet size={16} className="shrink-0" /> Income
        </p>
        <p className="mt-2 text-sm text-gray-500">
          {s.properties === 1 ? "Add this property's" : "Add each property's"} average nightly rate to see an estimated income here.
        </p>
        <button type="button" onClick={onSetRate} className={`${secondaryButton} mt-3`}>
          Set a nightly rate
        </button>
      </div>
    );
  }
  const estimate = income.kind === "estimate";
  return (
    <div className="rounded-xl border border-gray-200 p-4 sm:p-5">
      <p className="flex items-center gap-2 font-display font-semibold text-sm text-gray-900">
        <Wallet size={16} className="shrink-0" /> {estimate ? "Estimated income" : "Income"}
        {estimate && (
          <span className="text-[10px] font-display font-semibold uppercase tracking-wide px-2 py-0.5 rounded-full bg-gray-900/8 text-gray-600">
            Estimate
          </span>
        )}
      </p>
      <p className="mt-2 font-display font-bold text-3xl text-gray-900 tabular-nums">
        {estimate && "≈ "}
        {formatMoney(income.amount)}
      </p>
      {!live && p?.income && (
        <Change
          tile={{ label: "", value: income.amount, previous: p.income.amount, show: formatMoney, better: "up", change: "pct" }}
          previousLabel={previousLabel}
        />
      )}
      <p className="mt-2 text-xs text-gray-500">
        {estimate
          ? "Nights booked × the average nightly rate you set. Not your real payouts: fees, discounts and seasonal prices aren't included."
          : "Payouts reported by your connected booking platform."}
        {income.covered < income.of && ` Only ${income.covered} of ${income.of} properties have a nightly rate.`}
      </p>
    </div>
  );
}

function TimeSaved({ summary: s }: { summary: Summary }) {
  const { minutes, lines } = s.timeSaved;
  return (
    <div className="rounded-xl border border-gray-200 p-4 sm:p-5">
      <p className="flex items-center gap-2 font-display font-semibold text-sm text-gray-900">
        <Clock size={16} className="shrink-0" /> Time saved
        <span className="text-[10px] font-display font-semibold uppercase tracking-wide px-2 py-0.5 rounded-full bg-gray-900/8 text-gray-600">
          Estimate
        </span>
      </p>
      <p className="mt-2 font-display font-bold text-3xl text-gray-900 tabular-nums">{minutes > 0 ? `≈ ${formatMinutes(minutes)}` : "–"}</p>
      {lines.length > 0 ? (
        <div className="mt-2">
          <p className="text-xs font-medium text-gray-700">How it&apos;s worked out</p>
          <ul className="mt-1 space-y-1 text-xs text-gray-600">
            {lines.map((l) => (
              <li key={l.label} className="flex justify-between gap-3">
                <span>
                  {l.count} {l.label} × {formatMinutes(l.minutesEach)}
                </span>
                <span className="tabular-nums text-gray-900 font-medium whitespace-nowrap">{formatMinutes(l.minutes)}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <p className="mt-2 text-xs text-gray-500">Nothing to count yet.</p>
      )}
    </div>
  );
}
