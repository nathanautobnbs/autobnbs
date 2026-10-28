import type { Metadata } from "next";
import Hero from "@/components/home/Hero";
import ServicesOverview from "@/components/home/ServicesOverview";
import HowItWorksHome from "@/components/home/HowItWorksHome";
import Testimonials from "@/components/home/Testimonials";
import HomePricing from "@/components/home/HomePricing";
import HomeFAQ from "@/components/home/HomeFAQ";
import HomeCTA from "@/components/home/HomeCTA";
import HomeHostTools from "@/components/home/HomeHostTools";
import PathComparison from "@/components/paths/PathComparison";
import HomeViews from "@/components/home/HomeViews";
import HostToolsView from "@/components/home/host-view/HostToolsView";

export const metadata: Metadata = {
  title: { absolute: "AutoBNBs: Airbnb Management & Host Tools" },
  description:
    "New to Airbnb? AutoBNBs sets up and manages your property for you, with no upfront fees. Already hosting? Host Tools automates cleaning, guest replies and listing upgrades while you stay in control.",
  alternates: {
    canonical: 'https://autobnbs.com',
  },
  openGraph: {
    title: "AutoBNBs: Airbnb Management & Host Tools",
    description:
      "New to Airbnb? AutoBNBs sets up and manages your property for you, with no upfront fees. Already hosting? Host Tools automates cleaning, guest replies and listing upgrades while you stay in control.",
    url: 'https://autobnbs.com',
    images: [{ url: '/logoman.png' }],
  },
};

export default function Home() {
  return (
    <>
      <Hero />
      {/* Everything down to the FAQ switches between the two paths. */}
      <HomeViews
        management={
          <>
            <ServicesOverview />
            <HowItWorksHome />
            <Testimonials />
            <HomePricing />
            <HomeHostTools />
            <PathComparison />
          </>
        }
        hostTools={<HostToolsView />}
      />
      <HomeFAQ />
      <HomeCTA />
    </>
  );
}
