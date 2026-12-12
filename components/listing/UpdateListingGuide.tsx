import Link from "next/link";

// How to paste the Listing Optimiser's new listing into Airbnb. Shown under
// the results in the dashboard and on /help (#update-listing). The names
// match Airbnb's listing editor on airbnb.co.nz (checked 8 November 2026).

const B = ({ children }: { children: React.ReactNode }) => <strong className="font-semibold text-gray-900">{children}</strong>;

const fields = (
  <>
    <B>Listing description</B>, <B>Your property</B>, <B>Guest access</B> and <B>Other details to note</B>
  </>
);

export default function UpdateListingSteps({ inDashboard = false }: { inDashboard?: boolean }) {
  return (
    <div className="space-y-5 text-sm text-gray-600 leading-relaxed">
      <div>
        <h4 className="font-display font-semibold text-gray-900 mb-2">On the Airbnb website</h4>
        <ol className="list-decimal pl-5 space-y-1.5">
          <li>
            Go to <B>airbnb.co.nz</B> and log in. If you see <B>Switch to hosting</B> in the top corner, click it.
          </li>
          <li>
            Click <B>Listings</B>, then click your listing. This opens the <B>Listing editor</B> on the <B>Your space</B>{" "}
            tab.
          </li>
          <li>
            Click <B>Title</B>, replace the text with your new title, then click <B>Save</B>.
          </li>
          <li>
            Click <B>Description</B>. Open each of {fields} in turn, paste the matching section and click <B>Save</B>.
            Leave <B>Interaction with guests</B> as it is, or write it yourself: we don&apos;t write that one.
          </li>
          <li>
            Click <B>Amenities</B>, then <B>Add amenities</B> (or the <B>+</B>). Tick each suggested amenity you have, then
            save.
          </li>
        </ol>
      </div>

      <div>
        <h4 className="font-display font-semibold text-gray-900 mb-2">In the Airbnb app</h4>
        <ol className="list-decimal pl-5 space-y-1.5">
          <li>
            Open the app and tap <B>Switch to hosting</B> in your profile if you&apos;re in travelling mode.
          </li>
          <li>
            Tap <B>Listings</B>, then tap your listing to open the <B>Listing editor</B>.
          </li>
          <li>
            Tap <B>Title</B>, paste your new title and tap <B>Save</B>.
          </li>
          <li>
            Tap <B>Description</B>, then each of {fields}: paste and tap <B>Save</B> each time.
          </li>
          <li>
            Tap <B>Amenities</B>, then <B>+</B> to add the suggested amenities, and save.
          </li>
        </ol>
      </div>

      <div>
        <h4 className="font-display font-semibold text-gray-900 mb-2">Tips</h4>
        <ul className="list-disc pl-5 space-y-1.5">
          <li>
            <B>Fill in the highlighted placeholders first.</B> Anything in [square brackets] is a detail your listing
            didn&apos;t include, so we left a gap rather than guess. Replace it with the real detail, or delete the
            sentence, before you paste. Never paste the brackets.
          </li>
          <li>
            Tick the suggested amenities under <B>Amenities</B>, not just in the description: guests filter searches by
            them.
          </li>
          <li>
            Refresh your photos too:{" "}
            {inDashboard ? (
              <>
                <B>Image Refinery</B> (in the menu) enhances them and suggests an order.
              </>
            ) : (
              <>
                <B>Image Refinery</B> in your <Link href="/dashboard" className="underline text-gray-900">Host Tools dashboard</Link>{" "}
                enhances them and suggests an order.
              </>
            )}{" "}
            Upload them under <B>Photos</B> in the listing editor.
          </li>
          <li>
            The title is limited to 50 characters and the listing description to 500. We keep within both, and the counters
            show where you are if you edit.
          </li>
        </ul>
      </div>

      <p className="rounded-xl bg-gray-900/5 px-4 py-3">
        Changes can take a little while to show in Airbnb search, so don&apos;t worry if guests don&apos;t see the new
        version straight away.
      </p>
    </div>
  );
}
