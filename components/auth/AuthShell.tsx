import AnimatedSection from "@/components/ui/AnimatedSection";

// The log-in and password pages: the site's gold header band with a
// single centred card under it.
export default function AuthShell({
  eyebrow,
  title,
  intro,
  children,
}: {
  eyebrow: string;
  title: string;
  intro: string;
  children: React.ReactNode;
}) {
  return (
    <div className="bg-white">
      <div className="relative pt-32 pb-16 overflow-hidden bg-gold-600">
        <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 text-center">
          <AnimatedSection>
            <span className="inline-block text-gray-700 font-display font-semibold text-sm uppercase tracking-widest mb-4">
              {eyebrow}
            </span>
            <h1 className="font-display font-extrabold text-4xl sm:text-5xl text-gray-900 mb-4 tracking-tight">{title}</h1>
            <p className="text-gray-600 text-lg max-w-xl mx-auto leading-relaxed">{intro}</p>
          </AnimatedSection>
        </div>
      </div>
      <div className="max-w-md mx-auto px-4 sm:px-6 py-14 pb-24">
        <AnimatedSection delay={100}>{children}</AnimatedSection>
      </div>
    </div>
  );
}
