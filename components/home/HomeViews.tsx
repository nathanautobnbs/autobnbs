"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { PATH_LABELS, type Path } from "@/components/paths/PathBadge";

// The homepage switch between the two paths. Everything between the hero
// and the FAQ comes in two versions, Management and Host Tools; both are
// in the page (so search engines see both) and the switch shows one.
// /?view=host-tools opens on Host Tools, and the hero's "Explore Host
// Tools" button switches over with showHomeView().

const VIEWS: Path[] = ["management", "host-tools"];
const VIEW_EVENT = "autobnbs:home-view";
const FADE_MS = 220;

// Switch the homepage to a view and scroll to the switch.
export function showHomeView(view: Path) {
  window.dispatchEvent(new CustomEvent<Path>(VIEW_EVENT, { detail: view }));
}

export default function HomeViews({
  management,
  hostTools,
}: {
  management: React.ReactNode;
  hostTools: React.ReactNode;
}) {
  // `view` follows the switch straight away; `shown` swaps once the old
  // view has faded out.
  const [view, setView] = useState<Path>("management");
  const [shown, setShown] = useState<Path>("management");
  const [visible, setVisible] = useState(true);
  const shownRef = useRef<Path>("management");
  const fadeTimer = useRef<number>();
  const sectionRef = useRef<HTMLDivElement>(null);
  const tabRefs = useRef<Record<Path, HTMLButtonElement | null>>({ management: null, "host-tools": null });
  const touchX = useRef<number | null>(null);

  const select = useCallback((next: Path, opts: { scroll?: boolean; instant?: boolean } = {}) => {
    setView(next);

    // Keep the address shareable: /?view=host-tools, or plain / for Management.
    const url = new URL(window.location.href);
    if (next === "host-tools") url.searchParams.set("view", next);
    else url.searchParams.delete("view");
    window.history.replaceState(window.history.state, "", url);

    if (next !== shownRef.current) {
      shownRef.current = next;
      window.clearTimeout(fadeTimer.current);
      if (opts.instant) {
        setShown(next);
      } else {
        setVisible(false);
        fadeTimer.current = window.setTimeout(() => {
          setShown(next);
          setVisible(true);
        }, FADE_MS);
      }
    }

    if (opts.scroll) {
      sectionRef.current?.scrollIntoView({ behavior: opts.instant ? "auto" : "smooth", block: "start" });
    }
  }, []);

  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("view") === "host-tools") {
      select("host-tools", { scroll: true, instant: true });
    }
    const onView = (e: Event) => select((e as CustomEvent<Path>).detail, { scroll: true });
    window.addEventListener(VIEW_EVENT, onView);
    return () => {
      window.removeEventListener(VIEW_EVENT, onView);
      window.clearTimeout(fadeTimer.current);
    };
  }, [select]);

  const host = view === "host-tools";

  // Arrow keys move along the switch, as with any set of tabs.
  const onKeyDown = (e: React.KeyboardEvent) => {
    const next =
      e.key === "ArrowRight" || e.key === "End" ? "host-tools" : e.key === "ArrowLeft" || e.key === "Home" ? "management" : null;
    if (!next) return;
    e.preventDefault();
    select(next);
    tabRefs.current[next]?.focus();
  };

  // Swipe left for Host Tools, right for Management.
  const onTouchEnd = (e: React.TouchEvent) => {
    if (touchX.current === null) return;
    const dx = e.changedTouches[0].clientX - touchX.current;
    touchX.current = null;
    if (Math.abs(dx) > 30) select(dx < 0 ? "host-tools" : "management");
  };

  return (
    <div id="paths" ref={sectionRef} className="scroll-mt-16 lg:scroll-mt-20">
      <div className={`px-4 pt-14 lg:pt-20 transition-colors duration-500 ${host ? "bg-host" : "bg-gold-600"}`}>
        <div
          role="tablist"
          aria-label="Choose your path"
          onKeyDown={onKeyDown}
          onTouchStart={(e) => (touchX.current = e.touches[0].clientX)}
          onTouchEnd={onTouchEnd}
          className="relative mx-auto grid w-full max-w-sm grid-cols-2 rounded-full bg-white p-1.5 shadow-lg shadow-gray-900/10 select-none"
        >
          <span
            aria-hidden
            className={`absolute inset-y-1.5 left-1.5 w-[calc(50%-0.375rem)] rounded-full ring-1 ring-gray-900/5 shadow-md shadow-gray-900/10 transition-all duration-300 ease-out ${
              host ? "translate-x-full bg-host" : "translate-x-0 bg-gold-600"
            }`}
          />
          {VIEWS.map((p) => (
            <button
              key={p}
              ref={(el) => {
                tabRefs.current[p] = el;
              }}
              type="button"
              role="tab"
              id={`view-tab-${p}`}
              aria-selected={view === p}
              aria-controls={`view-panel-${p}`}
              tabIndex={view === p ? 0 : -1}
              onClick={() => select(p)}
              className={`relative z-10 rounded-full px-4 py-2.5 font-display font-bold text-sm sm:text-base transition-colors duration-300 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gray-900 ${
                view === p ? "text-gray-900" : "text-gray-600 hover:text-gray-900"
              }`}
            >
              {PATH_LABELS[p].name}
            </button>
          ))}
        </div>
      </div>

      {/* White behind the fade, so the hero image never shows through. */}
      <div className="bg-white">
        <div style={{ opacity: visible ? 1 : 0, transition: `opacity ${FADE_MS}ms ease` }}>
          {VIEWS.map((p) => (
            <div key={p} role="tabpanel" id={`view-panel-${p}`} aria-labelledby={`view-tab-${p}`} hidden={shown !== p}>
              {p === "management" ? management : hostTools}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
