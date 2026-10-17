"use client";

import { useEffect, useRef, useState } from "react";
import { AlertCircle, Check, Copy, Info, Loader2, RefreshCw, Sparkles } from "lucide-react";
import { listingDraftRepository } from "@/lib/listing/draftRepository";
import { charCount } from "@/lib/listing/text";
import {
  HOOK_MAX,
  INPUT_LIMITS,
  TITLE_MAX,
  type DescriptionResult,
  type ListingInput,
  type SectionId,
  type SectionOutcome,
  type SectionResults,
  type Tone,
} from "@/lib/listing/types";
import { inputClass, labelClass, primaryButton, sectionHeading, smallButton } from "../cleaning/ui";
import UsageBadge, { useUsage } from "../usage/UsageBadge";
import { LISTING_SECTIONS_PER_OPTIMISATION } from "@/lib/billing/usageLimits";

// How long typing has to pause before the draft is saved to the account.
const SAVE_DELAY_MS = 800;
const EMPTY: ListingInput = { title: "", description: "", amenities: "", propertyType: "", location: "", suits: "", tone: null };
const PROPERTY_TYPES = ["Apartment", "House", "Townhouse", "Cottage", "Cabin", "Bach", "Studio", "Guest suite", "Villa", "Tiny home"];
const SUIT_CHIPS = ["Families", "Couples", "Solo travellers", "Groups", "Business travellers", "Workers", "Pet owners"];
const TONE_OPTIONS: { id: Tone | null; label: string }[] = [
  { id: null, label: "Any" },
  { id: "warm", label: "Warm" },
  { id: "luxury", label: "Luxury" },
  { id: "practical", label: "Practical" },
];

type SectionState<K extends SectionId> =
  | { status: "idle" }
  | { status: "loading"; previous?: SectionResults[K] }
  | { status: "done"; data: SectionResults[K] }
  | { status: "error"; error: string };

type AllSections = { [K in SectionId]: SectionState<K> };

const IDLE: AllSections = {
  score: { status: "idle" },
  titles: { status: "idle" },
  description: { status: "idle" },
  keywords: { status: "idle" },
  amenities: { status: "idle" },
};

const DESCRIPTION_PARTS: { key: keyof DescriptionResult; label: string }[] = [
  { key: "hook", label: "Description (shown first)" },
  { key: "theSpace", label: "The space" },
  { key: "guestAccess", label: "Guest access" },
  { key: "theArea", label: "The area" },
  { key: "otherThings", label: "Other things to note" },
];

export default function ListingOptimiser() {
  const [input, setInput] = useState<ListingInput>(EMPTY);
  const [sections, setSections] = useState<AllSections>(IDLE);
  const [error, setError] = useState<string | null>(null);
  // Monthly limit, counted by the server: a full optimisation is 1, a
  // regenerated section is a fifth.
  const usage = useUsage("listing");
  const left = usage.usage?.remaining ?? Infinity;
  // Rounded to dodge floating point (0.2 + 0.2 + …).
  const canOptimise = left >= 1 - 1e-9;
  const canRegenerate = left >= 1 / LISTING_SECTIONS_PER_OPTIMISATION - 1e-9;
  const [confirmed, setConfirmed] = useState<Set<string>>(new Set());

  // The draft saved to the account, and whether there are edits not yet saved.
  const unsaved = useRef<ListingInput | null>(null);
  const edited = useRef(false);

  // Restore the last draft (unless the host has already started typing).
  useEffect(() => {
    listingDraftRepository
      .load()
      .then((draft) => {
        if (draft && !edited.current) setInput({ ...EMPTY, ...draft });
      })
      .catch(() => {
        // Not fatal: the form just starts empty.
      });
  }, []);

  // Save shortly after typing pauses, and straight away when leaving the tool.
  useEffect(() => {
    if (!unsaved.current) return;
    const timer = window.setTimeout(() => {
      const draft = unsaved.current;
      unsaved.current = null;
      if (draft) listingDraftRepository.save(draft).catch(() => {});
    }, SAVE_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [input]);
  useEffect(
    () => () => {
      if (unsaved.current) listingDraftRepository.save(unsaved.current).catch(() => {});
    },
    []
  );

  // Takes a patch, or a function of the latest input (so quick successive
  // changes, like toggling two chips, never work from a stale value).
  const update = (patch: Partial<ListingInput> | ((prev: ListingInput) => Partial<ListingInput>)) => {
    edited.current = true;
    setInput((prev) => {
      const next = { ...prev, ...(typeof patch === "function" ? patch(prev) : patch) };
      unsaved.current = next;
      return next;
    });
  };

  const running = Object.values(sections).some((s) => s.status === "loading");
  const hasResults = Object.values(sections).some((s) => s.status !== "idle");
  const canRun = !!(input.title.trim() || input.description.trim());

  const run = async (ids: SectionId[]) => {
    setError(null);
    setSections((prev) => {
      const next = { ...prev };
      for (const id of ids) {
        const current = prev[id];
        // Keep showing the old result (dimmed) while a section regenerates.
        next[id] = { status: "loading", previous: current.status === "done" ? current.data : undefined } as never;
      }
      return next;
    });
    if (ids.includes("amenities")) setConfirmed(new Set());

    try {
      const res = await fetch("/api/listing/optimise", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ input, sections: ids }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) throw new Error(json?.error || `Something went wrong (${res.status}).`);
      const results = json.results as Partial<Record<SectionId, SectionOutcome<SectionId>>>;
      setSections((prev) => {
        const next = { ...prev };
        for (const id of ids) {
          const r = results[id];
          next[id] = (r?.ok ? { status: "done", data: r.data } : { status: "error", error: r?.error ?? "No result." }) as never;
        }
        return next;
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
      // Put back whatever was showing before.
      setSections((prev) => {
        const next = { ...prev };
        for (const id of ids) {
          const s = prev[id];
          next[id] = (s.status === "loading" && s.previous ? { status: "done", data: s.previous } : { status: "idle" }) as never;
        }
        return next;
      });
    } finally {
      usage.refresh();
    }
  };

  const titleLength = charCount(input.title);
  const splitSuits = (suits: string) => suits.split(",").map((s) => s.trim()).filter(Boolean);
  const suitsList = splitSuits(input.suits);
  const toggleSuit = (chip: string) =>
    update((prev) => {
      const list = splitSuits(prev.suits);
      const has = list.some((s) => s.toLowerCase() === chip.toLowerCase());
      return { suits: (has ? list.filter((s) => s.toLowerCase() !== chip.toLowerCase()) : [...list, chip]).join(", ") };
    });

  return (
    <div className="space-y-6">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (canRun && !running) run(["score", "titles", "description", "keywords", "amenities"]);
        }}
        className="glass-card rounded-2xl p-6 space-y-4"
      >
        <div>
          <h3 className={sectionHeading}>Your current listing</h3>
          <p className="text-xs text-gray-500 mt-0.5">Paste what&apos;s on Airbnb now. The more you include, the better the suggestions.</p>
        </div>

        <label className="block">
          <span className="flex items-baseline justify-between">
            <span className={labelClass}>Title</span>
            <span className={`text-xs ${titleLength > TITLE_MAX ? "text-red-700 font-semibold" : "text-gray-500"}`}>
              {titleLength}/{TITLE_MAX}
            </span>
          </span>
          <input value={input.title} onChange={(e) => update({ title: e.target.value })} maxLength={INPUT_LIMITS.title} placeholder="e.g. Cosy 2 bedroom unit close to town" className={inputClass} />
        </label>

        <div className="grid sm:grid-cols-2 gap-4">
          <label className="block">
            <span className={labelClass}>Property type</span>
            <input value={input.propertyType} onChange={(e) => update({ propertyType: e.target.value })} list="listing-property-types" maxLength={INPUT_LIMITS.propertyType} placeholder="e.g. Apartment" className={inputClass} />
            <datalist id="listing-property-types">
              {PROPERTY_TYPES.map((t) => (
                <option key={t} value={t} />
              ))}
            </datalist>
          </label>
          <label className="block">
            <span className={labelClass}>Location</span>
            <input value={input.location} onChange={(e) => update({ location: e.target.value })} maxLength={INPUT_LIMITS.location} placeholder="e.g. Queenstown, New Zealand" className={inputClass} />
          </label>
        </div>

        <div>
          <label className="block">
            <span className={labelClass}>Who it suits</span>
            <input value={input.suits} onChange={(e) => update({ suits: e.target.value })} maxLength={INPUT_LIMITS.suits} placeholder="e.g. families, couples, workers" className={inputClass} />
          </label>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {SUIT_CHIPS.map((chip) => {
              const on = suitsList.some((s) => s.toLowerCase() === chip.toLowerCase());
              return (
                <button
                  key={chip}
                  type="button"
                  onClick={() => toggleSuit(chip)}
                  aria-pressed={on}
                  className={`${smallButton} ${on ? "bg-gray-900 text-white" : "bg-gray-900/8 text-gray-700 hover:bg-gray-900/15"}`}
                >
                  {on && <Check size={11} />} {chip}
                </button>
              );
            })}
          </div>
        </div>

        <label className="block">
          <span className={labelClass}>Amenities</span>
          <textarea value={input.amenities} onChange={(e) => update({ amenities: e.target.value })} rows={3} maxLength={INPUT_LIMITS.amenities} placeholder="e.g. Wifi, kitchen, washing machine, free parking, heat pump" className={`${inputClass} resize-y`} />
        </label>

        <label className="block">
          <span className="flex items-baseline justify-between">
            <span className={labelClass}>Description</span>
            <span className="text-xs text-gray-500">{charCount(input.description)} characters</span>
          </span>
          <textarea value={input.description} onChange={(e) => update({ description: e.target.value })} rows={7} maxLength={INPUT_LIMITS.description} placeholder="Paste your full Airbnb description, including The space, Guest access and Other things to note." className={`${inputClass} resize-y`} />
        </label>

        <div>
          <span className={labelClass}>
            Tone <span className="font-normal text-gray-400">(optional)</span>
          </span>
          <div className="inline-flex rounded-full bg-gray-900/8 p-1" role="radiogroup" aria-label="Tone">
            {TONE_OPTIONS.map((t) => (
              <button
                key={t.label}
                type="button"
                role="radio"
                aria-checked={input.tone === t.id}
                onClick={() => update({ tone: t.id })}
                className={`px-3.5 py-1.5 rounded-full text-xs font-display font-semibold transition-colors ${
                  input.tone === t.id ? "bg-gray-900 text-white" : "text-gray-600 hover:text-gray-900"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 pt-1">
          <button type="submit" disabled={!canRun || running || !canOptimise} className={primaryButton}>
            {running ? <Loader2 size={16} className="animate-spin" /> : <Sparkles size={16} />}
            {running ? "Optimising…" : hasResults ? "Optimise again" : "Optimise listing"}
          </button>
          {!canRun && <span className="text-xs text-gray-500">Paste at least your title or description.</span>}
          <UsageBadge usage={usage.usage} />
          {usage.usage && !canOptimise && canRegenerate && (
            <span className="text-xs text-gray-500">You can still regenerate single sections.</span>
          )}
        </div>
      </form>

      {error && (
        <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 flex items-start gap-2.5 text-sm text-red-800">
          <AlertCircle size={16} className="shrink-0 mt-0.5" /> {error}
        </div>
      )}

      {hasResults && (
        <>
          <ResultCard
            title="Listing score"
            state={sections.score}
            onRegenerate={() => run(["score"])}
            busy={running || !canRegenerate}
            copyText={(d) =>
              `Listing score: ${d.score}/100\n${d.summary}\n\n${d.fixes.map((f, i) => `${i + 1}. ${f.title}: ${f.detail}`).join("\n")}`
            }
            render={(d) => <ScoreView data={d} />}
          />
          <ResultCard
            title="Title options"
            state={sections.titles}
            onRegenerate={() => run(["titles"])}
            busy={running || !canRegenerate}
            copyText={(d) => d.titles.map((t) => t.title).join("\n")}
            render={(d) => (
              <ul className="space-y-2.5">
                {d.titles.map((t) => (
                  <li key={t.title} className="flex items-start gap-3 rounded-xl border border-pink-200 bg-white px-4 py-3">
                    <div className="flex-1 min-w-0">
                      <p className="font-semibold text-gray-900 break-words">{t.title}</p>
                      {t.angle && <p className="text-xs text-gray-500 mt-0.5">{t.angle}</p>}
                    </div>
                    <span className="shrink-0 text-xs text-gray-500 tabular-nums mt-0.5">
                      {t.length}/{TITLE_MAX}
                    </span>
                    <CopyButton text={t.title} label={`Copy "${t.title}"`} iconOnly />
                  </li>
                ))}
              </ul>
            )}
          />
          <ResultCard
            title="Rewritten description"
            state={sections.description}
            onRegenerate={() => run(["description"])}
            busy={running || !canRegenerate}
            copyText={(d) =>
              DESCRIPTION_PARTS.filter((p) => !d[p.key].needsInfo && d[p.key].text)
                .map((p, i) => (i === 0 ? d[p.key].text : `${p.label}\n${d[p.key].text}`))
                .join("\n\n")
            }
            render={(d) => <DescriptionView data={d} />}
          />
          <ResultCard
            title="Search keywords"
            state={sections.keywords}
            onRegenerate={() => run(["keywords"])}
            busy={running || !canRegenerate}
            copyText={(d) => d.keywords.map((k) => k.phrase).join(", ")}
            render={(d) => (
              <>
                <p className="mb-3 flex items-start gap-2 rounded-xl bg-gold-600/50 border border-pink-200 px-3 py-2 text-xs text-gray-700">
                  <Info size={14} className="shrink-0 mt-px" />
                  These are AI estimates of what guests might search for, not data from Airbnb search. Use them as ideas for your title and description.
                </p>
                <ul className="flex flex-wrap gap-2">
                  {d.keywords.map((k) => (
                    <li key={k.phrase} title={k.why} className="rounded-full bg-gray-900/8 border border-gray-900/10 px-3 py-1.5 text-sm text-gray-900">
                      {k.phrase}
                    </li>
                  ))}
                </ul>
              </>
            )}
          />
          <ResultCard
            title="Amenities to check"
            state={sections.amenities}
            onRegenerate={() => run(["amenities"])}
            busy={running || !canRegenerate}
            copyLabel={confirmed.size > 0 ? `Copy ticked (${confirmed.size})` : "Copy all"}
            copyText={(d) =>
              d.amenities
                .filter((a) => confirmed.size === 0 || confirmed.has(a.name))
                .map((a) => a.name)
                .join("\n")
            }
            render={(d) =>
              d.amenities.length === 0 ? (
                <p className="text-sm text-gray-500">Your amenities list already covers the usual ones for this kind of stay.</p>
              ) : (
                <>
                  <p className="mb-3 text-xs text-gray-500">
                    Common for this kind of stay but not in your list. Tick the ones you really have, then add them on Airbnb.
                  </p>
                  <ul className="grid sm:grid-cols-2 gap-2">
                    {d.amenities.map((a) => {
                      const on = confirmed.has(a.name);
                      return (
                        <li key={a.name}>
                          <label className={`flex items-start gap-3 rounded-xl border px-3.5 py-2.5 cursor-pointer transition-colors ${on ? "border-gray-900 bg-white" : "border-pink-200 bg-white hover:bg-navy-800"}`}>
                            <input
                              type="checkbox"
                              checked={on}
                              onChange={() =>
                                setConfirmed((prev) => {
                                  const next = new Set(prev);
                                  if (next.has(a.name)) next.delete(a.name);
                                  else next.add(a.name);
                                  return next;
                                })
                              }
                              className="mt-0.5 h-4 w-4 accent-gray-900"
                            />
                            <span>
                              <span className="block text-sm font-medium text-gray-900">{a.name}</span>
                              {a.why && <span className="block text-xs text-gray-500">{a.why}</span>}
                            </span>
                          </label>
                        </li>
                      );
                    })}
                  </ul>
                </>
              )
            }
          />
        </>
      )}
    </div>
  );
}

function ResultCard<K extends SectionId>({
  title,
  state,
  onRegenerate,
  busy,
  copyText,
  copyLabel = "Copy",
  render,
}: {
  title: string;
  state: SectionState<K>;
  onRegenerate: () => void;
  busy: boolean;
  copyText: (data: SectionResults[K]) => string;
  copyLabel?: string;
  render: (data: SectionResults[K]) => React.ReactNode;
}) {
  const data = state.status === "done" ? state.data : state.status === "loading" ? state.previous : undefined;
  const loading = state.status === "loading";

  return (
    <section className="glass-card rounded-2xl p-6" aria-busy={loading}>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <h3 className={sectionHeading}>{title}</h3>
        <div className="flex items-center gap-2">
          {data && !loading && <CopyButton text={copyText(data)} label={copyLabel} />}
          <button
            type="button"
            onClick={onRegenerate}
            disabled={busy}
            className={`${smallButton} bg-gray-900/8 border border-gray-900/15 text-gray-900 hover:bg-gray-900/15`}
          >
            <RefreshCw size={13} className={loading ? "animate-spin" : ""} /> Regenerate
          </button>
        </div>
      </div>

      {state.status === "error" ? (
        <p className="flex items-start gap-2 text-sm text-red-700">
          <AlertCircle size={16} className="shrink-0 mt-0.5" /> {state.error}
        </p>
      ) : data ? (
        <div className={loading ? "opacity-40 pointer-events-none transition-opacity" : "transition-opacity"}>{render(data)}</div>
      ) : (
        <div className="space-y-2.5" aria-label="Loading">
          <div className="h-4 rounded-full bg-navy-700 animate-pulse w-3/4" />
          <div className="h-4 rounded-full bg-navy-700 animate-pulse w-full" />
          <div className="h-4 rounded-full bg-navy-700 animate-pulse w-5/6" />
        </div>
      )}
    </section>
  );
}

function ScoreView({ data }: { data: SectionResults["score"] }) {
  const tone = data.score >= 75 ? "bg-emerald-600" : data.score >= 50 ? "bg-amber-500" : "bg-red-600";
  return (
    <div>
      <div className="flex items-end gap-4">
        <p className="font-display font-extrabold text-5xl text-gray-900 leading-none tabular-nums">
          {data.score}
          <span className="text-lg font-bold text-gray-400">/100</span>
        </p>
        <div className="flex-1 pb-1.5">
          <div className="h-2.5 rounded-full bg-navy-700 overflow-hidden" role="meter" aria-valuenow={data.score} aria-valuemin={0} aria-valuemax={100} aria-label="Listing score">
            <div className={`h-full rounded-full ${tone}`} style={{ width: `${data.score}%` }} />
          </div>
        </div>
      </div>
      {data.summary && <p className="mt-3 text-sm text-gray-700">{data.summary}</p>}
      <ol className="mt-4 space-y-2.5">
        {data.fixes.map((f, i) => (
          <li key={f.title} className="flex gap-3">
            <span className="shrink-0 w-6 h-6 rounded-full bg-gray-900 text-white text-xs font-bold flex items-center justify-center">{i + 1}</span>
            <div>
              <p className="text-sm font-semibold text-gray-900">{f.title}</p>
              <p className="text-sm text-gray-600">{f.detail}</p>
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}

function DescriptionView({ data }: { data: DescriptionResult }) {
  return (
    <div className="space-y-4">
      {DESCRIPTION_PARTS.map(({ key, label }) => {
        const part = data[key];
        const length = charCount(part.text);
        return (
          <div key={key}>
            <div className="flex items-center justify-between gap-3 mb-1.5">
              <p className="text-xs font-display font-semibold text-gray-500 uppercase tracking-widest">{label}</p>
              <div className="flex items-center gap-2">
                {key === "hook" && !part.needsInfo && (
                  <span className={`text-xs tabular-nums ${length > HOOK_MAX ? "text-red-700 font-semibold" : "text-gray-500"}`}>
                    {length}/{HOOK_MAX}
                  </span>
                )}
                {!part.needsInfo && part.text && <CopyButton text={part.text} label={`Copy ${label}`} iconOnly />}
              </div>
            </div>
            {part.needsInfo ? (
              <p className="rounded-xl border border-dashed border-amber-400 bg-amber-50 px-3.5 py-2.5 text-sm text-amber-900">
                <span className="font-semibold">Add this yourself: </span>
                {part.text || "Nothing in your listing covers this yet."}
              </p>
            ) : (
              <p className="whitespace-pre-line text-sm text-gray-800 leading-relaxed">{part.text}</p>
            )}
          </div>
        );
      })}
    </div>
  );
}

function CopyButton({ text, label, iconOnly }: { text: string; label: string; iconOnly?: boolean }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // Older browsers / blocked clipboard: fall back to a hidden textarea.
      const el = document.createElement("textarea");
      el.value = text;
      el.style.position = "fixed";
      el.style.opacity = "0";
      document.body.appendChild(el);
      el.select();
      document.execCommand("copy");
      el.remove();
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1500);
  };
  return (
    <button
      type="button"
      onClick={copy}
      aria-label={iconOnly ? label : undefined}
      title={iconOnly ? label : undefined}
      className={
        iconOnly
          ? "shrink-0 p-1.5 rounded-full text-gray-500 hover:bg-gold-600 hover:text-gray-900 transition-colors"
          : `${smallButton} bg-gray-900 text-white hover:bg-gray-800`
      }
    >
      {copied ? <Check size={iconOnly ? 15 : 13} /> : <Copy size={iconOnly ? 15 : 13} />}
      {!iconOnly && (copied ? "Copied" : label)}
      <span className="sr-only" aria-live="polite">
        {copied ? "Copied" : ""}
      </span>
    </button>
  );
}
