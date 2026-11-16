"use client";

import { Fragment, useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowRight,
  BookOpen,
  Check,
  ChevronDown,
  Copy,
  Info,
  Loader2,
  PencilLine,
  RefreshCw,
  Sparkles,
  Star,
} from "lucide-react";
import UpdateListingSteps from "@/components/listing/UpdateListingGuide";
import { BUSY_MESSAGE, fetchWithBusyRetry, type BusyInfo } from "@/lib/ai/busy";
import { listingDraftRepository } from "@/lib/listing/draftRepository";
import { charCount } from "@/lib/listing/text";
import { groupSelected, isAmenity } from "@/lib/listing/amenities";
import {
  EMPTY_LISTING_INPUT,
  FIELD_LABELS,
  FIELD_MAX,
  INPUT_LIMITS,
  LISTING_FIELDS,
  PLACEHOLDER_PATTERN,
  TITLE_MAX,
  cleanAmenities,
  hasPlaceholder,
  type CurrentListing,
  type FieldResult,
  type ListingField,
  type ListingInput,
  type ReviewResult,
  type SellingPointsResult,
  type SectionId,
  type SectionOutcome,
  type SectionResults,
  type Tone,
} from "@/lib/listing/types";
import { inputClass, labelClass, primaryButton, sectionHeading, smallButton } from "../cleaning/ui";
import UsageBadge, { useUsage } from "../usage/UsageBadge";
import { LISTING_SECTIONS_PER_OPTIMISATION } from "@/lib/billing/usageLimits";
import AmenityPicker from "./AmenityPicker";
import { PROPERTY_TYPES } from "@/lib/listing/propertyTypes";
import { listingVersions, versionTitle, type ListingResults, type ListingVersion } from "@/lib/listing/versionRepository";
import { listingLocation, propertyLabel } from "@/lib/properties/labels";
import type { SchedulerProperty } from "@/lib/cleaning/types";
import { formatDateTime } from "@/lib/cleaning/dates";
import { usePropertySelection } from "../PropertyContext";
import { ChooseProperty } from "../PropertySwitcher";

// How long typing has to pause before the draft is saved to the account.
const SAVE_DELAY_MS = 800;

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
  sellingPoints: { status: "idle" },
  titles: { status: "idle" },
  summary: { status: "idle" },
  theSpace: { status: "idle" },
  guestAccess: { status: "idle" },
  otherThings: { status: "idle" },
  review: { status: "idle" },
};

const dataOf = <K extends SectionId>(s: SectionState<K>): SectionResults[K] | undefined =>
  s.status === "done" ? s.data : s.status === "loading" ? s.previous : undefined;

const fieldText = (s: SectionState<ListingField>) => (dataOf(s) as FieldResult | undefined)?.text ?? "";

// The tool saves drafts and results per property, so with "All
// properties" selected it asks which one first.
export default function ListingOptimiser({ onAddProperty }: { onAddProperty?: () => void }) {
  const { selected } = usePropertySelection();
  if (!selected) return <ChooseProperty tool="Listing Optimiser" onAddProperty={onAddProperty} />;
  return <PropertyListingOptimiser key={selected.id} property={selected} />;
}

// The finished sections, for saving a version.
function resultsOf(sections: AllSections): ListingResults {
  const out: ListingResults = {};
  for (const id of Object.keys(sections) as SectionId[]) {
    const s = sections[id];
    if (s.status === "done") (out as Record<string, unknown>)[id] = s.data;
  }
  return out;
}

const sectionsFrom = (results: ListingResults): AllSections =>
  Object.fromEntries(
    (Object.keys(IDLE) as SectionId[]).map((id) => [id, results[id] ? { status: "done", data: results[id] } : { status: "idle" }])
  ) as AllSections;

// Blank type and location come from the property.
const withPropertyDefaults = (input: ListingInput, property: SchedulerProperty): ListingInput => ({
  ...input,
  propertyType: input.propertyType || property.propertyType,
  location: input.location || listingLocation(property),
});

function PropertyListingOptimiser({ property }: { property: SchedulerProperty }) {
  const propertyId = property.id;
  const [input, setInput] = useState<ListingInput>(() => withPropertyDefaults(EMPTY_LISTING_INPUT, property));
  const [sections, setSections] = useState<AllSections>(IDLE);
  const [error, setError] = useState<string | null>(null);
  // Which title option is the main one (the host can swap in an alternative).
  const [titleChoice, setTitleChoiceState] = useState(0);
  // Saved optimisations, newest first, and the one on screen.
  const [history, setHistory] = useState<ListingVersion[]>([]);
  const [versionId, setVersionId] = useState<string | null>(null);
  // What to do with the results once they settle: save a new version
  // (after a full optimisation) or update the one on screen.
  const persist = useRef<"none" | "create" | "update">("none");
  const runInput = useRef<ListingInput>(input);
  const setTitleChoice = (i: number) => {
    setTitleChoiceState(i);
    persist.current = "update";
  };
  // The review scored an earlier version of the listing.
  const [reviewStale, setReviewStale] = useState(false);
  // Monthly limit, counted by the server: a full optimisation is 1, a
  // regenerated section is a fifth.
  const usage = useUsage("listing");
  const left = usage.usage?.remaining ?? Infinity;
  // Rounded to dodge floating point (0.2 + 0.2 + …).
  const canOptimise = left >= 1 - 1e-9;
  const canRegenerate = left >= 1 / LISTING_SECTIONS_PER_OPTIMISATION - 1e-9;

  // The draft saved to the account, and whether there are edits not yet saved.
  const unsaved = useRef<ListingInput | null>(null);
  const edited = useRef(false);

  // Restore the property's last draft (unless the host has already started
  // typing) and its latest optimised listing.
  useEffect(() => {
    listingDraftRepository
      .load(propertyId)
      .then((draft) => {
        if (draft && !edited.current) setInput(withPropertyDefaults(draft, property));
      })
      .catch(() => {
        // Not fatal: the form just starts empty.
      });
    listingVersions
      .list(propertyId)
      .then((versions) => {
        setHistory(versions);
        const latest = versions[0];
        if (latest) {
          setSections((s) => (Object.values(s).some((x) => x.status !== "idle") ? s : sectionsFrom(latest.results)));
          setTitleChoiceState(latest.titleChoice);
          setVersionId(latest.id);
        }
      })
      .catch(() => {
        // The history just stays empty.
      });
    // Once per property (the component is keyed by it).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [propertyId]);

  // Save shortly after typing pauses, and straight away when leaving the tool.
  useEffect(() => {
    if (!unsaved.current) return;
    const timer = window.setTimeout(() => {
      const draft = unsaved.current;
      unsaved.current = null;
      if (draft) listingDraftRepository.save(propertyId, draft).catch(() => {});
    }, SAVE_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [input, propertyId]);
  useEffect(
    () => () => {
      if (unsaved.current) listingDraftRepository.save(propertyId, unsaved.current).catch(() => {});
    },
    [propertyId]
  );

  // Saves the results to the property's history once they settle.
  useEffect(() => {
    if (persist.current === "none" || Object.values(sections).some((s) => s.status === "loading")) return;
    const results = resultsOf(sections);
    if (Object.keys(results).length === 0) return;
    const mode = persist.current;
    persist.current = "none";
    if (mode === "create" || !versionId) {
      listingVersions
        .create(propertyId, runInput.current, results, titleChoice)
        .then((v) => {
          setVersionId(v.id);
          setHistory((h) => [v, ...h].slice(0, 20));
        })
        .catch((err) => setError(err instanceof Error ? err.message : "Couldn't save the new listing."));
    } else {
      const now = new Date().toISOString();
      setHistory((h) => h.map((v) => (v.id === versionId ? { ...v, results, titleChoice, updatedAt: now } : v)));
      listingVersions.update(versionId, { results, titleChoice }).catch(() => {});
    }
  }, [sections, titleChoice, versionId, propertyId]);

  // Shows a saved version: its listing, and what was entered for it.
  const openVersion = (v: ListingVersion) => {
    persist.current = "none";
    setSections(sectionsFrom(v.results));
    setTitleChoiceState(v.titleChoice);
    setVersionId(v.id);
    setReviewStale(false);
    setError(null);
    update(v.input);
  };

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

  const titleOptions = dataOf(sections.titles)?.titles ?? [];
  const mainTitle = titleOptions[Math.min(titleChoice, titleOptions.length - 1)]?.title ?? "";
  const current: CurrentListing = {
    title: mainTitle,
    ...(Object.fromEntries(LISTING_FIELDS.map((f) => [f, fieldText(sections[f])])) as Record<ListingField, string>),
  };

  // Set while the AI service is busy and a request is waiting to retry.
  const [busy, setBusy] = useState<BusyInfo | null>(null);

  // One request to the optimiser; a busy service is retried with
  // "Busy, retrying…" showing (lib/ai/busy.ts).
  const request = async (body: unknown) => {
    const res = await fetchWithBusyRetry(
      () =>
        fetch("/api/listing/optimise", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }),
      setBusy
    );
    const json = await res.json().catch(() => null);
    if (!res.ok) {
      throw new Error(
        json?.code === "ai_busy" ? "The AI service is still busy. Please try again in a minute." : json?.error || `Something went wrong (${res.status}).`
      );
    }
    return json.results as Partial<Record<SectionId, SectionOutcome<SectionId>>>;
  };

  // No section: a full optimisation. Otherwise regenerate just that one.
  // `retryOf` is the new listing to use when a section the server said was
  // busy is tried again on its own.
  const run = async (section?: SectionId, retryOf?: { current: CurrentListing; attempt: number }) => {
    const ids: SectionId[] = section ? [section] : ["sellingPoints", "titles", ...LISTING_FIELDS, "review"];
    setError(null);
    // A full optimisation is saved as a new version with what was entered.
    if (!section) runInput.current = input;
    setSections((prev) => {
      const next = { ...prev };
      for (const id of ids) {
        const s = prev[id];
        // Keep showing the old result (dimmed) while a section regenerates.
        next[id] = { status: "loading", previous: s.status === "done" ? s.data : undefined } as never;
      }
      return next;
    });

    try {
      const results = await request(
        section
          ? { input, section, current: retryOf?.current ?? current, previousPoints: dataOf(sections.sellingPoints)?.points ?? [] }
          : { input, propertyId }
      );
      // Sections the server couldn't do because the AI was busy stay
      // loading and are tried again on their own below.
      const busyIds = ids.filter((id) => {
        const r = results[id];
        return r && !r.ok && r.busy && (retryOf?.attempt ?? 0) < 2;
      });
      setSections((prev) => {
        const next = { ...prev };
        for (const id of ids) {
          const r = results[id];
          if (r?.ok) next[id] = { status: "done", data: r.data } as never;
          else if (busyIds.includes(id)) continue;
          else {
            // A failed regenerate keeps the version the host already had.
            const s = prev[id];
            next[id] = (section && s.status === "loading" && s.previous
              ? { status: "done", data: s.previous }
              : { status: "error", error: r?.error ?? "No result." }) as never;
          }
        }
        return next;
      });
      if (section && !results[section]?.ok && !busyIds.includes(section)) {
        setError(results[section]?.ok === false ? results[section].error : "That section couldn't be regenerated. Try again.");
      }
      if (!section || section === "titles") setTitleChoiceState(0);
      if (!section || section === "review") setReviewStale(false);
      else if (results[section]?.ok) setReviewStale(true);
      // A retried section belongs to the version the full run is creating.
      if (ids.some((id) => results[id]?.ok)) persist.current = section ? (persist.current === "create" ? "create" : "update") : "create";

      if (busyIds.length > 0) {
        // The new listing as it now stands, for a retried review.
        const data = <K extends SectionId>(id: K) => {
          const r = results[id];
          return r?.ok ? (r.data as SectionResults[K]) : undefined;
        };
        const now: CurrentListing = {
          title: data("titles")?.titles[0]?.title ?? current.title,
          ...(Object.fromEntries(
            LISTING_FIELDS.map((f) => [f, data(f)?.text ?? (retryOf?.current ?? current)[f]])
          ) as Record<ListingField, string>),
        };
        const wait = 20;
        setBusy({ attempt: (retryOf?.attempt ?? 0) + 1, retryInSeconds: wait });
        await new Promise((r) => setTimeout(r, wait * 1000));
        setBusy(null);
        for (const id of busyIds) await run(id, { current: now, attempt: (retryOf?.attempt ?? 0) + 1 });
      }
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

  const regenBusy = running || !canRegenerate;

  return (
    <div className="space-y-6">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (canRun && !running) run();
        }}
        className="glass-card rounded-2xl p-6 space-y-4"
      >
        <div>
          <h3 className={sectionHeading}>Your current listing</h3>
          <p className="text-xs text-gray-500 mt-0.5">
            For <strong className="text-gray-700">{propertyLabel(property)}</strong>. Paste what&apos;s on Airbnb now. The
            more you include, the better the new listing.
          </p>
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

        <AmenityPicker
          selected={input.amenities}
          onAdd={(name) => update((prev) => ({ amenities: cleanAmenities([...prev.amenities, name]) }))}
          onRemove={(name) => update((prev) => ({ amenities: prev.amenities.filter((a) => a !== name) }))}
        />

        <label className="block">
          <span className="flex items-baseline justify-between">
            <span className={labelClass}>Description</span>
            <span className="text-xs text-gray-500">{charCount(input.description)} characters</span>
          </span>
          <textarea value={input.description} onChange={(e) => update({ description: e.target.value })} rows={7} maxLength={INPUT_LIMITS.description} placeholder="Paste your full Airbnb description, including Your property, Guest access and Other details to note." className={`${inputClass} resize-y`} />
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
            {busy ? BUSY_MESSAGE : running ? "Writing your new listing…" : hasResults ? "Optimise again" : "Optimise listing"}
          </button>
          {busy && (
            <span role="status" className="text-xs text-amber-800">
              The AI service is busy. Trying again in {busy.retryInSeconds}s, nothing&apos;s lost.
            </span>
          )}
          {!canRun && <span className="text-xs text-gray-500">Paste at least your title or description.</span>}
          <UsageBadge usage={usage.usage} />
          {usage.usage && !canOptimise && canRegenerate && (
            <span className="text-xs text-gray-500">You can still regenerate single sections.</span>
          )}
        </div>
      </form>

      {error && (
        <div role="alert" className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 flex items-start gap-2.5 text-sm text-red-800">
          <AlertCircle size={16} className="shrink-0 mt-0.5" /> {error}
        </div>
      )}

      {hasResults && (
        <>
          <SellingPoints state={sections.sellingPoints} onRegenerate={() => run("sellingPoints")} busy={regenBusy} />
          <NewListing
            sections={sections}
            current={current}
            titleChoice={titleChoice}
            onChooseTitle={setTitleChoice}
            amenities={input.amenities}
            onRegenerate={run}
            regenBusy={regenBusy}
            running={running}
          />
          <WhyWeChangedIt state={sections.review} stale={reviewStale} onRegenerate={() => run("review")} busy={regenBusy} />
          <UpdateGuide />
        </>
      )}

      {history.length > 0 && (
        <ListingHistory history={history} currentId={versionId} onOpen={openVersion} disabled={running} />
      )}
    </div>
  );
}

// ---------- History ----------

function ListingHistory({
  history,
  currentId,
  onOpen,
  disabled,
}: {
  history: ListingVersion[];
  currentId: string | null;
  onOpen: (v: ListingVersion) => void;
  disabled: boolean;
}) {
  return (
    <section className="glass-card rounded-2xl p-6">
      <h3 className={sectionHeading}>Listing history</h3>
      <p className="text-xs text-gray-500 mt-0.5">Every optimisation for this property, newest first (the last 20).</p>
      <ul className="mt-4 divide-y divide-pink-100">
        {history.map((v) => {
          const current = v.id === currentId;
          const score = v.results.review?.newScore;
          return (
            <li key={v.id} className="py-3 flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4">
              <div className="flex-1 min-w-0">
                <p className="text-sm font-semibold text-gray-900 break-words">{versionTitle(v) || "Untitled"}</p>
                <p className="text-xs text-gray-500 mt-0.5">
                  {formatDateTime(v.createdAt)}
                  {typeof score === "number" && ` · Score ${score}/100`}
                </p>
              </div>
              {current ? (
                <span className="self-start sm:self-auto text-xs font-display font-semibold text-gray-500 px-3 py-1.5">Showing</span>
              ) : (
                <button
                  type="button"
                  onClick={() => onOpen(v)}
                  disabled={disabled}
                  className={`${smallButton} self-start sm:self-auto bg-gray-900/8 border border-gray-900/15 text-gray-900 hover:bg-gray-900/15`}
                >
                  Open
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

// ---------- The new listing ----------

function NewListing({
  sections,
  current,
  titleChoice,
  onChooseTitle,
  amenities,
  onRegenerate,
  regenBusy,
  running,
}: {
  sections: AllSections;
  current: CurrentListing;
  titleChoice: number;
  onChooseTitle: (i: number) => void;
  amenities: string[];
  onRegenerate: (section: SectionId) => void;
  regenBusy: boolean;
  running: boolean;
}) {
  const grouped = groupSelected(amenities);
  const custom = amenities.filter((a) => !isAmenity(a));
  const amenitiesText = [
    ...grouped.map(({ group, names }) => `${group.label}: ${names.join(", ")}`),
    ...(custom.length ? [`Not in Airbnb's list (mention in your description): ${custom.join(", ")}`] : []),
  ].join("\n");
  const ready = !!current.title && LISTING_FIELDS.every((f) => current[f]);
  const placeholders = [current.title, ...LISTING_FIELDS.map((f) => current[f])].some(hasPlaceholder);
  const copyAll = [
    `Title\n${current.title}`,
    ...LISTING_FIELDS.filter((f) => current[f]).map((f) => `${FIELD_LABELS[f]}\n${current[f]}`),
    ...(amenitiesText ? [`Amenities to tick\n${amenitiesText}`] : []),
  ].join("\n\n");

  return (
    <section className="glass-card rounded-2xl p-6 space-y-5" aria-busy={running}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className={sectionHeading}>Your new listing</h3>
          <p className="text-xs text-gray-500 mt-0.5">Laid out like Airbnb&apos;s listing editor. Copy each field into the matching box.</p>
        </div>
        {ready && !running && <CopyButton text={copyAll} label="Copy all" />}
      </div>

      {ready && placeholders && (
        <p role="note" className="flex items-start gap-2 rounded-xl bg-amber-50 border border-amber-300 px-3.5 py-2.5 text-sm text-amber-900">
          <PencilLine size={16} className="shrink-0 mt-0.5" />
          <span>
            <span className="font-semibold">Fill in the highlighted bits before pasting.</span> They&apos;re details your listing
            didn&apos;t include, so we left a gap instead of guessing.
          </span>
        </p>
      )}

      <FieldCard
        label="Title"
        state={sections.titles}
        onRegenerate={() => onRegenerate("titles")}
        busy={regenBusy}
        copyText={current.title}
        counter={{ length: charCount(current.title), max: TITLE_MAX }}
        render={(d) => (
          <>
            <p className="text-lg font-semibold text-gray-900 break-words">{current.title}</p>
            {d.titles.length > 1 && (
              <div className="mt-3">
                <p className="text-xs text-gray-500 mb-1.5">Alternatives</p>
                <ul className="space-y-1.5">
                  {d.titles.map((t, i) =>
                    i === Math.min(titleChoice, d.titles.length - 1) ? null : (
                      <li key={t.title} className="flex items-center gap-2 rounded-xl border border-pink-200 bg-white px-3.5 py-2">
                        <div className="flex-1 min-w-0">
                          <p className="text-sm text-gray-900 break-words">{t.title}</p>
                          {t.angle && <p className="text-xs text-gray-500">{t.angle}</p>}
                        </div>
                        <span className="shrink-0 text-xs text-gray-500 tabular-nums">
                          {t.length}/{TITLE_MAX}
                        </span>
                        <button
                          type="button"
                          onClick={() => onChooseTitle(i)}
                          className={`${smallButton} bg-gray-900/8 text-gray-900 hover:bg-gray-900/15`}
                        >
                          Use this
                        </button>
                        <CopyButton text={t.title} label={`Copy "${t.title}"`} iconOnly />
                      </li>
                    )
                  )}
                </ul>
              </div>
            )}
          </>
        )}
      />

      {LISTING_FIELDS.map((f) => (
        <FieldCard
          key={f}
          label={FIELD_LABELS[f]}
          state={sections[f]}
          onRegenerate={() => onRegenerate(f)}
          busy={regenBusy}
          copyText={current[f]}
          counter={{ length: charCount(current[f]), max: FIELD_MAX[f] }}
          render={(d) => (
            <p className="whitespace-pre-line text-sm text-gray-800 leading-relaxed">
              <Highlighted text={(d as FieldResult).text} />
            </p>
          )}
        />
      ))}

      <div className="rounded-2xl border border-pink-200 bg-white/70 p-4">
        <div className="flex items-center justify-between gap-3 mb-2">
          <p className="text-xs font-display font-semibold text-gray-500 uppercase tracking-widest">Amenities to tick in Airbnb</p>
          {amenitiesText && <CopyButton text={amenitiesText} label="Copy amenities" iconOnly />}
        </div>
        {amenities.length === 0 ? (
          <p className="text-sm text-gray-500">Add your amenities in the form above and they&apos;ll show here, grouped the way Airbnb lists them.</p>
        ) : (
          <div className="space-y-2.5">
            {grouped.map(({ group, names }) => (
              <div key={group.id}>
                <p className="text-xs text-gray-500 mb-1">{group.label}</p>
                <ul className="flex flex-wrap gap-1.5">
                  {names.map((n) => (
                    <li key={n} className="inline-flex items-center gap-1 rounded-full bg-gray-900 text-white px-2.5 py-1 text-xs font-semibold">
                      <Check size={11} /> {n}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
            {custom.length > 0 && (
              <p className="text-xs text-gray-600">
                <span className="font-semibold">Not in Airbnb&apos;s list:</span> {custom.join(", ")}. Mention these in your description instead.
              </p>
            )}
          </div>
        )}
      </div>
    </section>
  );
}

function FieldCard<K extends SectionId>({
  label,
  state,
  onRegenerate,
  busy,
  copyText,
  counter,
  render,
  icon,
  idleText,
}: {
  label: string;
  state: SectionState<K>;
  onRegenerate: () => void;
  busy: boolean;
  copyText: string;
  counter?: { length: number; max: number };
  render: (data: SectionResults[K]) => React.ReactNode;
  icon?: React.ReactNode;
  idleText?: string;
}) {
  const data = dataOf(state);
  const loading = state.status === "loading";
  return (
    <div className="rounded-2xl border border-pink-200 bg-white/70 p-4" aria-busy={loading}>
      <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
        <p className="flex items-center gap-1.5 text-xs font-display font-semibold text-gray-500 uppercase tracking-widest">
          {icon}
          {label}
        </p>
        <div className="flex items-center gap-1.5">
          {counter && data && (
            <span className={`text-xs tabular-nums ${counter.length > counter.max ? "text-red-700 font-semibold" : "text-gray-500"}`}>
              {counter.length.toLocaleString("en-NZ")}/{counter.max.toLocaleString("en-NZ")}
            </span>
          )}
          {data && !loading && copyText && <CopyButton text={copyText} label={`Copy ${label.toLowerCase()}`} iconOnly />}
          <button
            type="button"
            onClick={onRegenerate}
            disabled={busy}
            aria-label={`Regenerate ${label.toLowerCase()}`}
            title={`Regenerate ${label.toLowerCase()}`}
            className="shrink-0 p-1.5 rounded-full text-gray-500 hover:bg-gold-600 hover:text-gray-900 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <RefreshCw size={15} className={loading ? "animate-spin" : ""} />
          </button>
        </div>
      </div>
      {state.status === "error" ? (
        <p className="flex items-start gap-2 text-sm text-red-700">
          <AlertCircle size={16} className="shrink-0 mt-0.5" /> {state.error}
        </p>
      ) : data ? (
        <div className={loading ? "opacity-40 pointer-events-none transition-opacity" : "transition-opacity"}>{render(data)}</div>
      ) : state.status === "idle" && idleText ? (
        <p className="text-sm text-gray-500">{idleText}</p>
      ) : (
        <div className="space-y-2" aria-label="Loading">
          <div className="h-3.5 rounded-full bg-navy-700 animate-pulse w-3/4" />
          <div className="h-3.5 rounded-full bg-navy-700 animate-pulse w-5/6" />
        </div>
      )}
    </div>
  );
}

// ---------- Top selling points ----------

function SellingPoints({
  state,
  onRegenerate,
  busy,
}: {
  state: SectionState<"sellingPoints">;
  onRegenerate: () => void;
  busy: boolean;
}) {
  const points = (dataOf(state) as SellingPointsResult | undefined)?.points ?? [];
  return (
    <section className="glass-card rounded-2xl p-6">
      <FieldCard
        label="Top selling points"
        icon={<Star size={13} className="text-gold-500" />}
        state={state}
        onRegenerate={onRegenerate}
        busy={busy}
        copyText={points.map((p) => `- ${p}`).join("\n")}
        idleText="This saved version was made before selling points. Regenerate to get them."
        render={(d) => (
          <>
            <ul className="space-y-1.5">
              {d.points.map((p) => (
                <li key={p} className="flex items-start gap-2 text-sm text-gray-900">
                  <Check size={15} className="shrink-0 mt-0.5 text-emerald-700" />
                  <span>{p}</span>
                </li>
              ))}
            </ul>
            <p className="text-xs text-gray-500 mt-3">
              Only from the details you gave. Lead with these in your photos, title and first line.
            </p>
          </>
        )}
      />
    </section>
  );
}

// ---------- How to update your Airbnb listing ----------

function UpdateGuide() {
  return (
    <details className="group glass-card rounded-2xl">
      <summary className="flex items-center justify-between gap-3 p-6 cursor-pointer list-none [&::-webkit-details-marker]:hidden">
        <span className="flex items-center gap-2">
          <BookOpen size={18} className="text-gray-700 shrink-0" />
          <span className={sectionHeading}>How to update your Airbnb listing</span>
        </span>
        <ChevronDown size={18} className="shrink-0 text-gray-500 transition-transform group-open:rotate-180" />
      </summary>
      <div className="px-6 pb-6 -mt-2">
        <UpdateListingSteps inDashboard />
        <p className="text-xs text-gray-500 mt-4">
          Also on the{" "}
          <a href="/help#update-listing" className="underline text-gray-900">
            Help page
          </a>
          .
        </p>
      </div>
    </details>
  );
}

// Text with its [placeholders] highlighted.
function Highlighted({ text }: { text: string }) {
  const parts = text.split(new RegExp(`(${PLACEHOLDER_PATTERN.source})`, "g"));
  return (
    <>
      {parts.map((part, i) =>
        i % 2 === 1 ? (
          <mark key={i} className="rounded px-1 bg-amber-200 text-amber-950 font-medium">
            {part}
          </mark>
        ) : (
          <Fragment key={i}>{part}</Fragment>
        )
      )}
    </>
  );
}

// ---------- Why we changed it ----------

function WhyWeChangedIt({
  state,
  stale,
  onRegenerate,
  busy,
}: {
  state: SectionState<"review">;
  stale: boolean;
  onRegenerate: () => void;
  busy: boolean;
}) {
  const [open, setOpen] = useState(false);
  const data = dataOf(state);
  const loading = state.status === "loading";

  return (
    <section className="glass-card rounded-2xl" aria-busy={loading}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="w-full flex flex-wrap items-center justify-between gap-3 px-6 py-4 text-left"
      >
        <span className={sectionHeading}>Why we changed it</span>
        <span className="flex items-center gap-3">
          {data ? (
            <span className="flex items-center gap-1.5 text-sm font-semibold tabular-nums text-gray-700">
              <span className="text-gray-500">{data.oldScore}</span>
              <ArrowRight size={14} className="text-gray-400" />
              <span className="text-emerald-700">{data.newScore}</span>
              <span className="text-gray-400 font-normal">/100</span>
            </span>
          ) : loading ? (
            <Loader2 size={15} className="animate-spin text-gray-400" />
          ) : null}
          <ChevronDown size={18} className={`text-gray-500 transition-transform ${open ? "rotate-180" : ""}`} />
        </span>
      </button>

      {open && (
        <div className="px-6 pb-6 -mt-1">
          {state.status === "error" ? (
            <div className="flex flex-wrap items-center gap-3">
              <p className="flex items-start gap-2 text-sm text-red-700">
                <AlertCircle size={16} className="shrink-0 mt-0.5" /> {state.error}
              </p>
              <RescoreButton onClick={onRegenerate} busy={busy} loading={loading} />
            </div>
          ) : data ? (
            <div className={loading ? "opacity-40 pointer-events-none" : ""}>
              <ReviewView data={data} />
              <div className="mt-4 flex flex-wrap items-center gap-3">
                {stale && (
                  <p className="flex items-center gap-1.5 text-xs text-gray-500">
                    <Info size={13} /> Scored before your latest regenerate.
                  </p>
                )}
                <RescoreButton onClick={onRegenerate} busy={busy} loading={loading} />
              </div>
            </div>
          ) : (
            <div className="space-y-2" aria-label="Loading">
              <div className="h-3.5 rounded-full bg-navy-700 animate-pulse w-3/4" />
              <div className="h-3.5 rounded-full bg-navy-700 animate-pulse w-5/6" />
            </div>
          )}
        </div>
      )}
    </section>
  );
}

function RescoreButton({ onClick, busy, loading }: { onClick: () => void; busy: boolean; loading: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={busy}
      className={`${smallButton} bg-gray-900/8 border border-gray-900/15 text-gray-900 hover:bg-gray-900/15`}
    >
      <RefreshCw size={13} className={loading ? "animate-spin" : ""} /> Rescore
    </button>
  );
}

function ScoreMeter({ label, score, muted }: { label: string; score: number; muted?: boolean }) {
  const tone = muted ? "bg-gray-400" : score >= 75 ? "bg-emerald-600" : score >= 50 ? "bg-amber-500" : "bg-red-600";
  return (
    <div>
      <div className="flex items-baseline justify-between mb-1">
        <span className="text-xs font-display font-semibold text-gray-500 uppercase tracking-widest">{label}</span>
        <span className="font-display font-extrabold text-2xl text-gray-900 tabular-nums leading-none">
          {score}
          <span className="text-sm font-bold text-gray-400">/100</span>
        </span>
      </div>
      <div className="h-2 rounded-full bg-navy-700 overflow-hidden" role="meter" aria-valuenow={score} aria-valuemin={0} aria-valuemax={100} aria-label={`${label} score`}>
        <div className={`h-full rounded-full ${tone}`} style={{ width: `${score}%` }} />
      </div>
    </div>
  );
}

function ReviewView({ data }: { data: ReviewResult }) {
  return (
    <div>
      <div className="grid sm:grid-cols-2 gap-4">
        <ScoreMeter label="Your listing" score={data.oldScore} muted />
        <ScoreMeter label="New listing" score={data.newScore} />
      </div>
      {data.summary && <p className="mt-4 text-sm text-gray-700">{data.summary}</p>}
      <ol className="mt-4 space-y-2.5">
        {data.changes.map((c, i) => (
          <li key={c.title} className="flex gap-3">
            <span className="shrink-0 w-6 h-6 rounded-full bg-gray-900 text-white text-xs font-bold flex items-center justify-center">{i + 1}</span>
            <div>
              <p className="text-sm font-semibold text-gray-900">{c.title}</p>
              <p className="text-sm text-gray-600">{c.detail}</p>
            </div>
          </li>
        ))}
      </ol>
      {data.keywords.length > 0 && (
        <div className="mt-5">
          <p className="text-xs font-display font-semibold text-gray-500 uppercase tracking-widest mb-1.5">Search phrases worked in</p>
          <ul className="flex flex-wrap gap-1.5">
            {data.keywords.map((k) => (
              <li key={k} className="rounded-full bg-gray-900/8 border border-gray-900/10 px-2.5 py-1 text-xs text-gray-800">
                {k}
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-gray-500">AI estimates of what guests search for, not Airbnb search data.</p>
        </div>
      )}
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
