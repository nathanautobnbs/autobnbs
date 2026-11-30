import HostToolsOverview from "./HostToolsOverview";
import HostToolsProcess from "./HostToolsProcess";
import FoundingMembers from "./FoundingMembers";
import HostToolsPlan from "@/components/pricing/HostToolsPlan";

// The homepage's Host Tools view, section for section in the same slots as
// the Management view (see app/page.tsx).
export default function HostToolsView({ guestRepliesLive }: { guestRepliesLive: boolean }) {
  return (
    <>
      <HostToolsOverview guestRepliesLive={guestRepliesLive} />
      <HostToolsProcess guestRepliesLive={guestRepliesLive} />
      <FoundingMembers guestRepliesLive={guestRepliesLive} />
      <section className="py-24 lg:py-32 bg-navy-900">
        <HostToolsPlan
          guestRepliesLive={guestRepliesLive}
          badge
          showEyebrow
          eyebrow="Host Tools pricing"
          title="One Price. Every Tool."
          intro="For hosts who run their own listing: a flat monthly price with every tool included. No setup fees, cancel anytime."
        />
      </section>
    </>
  );
}
