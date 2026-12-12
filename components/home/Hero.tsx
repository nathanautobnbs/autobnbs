"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, Check, KeyRound, SlidersHorizontal, type LucideIcon } from "lucide-react";
import { FromPrice } from "@/components/pricing/FoundingOffer";
import PathBadge, { PATH_LABELS, type Path } from "@/components/paths/PathBadge";

export default function Hero({ guestRepliesLive }: { guestRepliesLive: boolean }) {
  const [imageOpacity, setImageOpacity] = useState(1);

  useEffect(() => {
    const onScroll = () => {
      const heroEl = document.getElementById("hero-section");
      if (!heroEl) return;
      const heroHeight = heroEl.offsetHeight;
      const opacity = Math.max(0, 1 - window.scrollY / (heroHeight * 0.65));
      setImageOpacity(opacity);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <>
      {/* Fixed hero background — beach house image with #FFDEF0 tint */}
      <div
        className="fixed inset-0 -z-10"
        style={{
          opacity: imageOpacity,
          transition: "opacity 0.05s linear",
          pointerEvents: "none",
        }}
      >
        <div
          className="absolute inset-0 bg-cover bg-center bg-no-repeat"
          style={{
            backgroundImage:
              "url('https://images.unsplash.com/photo-1512917774080-9991f1c4c750?auto=format&fit=crop&w=1920&q=80')",
          }}
        />
        {/* #FFDEF0 tint — multiply layer for pink tone */}
        <div
          className="absolute inset-0"
          style={{ background: "rgba(255, 222, 240, 0.70)", mixBlendMode: "multiply" }}
        />
        {/* Darkening layer so white text stays readable */}
        <div
          className="absolute inset-0"
          style={{ background: "rgba(255, 222, 240, 0.25)" }}
        />
      </div>

      {/* Solid #FFDEF0 fallback — shows as image fades */}
      <div className="fixed inset-0 -z-20 bg-gold-400" style={{ pointerEvents: "none" }} />

      {/* Hero section */}
      <section
        id="hero-section"
        className="relative min-h-screen flex items-center overflow-hidden"
        style={{ background: "transparent" }}
      >
        <div className="relative w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-28 pb-24 lg:pt-32 lg:pb-28">
          <div className="max-w-4xl mx-auto text-center mb-10 lg:mb-12">
            <p className="text-white font-display font-semibold text-sm uppercase tracking-widest mb-6"
               style={{ textShadow: "0 1px 4px rgba(0,0,0,0.3)" }}>
              For every Airbnb host
            </p>
            <h1 className="font-display font-extrabold text-4xl sm:text-6xl xl:text-7xl text-white leading-[1.06] tracking-tight mb-6"
                style={{ textShadow: "0 2px 8px rgba(0,0,0,0.25)" }}>
              Hosting, made easy.
              <br />
              Whichever way you host.
            </h1>
            <p className="text-white text-lg sm:text-xl leading-relaxed max-w-2xl mx-auto"
               style={{ textShadow: "0 1px 4px rgba(0,0,0,0.25)" }}>
              Starting out? We&apos;ll set up your Airbnb and run it for you. Already hosting? Keep the keys and let our
              tools take the busywork.
            </p>
          </div>

          {/* The two paths. The cards stretch to the same height, with the
              buttons pinned to the bottom so they line up. */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5 lg:gap-6 max-w-5xl mx-auto text-left">
            <PathCard
              path="management"
              icon={KeyRound}
              title="We'll manage it for you"
              body="Just got a property, or never listed before? We set it up and run it end to end, on commission."
              howItWorks="Book a free property audit and we'll show you what your place could earn. If it's a fit, we set up and optimise your Airbnb listing, set your pricing, and take care of every guest message, booking, check-in and clean. You sit back and get paid. We only take a commission when you earn."
              points={["Listing, pricing, guests and cleaning handled", "No upfront fees, no lock-in", "Paid only when you earn"]}
              cta={{ href: "/contact?interest=management", label: "See What Your Property Can Earn" }}
              secondary={{ href: "/services", label: "How management works" }}
            />
            <PathCard
              path="host-tools"
              icon={SlidersHorizontal}
              title="Automate it, stay in control"
              body="Your listing works. Keep running it your way, and hand the repetitive jobs to Host Tools."
              howItWorks={
                guestRepliesLive
                  ? "Sign up, add your property and link your Airbnb calendar. Our AI drafts replies to everyday guest questions and flags anything that needs you (automatic sending coming soon). Cleaners are booked around every check-out, and AI upgrades your listing, photos and video. You stay in full control."
                  : "Sign up, add your property and link your Airbnb calendar. Cleaners are booked around every check-out, and AI upgrades your listing, photos and video. You stay in full control."
              }
              points={[
                "Cleaners booked around every check-out",
                guestRepliesLive ? "AI-drafted replies to guest questions" : "AI listing and photo upgrades",
                "A sharper listing, photos and video tour",
              ]}
              cta={{ href: "/host-tools", label: "Explore Host Tools" }}
              secondary={{ href: "/pricing#host-tools", label: <>Pricing from <FromPrice /></> }}
            />
          </div>
        </div>

        {/* Fade into white below */}
        <div className="absolute bottom-0 left-0 right-0 h-32 bg-gradient-to-t from-white to-transparent pointer-events-none" />
      </section>
    </>
  );
}

function PathCard({
  path,
  icon: Icon,
  title,
  body,
  howItWorks,
  points,
  cta,
  secondary,
}: {
  path: Path;
  icon: LucideIcon;
  title: string;
  body: string;
  // A short "How it works:" paragraph, under the description.
  howItWorks: string;
  points: string[];
  cta: { href: string; label: string };
  secondary: { href: string; label: React.ReactNode };
}) {
  // Management: the light brand pink. Host Tools: the same pink, deeper.
  // Both take dark text and a dark button.
  const host = path === "host-tools";
  return (
    <div
      className={`group relative rounded-3xl px-7 sm:px-8 py-5 sm:py-6 flex flex-col shadow-2xl transition-transform duration-300 hover:-translate-y-1 ${
        host ? "bg-host text-gray-900 shadow-gray-900/20" : "bg-gold-600 text-gray-900 shadow-gray-900/15"
      }`}
    >
      {/* Same type as the "Owner Stories" section label, a step larger. */}
      <h2 className="text-center mb-2 font-display font-semibold text-base sm:text-lg uppercase tracking-widest leading-none text-gray-900">
        {PATH_LABELS[path].name}
      </h2>
      <div className="flex items-center justify-between gap-3 mb-3">
        <PathBadge path={path} on={host ? "host" : "management"} />
        <span
          className="w-10 h-10 rounded-2xl flex items-center justify-center bg-white"
        >
          <Icon size={19} className="text-gray-900" />
        </span>
      </div>
      <h3 className="font-display font-bold text-xl sm:text-2xl tracking-tight leading-tight mb-1.5">{title}</h3>
      <p className="text-sm sm:text-base leading-relaxed mb-2 text-gray-700">{body}</p>
      <p className="text-xs sm:text-sm leading-normal mb-3 text-gray-700">
        <strong className="font-semibold text-gray-900">How it works:</strong> {howItWorks}
      </p>
      <ul className="space-y-1.5 mb-4">
        {points.map((p) => (
          <li key={p} className="flex items-start gap-2.5 text-sm">
            <Check size={16} className="shrink-0 mt-0.5 text-gray-900" />
            <span className="text-gray-800">{p}</span>
          </li>
        ))}
      </ul>
      <div className="mt-auto flex flex-col">
        <Link
          href={cta.href}
          className="inline-flex items-center justify-center gap-2 text-center font-display font-bold text-[13px] sm:text-base px-4 sm:px-6 py-3.5 rounded-full whitespace-nowrap md:whitespace-normal lg:whitespace-nowrap transition-all duration-200 hover:scale-[1.02] bg-gray-900 text-white hover:bg-gray-800"
        >
          {cta.label}
          <ArrowRight size={17} className="group-hover:translate-x-0.5 transition-transform" />
        </Link>
        <Link
          href={secondary.href}
          className="mt-1 min-h-11 flex items-center justify-center text-center text-sm font-medium underline-offset-4 hover:underline text-gray-700"
        >
          {secondary.label}
        </Link>
      </div>
    </div>
  );
}
