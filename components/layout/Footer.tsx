import Link from "next/link";
import { ArrowRight, Mail, MapPin, Newspaper, Phone } from "lucide-react";
import { COMPANY, LEGAL_LINKS } from "@/lib/legal";

const footerLinks = {
  Company: [
    { label: "Home", href: "/" },
    { label: "Management", href: "/services" },
    { label: "Host Tools", href: "/host-tools" },
    { label: "Pricing", href: "/pricing" },
    { label: "How It Works", href: "/how-it-works" },
    { label: "About", href: "/about" },
  ],
  "Get Started": [
    { label: "See What Your Property Can Earn", href: "/contact?interest=management" },
    { label: "Contact Us", href: "/contact" },
    { label: "Help", href: "/help" },
  ],
  Legal: [...LEGAL_LINKS],
};

export default function Footer() {
  return (
    <footer className="bg-navy-950">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-12">
          {/* Brand */}
          <div className="lg:col-span-2">
            <Link href="/" className="inline-flex items-center gap-2 min-h-11 mb-4 lg:mb-5">
              <div className="w-8 h-8 rounded-lg bg-white/20 flex items-center justify-center">
                <span className="text-white font-display font-black text-sm">A</span>
              </div>
              <span className="font-display font-bold text-white text-xl tracking-tight">
                AutoBNBs
              </span>
            </Link>
            <p className="text-stone-300 text-sm leading-relaxed max-w-sm mb-6">
              New to Airbnb? We&apos;ll set up and manage your property for you. Already hosting?
              Host Tools takes the busywork while you stay in control.
            </p>
            <div className="flex flex-col lg:gap-3">
              <a
                href="mailto:contact@autobnbs.com"
                className="flex items-center gap-2.5 min-h-11 lg:min-h-0 self-start text-stone-300 hover:text-white transition-colors text-sm"
              >
                <Mail size={15} className="text-stone-400 shrink-0" />
                contact@autobnbs.com
              </a>
              <a
                href="tel:+64223682143"
                className="flex items-center gap-2.5 min-h-11 lg:min-h-0 self-start text-stone-300 hover:text-white transition-colors text-sm"
              >
                <Phone size={15} className="text-stone-400 shrink-0" />
                022 368 2143
              </a>
              <span className="flex items-center gap-2.5 min-h-11 lg:min-h-0 text-stone-300 text-sm">
                <MapPin size={15} className="text-stone-400 shrink-0" />
                {COMPANY.location}
              </span>
            </div>
          </div>

          {/* Links */}
          {Object.entries(footerLinks).map(([title, links]) => (
            <div key={title}>
              <h3 className="font-display font-semibold text-white text-sm mb-2 lg:mb-5 uppercase tracking-wider">
                {title}
              </h3>
              <ul className="flex flex-col lg:gap-3">
                {links.map((link) => (
                  <li key={link.label}>
                    <Link
                      href={link.href}
                      className="inline-flex items-center min-h-11 min-w-11 lg:min-h-0 lg:min-w-0 text-stone-300 hover:text-white transition-colors text-sm"
                    >
                      {link.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        {/* Newsletter (website-only: the archive at /newsletter) */}
        <div className="mt-14">
          <Link
            href="/newsletter"
            className="group inline-flex min-h-11 items-center gap-2.5 rounded-full border border-white/15 bg-white/5 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-white/10"
          >
            <Newspaper size={16} className="text-stone-300" aria-hidden />
            Read our newsletter
            <ArrowRight size={15} className="text-stone-300 transition-transform group-hover:translate-x-0.5" aria-hidden />
          </Link>
          <p className="mt-2 text-xs text-stone-400">Hosting tips, platform changes and AutoBNBs news.</p>
        </div>

        {/* Bottom bar */}
        <div className="mt-14 pt-6 border-t border-white/10 flex flex-col sm:flex-row items-center justify-between gap-4">
          <p className="text-stone-400 text-xs">
            © {new Date().getFullYear()} AutoBNBs Ltd. All rights reserved.
          </p>
        </div>
      </div>
    </footer>
  );
}
