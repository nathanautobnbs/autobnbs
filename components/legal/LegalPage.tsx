import Link from "next/link";
import AnimatedSection from "@/components/ui/AnimatedSection";
import { COMPANY, LEGAL_LAST_UPDATED, LEGAL_LINKS, formatLegalDate } from "@/lib/legal";

// The shared layout for /terms, /privacy and /refunds: the site's gold page
// header, then a readable column of numbered sections.
export default function LegalPage({
  eyebrow,
  title,
  intro,
  lastUpdated = LEGAL_LAST_UPDATED,
  current,
  children,
}: {
  eyebrow: string;
  title: string;
  intro: React.ReactNode;
  lastUpdated?: string;
  // This page's href, so the "Related" list can leave it out.
  current: string;
  children: React.ReactNode;
}) {
  return (
    <div className="bg-white">
      <div className="relative pt-32 pb-16 overflow-hidden bg-gold-600">
        <div className="relative max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 text-center">
          <AnimatedSection>
            <span className="inline-block text-gray-700 font-display font-semibold text-sm uppercase tracking-widest mb-4">
              {eyebrow}
            </span>
            <h1 className="font-display font-extrabold text-4xl sm:text-5xl text-gray-900 mb-5 tracking-tight">{title}</h1>
            <p className="text-gray-600 text-lg leading-relaxed">{intro}</p>
            <p className="text-gray-700 text-sm font-medium mt-6">
              Last updated: <time dateTime={lastUpdated}>{formatLegalDate(lastUpdated)}</time>
            </p>
          </AnimatedSection>
        </div>
      </div>

      <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-16 pb-24">
        <article className="flex flex-col gap-10 text-gray-600 text-base leading-relaxed">{children}</article>

        <div className="glass-card rounded-2xl p-7 mt-14">
          <h2 className="font-display font-bold text-gray-900 text-lg mb-2">Questions?</h2>
          <p className="text-gray-500 text-sm leading-relaxed">
            Email us at{" "}
            <a href={`mailto:${COMPANY.email}`} className="font-medium text-gray-900 underline">
              {COMPANY.email}
            </a>
            . {COMPANY.legalName}, NZ company number {COMPANY.companyNumber}, NZBN {COMPANY.nzbn}, {COMPANY.location}.
          </p>
          <p className="text-gray-500 text-sm mt-4">
            Related:{" "}
            {LEGAL_LINKS.filter((l) => l.href !== current).map((l, i) => (
              <span key={l.href}>
                {i > 0 && " · "}
                <Link href={l.href} className="font-medium text-gray-900 underline">
                  {l.label}
                </Link>
              </span>
            ))}
          </p>
        </div>
      </div>
    </div>
  );
}

export function Section({ id, title, children }: { id?: string; title: string; children: React.ReactNode }) {
  return (
    <section id={id} className="scroll-mt-28">
      <h2 className="font-display font-bold text-gray-900 text-2xl mb-4 tracking-tight">{title}</h2>
      <div className="flex flex-col gap-4">{children}</div>
    </section>
  );
}

export function List({ children }: { children: React.ReactNode }) {
  return <ul className="list-disc pl-5 flex flex-col gap-2 marker:text-gray-400">{children}</ul>;
}

export function Strong({ children }: { children: React.ReactNode }) {
  return <strong className="font-semibold text-gray-900">{children}</strong>;
}

export function TextLink({ href, children }: { href: string; children: React.ReactNode }) {
  const className = "font-medium text-gray-900 underline";
  return href.startsWith("/") ? (
    <Link href={href} className={className}>
      {children}
    </Link>
  ) : (
    <a href={href} className={className} target={href.startsWith("http") ? "_blank" : undefined} rel="noopener noreferrer">
      {children}
    </a>
  );
}
