"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, Check, KeyRound, SlidersHorizontal, type LucideIcon } from "lucide-react";
import { FromPrice } from "@/components/pricing/FoundingOffer";

export default function Hero() {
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
          <div className="max-w-4xl mb-10 lg:mb-12">
            <p className="text-white font-display font-semibold text-sm uppercase tracking-widest mb-6"
               style={{ textShadow: "0 1px 4px rgba(0,0,0,0.3)" }}>
              For every Airbnb host
            </p>
            <h1 className="font-display font-extrabold text-5xl sm:text-6xl xl:text-7xl text-white leading-[1.04] tracking-tight mb-6"
                style={{ textShadow: "0 2px 8px rgba(0,0,0,0.25)" }}>
              Hosting, made easy.
              <br />
              Whichever way you host.
            </h1>
            <p className="text-white text-lg sm:text-xl leading-relaxed max-w-2xl"
               style={{ textShadow: "0 1px 4px rgba(0,0,0,0.25)" }}>
              Starting out? We&apos;ll set up your Airbnb and run it for you. Already hosting? Keep the keys and let our
              tools take the busywork.
            </p>
          </div>

          {/* The two paths */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 lg:gap-6 max-w-5xl">
            <PathCard
              tone="light"
              icon={KeyRound}
              tag="New to Airbnb"
              title="We'll manage it for you"
              body="Just got a property, or never listed before? We set it up and run it end to end, on commission."
              points={["Listing, pricing, guests and cleaning handled", "No upfront fees, no lock-in", "Paid only when you earn"]}
              cta={{ href: "/contact", label: "See What Your Property Can Earn" }}
              secondary={{ href: "/services", label: "How management works" }}
            />
            <PathCard
              tone="dark"
              icon={SlidersHorizontal}
              tag="Already hosting"
              title="Automate it, stay in control"
              body="Your listing works. Keep running it your way, and hand the repetitive jobs to Host Tools."
              points={["Cleaners booked around every check-out", "AI replies to everyday guest questions", "A sharper listing, photos and video tour"]}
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
  tone,
  icon: Icon,
  tag,
  title,
  body,
  points,
  cta,
  secondary,
}: {
  tone: "light" | "dark";
  icon: LucideIcon;
  tag: string;
  title: string;
  body: string;
  points: string[];
  cta: { href: string; label: string };
  secondary: { href: string; label: React.ReactNode };
}) {
  const dark = tone === "dark";
  return (
    <div
      className={`group relative rounded-3xl p-7 sm:p-8 flex flex-col shadow-2xl transition-transform duration-300 hover:-translate-y-1 ${
        dark ? "bg-gray-900 text-white shadow-gray-900/30" : "bg-white/95 backdrop-blur text-gray-900 shadow-gray-900/15"
      }`}
    >
      <div className="flex items-center justify-between gap-3 mb-6">
        <span
          className={`inline-flex items-center rounded-full px-3 py-1 text-xs font-display font-bold uppercase tracking-wider ${
            dark ? "bg-gold-600 text-gray-900" : "bg-gray-900 text-white"
          }`}
        >
          {tag}
        </span>
        <span
          className={`w-11 h-11 rounded-2xl flex items-center justify-center ${dark ? "bg-white/10" : "bg-gold-600"}`}
        >
          <Icon size={20} className={dark ? "text-gold-600" : "text-gray-900"} />
        </span>
      </div>
      <h2 className="font-display font-extrabold text-2xl sm:text-3xl tracking-tight leading-tight mb-3">{title}</h2>
      <p className={`text-sm sm:text-base leading-relaxed mb-6 ${dark ? "text-white/75" : "text-gray-600"}`}>{body}</p>
      <ul className="space-y-2.5 mb-8 flex-1">
        {points.map((p) => (
          <li key={p} className="flex items-start gap-2.5 text-sm">
            <Check size={16} className={`shrink-0 mt-0.5 ${dark ? "text-gold-600" : "text-gray-900"}`} />
            <span className={dark ? "text-white/90" : "text-gray-700"}>{p}</span>
          </li>
        ))}
      </ul>
      <Link
        href={cta.href}
        className={`inline-flex items-center justify-center gap-2 font-display font-bold text-sm sm:text-base px-6 py-3.5 rounded-full transition-all duration-200 hover:scale-[1.02] ${
          dark ? "bg-gold-600 text-gray-900 hover:bg-white" : "bg-gray-900 text-white hover:bg-gray-800"
        }`}
      >
        {cta.label}
        <ArrowRight size={17} className="group-hover:translate-x-0.5 transition-transform" />
      </Link>
      <Link
        href={secondary.href}
        className={`mt-3 text-center text-sm font-medium underline-offset-4 hover:underline ${dark ? "text-white/70" : "text-gray-500"}`}
      >
        {secondary.label}
      </Link>
    </div>
  );
}
