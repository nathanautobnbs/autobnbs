import { HelpCircle } from "lucide-react";

// "Where do I find my Airbnb iCal link?": a banner in the Cleaning
// Scheduler, or (compact) a small fold-out under an iCal link field.
export function ICalHelp({ compact = false }: { compact?: boolean }) {
  const steps = (
    <ol className="list-decimal pl-4 space-y-1">
      <li>On Airbnb (desktop), go to <strong>Listings</strong> and open the listing.</li>
      <li>
        Open the <strong>Availability</strong> settings and choose <strong>Connect calendars</strong> (under calendar
        sync).
      </li>
      <li>
        Copy the <strong>Airbnb calendar link</strong> it gives you. It ends in <code>.ics</code>, e.g.{" "}
        <code className="break-all">https://www.airbnb.co.nz/calendar/ical/12345678.ics?s=…</code>
      </li>
    </ol>
  );
  const note = (
    <p className="text-xs text-gray-600">
      We check it every hour and keep your cleans up to date. Treat it like a password: anyone with the link can see
      your booked dates.
    </p>
  );

  if (compact) {
    return (
      <details className="group mt-2">
        <summary className="inline-flex items-center gap-1.5 cursor-pointer list-none text-xs font-semibold text-gray-700 hover:text-gray-900 [&::-webkit-details-marker]:hidden">
          <HelpCircle size={14} className="shrink-0" />
          Where do I find my iCal link?
        </summary>
        <div className="mt-2 rounded-xl border border-gray-200 bg-gray-50 px-4 py-3 text-sm text-gray-700 space-y-2">
          {steps}
          {note}
        </div>
      </details>
    );
  }

  return (
    <details className="group rounded-2xl bg-gold-600 border border-pink-200 px-6 py-4">
      <summary className="flex items-center gap-3 cursor-pointer list-none text-sm font-semibold text-gray-900">
        <HelpCircle size={18} className="shrink-0" />
        Where do I find my Airbnb iCal link?
        <span className="ml-auto text-xs font-normal text-gray-600 group-open:hidden">Show</span>
        <span className="ml-auto text-xs font-normal text-gray-600 hidden group-open:inline">Hide</span>
      </summary>
      <div className="mt-3 pl-[30px] text-sm text-gray-700 space-y-2">
        {steps}
        <p className="text-xs text-gray-600">Paste it into the property below.</p>
        {note}
      </div>
    </details>
  );
}
