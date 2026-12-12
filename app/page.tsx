import type { Metadata } from "next";
import Hero from "@/components/home/Hero";
import { guestRepliesAvailable } from "@/lib/guest-replies/availability";
import ServicesOverview from "@/components/home/ServicesOverview";
import HowItWorksHome from "@/components/home/HowItWorksHome";
import Testimonials from "@/components/home/Testimonials";
import HomePricing from "@/components/home/HomePricing";
import HomeFAQ from "@/components/home/HomeFAQ";
import HomeCTA from "@/components/home/HomeCTA";
import PathComparison from "@/components/paths/PathComparison";
import HomeViews from "@/components/home/HomeViews";
import HostToolsView from "@/components/home/host-view/HostToolsView";

export const metadata: Metadata = {
  title: { absolute: "AutoBNBs: Airbnb Management & Host Tools" },
  description:
    "New to Airbnb? AutoBNBs sets up and manages your property for you, with no upfront fees. Already hosting? Host Tools automates cleaning, drafts guest replies and upgrades listings while you stay in control.",
  alternates: {
    canonical: 'https://www.autobnbs.com',
  },
  openGraph: {
    title: "AutoBNBs: Airbnb Management & Host Tools",
    description:
      "New to Airbnb? AutoBNBs sets up and manages your property for you, with no upfront fees. Already hosting? Host Tools automates cleaning, drafts guest replies and upgrades listings while you stay in control.",
    url: 'https://www.autobnbs.com',
    images: [{ url: '/logoman.png' }],
  },
};

// Re-rendered every 10 minutes, so AI Guest Replies' "Coming soon" state
// follows the Hospitable API (lib/guest-replies/availability.ts).
export const revalidate = 600;

export default async function Home() {
  const guestRepliesLive = await guestRepliesAvailable();
  return (
    <>
      <Hero guestRepliesLive={guestRepliesLive} />
      {/* Everything down to the FAQ switches between the two paths. */}
      <HomeViews
        management={
          <>
            <ServicesOverview />
            <HowItWorksHome />
            <Testimonials />
            <HomePricing />
            <PathComparison />
          </>
        }
        hostTools={<HostToolsView guestRepliesLive={guestRepliesLive} />}
      />
      <HomeFAQ />
      <HomeCTA />
    </>
  );
}
