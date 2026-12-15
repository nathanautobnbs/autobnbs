// Step-by-step guides to the Host Tools dashboard, shown on /help/dashboard
// and read by the help chat (scripts/build-help-knowledge.mjs). Written from
// the dashboard's own labels: when a button or heading is renamed, update
// the guide here and run `npm run help:knowledge`.

export type Guide = {
  id: string; // the anchor on /help/dashboard
  title: string;
  where: string; // how to open it
  intro: string;
  sections: { heading?: string; steps: string[] }[];
};

export const DASHBOARD_GUIDES: Guide[] = [
  {
    id: "overview",
    title: "Overview",
    where: "Sidebar > Overview (the first page after you log in).",
    intro: "What needs you, the week ahead and how each tool is doing.",
    sections: [
      {
        steps: [
          "New accounts see Get started: three steps (add your property, add your Airbnb calendar link, add your cleaner). Each one opens the right page.",
          "Needs attention lists anything to act on, such as a clean with no cleaner or a cleaner who can't make it.",
          "This week shows the next 7 days of check-outs, cleans and check-ins. Choose Cleaning Scheduler on the card to open the full schedule.",
          "The tiles show cleans this week, Walkthrough videos left this month and your next bill.",
          "Recent activity shows the newest bookings, cleans and tool results. Choose See all (or the bell at the top) for the full list.",
          "The Event Finder card shows big events near your property.",
        ],
      },
    ],
  },
  {
    id: "properties",
    title: "Properties",
    where: "Sidebar > Properties.",
    intro: "Your properties, shared by every tool. Add one once and every tool uses it.",
    sections: [
      {
        heading: "Add a property",
        steps: [
          "Choose Add property.",
          "Enter the Property name, Property type, Street address and Suburb or town.",
          "Paste the Airbnb iCal link (see Help > Where do I find my Airbnb iCal link?). This is what turns each check-out into a clean.",
          "Optionally add Notes for cleaner, such as a lockbox code. They're included in every job email to the cleaner.",
          "Save. Your plan covers a set number of properties: to add more, raise the number under Billing.",
        ],
      },
      {
        heading: "A property's page",
        steps: [
          "Choose a property in the list (or pick it in the property switcher at the top) to open its page.",
          "It has Details, Cleaning (default cleaner and upcoming cleans), Income estimate (your Average nightly rate, used by Reports), House info, Photos, Walkthrough videos, Latest optimised listing and Busy dates nearby.",
          "Tools for this property opens any tool already set to that property.",
          "To remove it, use Danger zone > Delete property. This also deletes its synced bookings and cleans. Then lower the number of properties under Billing.",
        ],
      },
      {
        heading: "The property switcher",
        steps: [
          "The box at the top of every page (All properties, or one property's name) chooses which property the tools show. Pick All properties to see everything.",
        ],
      },
    ],
  },
  {
    id: "cleaning",
    title: "Cleaning Scheduler",
    where: "Sidebar > Cleaning Scheduler (the Schedule tab).",
    intro:
      "Every Airbnb check-out becomes a clean automatically, from the property's iCal link. The calendar syncs every hour, and when you open the scheduler.",
    sections: [
      {
        heading: "The week",
        steps: [
          "Each property shows its cleaner, its calendar sync and a column per day with its cleans, check-outs and check-ins.",
          "Use the arrows (or Today) to move between weeks. Sync all checks every calendar now; the arrow icon next to a property syncs just that one.",
          "Each clean is coloured by status: green Confirmed; amber Waiting, Not sent or No response; red No cleaner, Can't make it or Won't finish in time; purple New time suggested (the cleaner can't make it but suggested another time, for example New time suggested: Sat 26, 10am); grey Done or Cancelled.",
          "Needs your attention at the top lists what to act on, with a button such as Send now, Assign a cleaner or Send to backup.",
        ],
      },
      {
        heading: "Set up cleaners",
        steps: [
          "Choose Cleaners, then Add cleaner: their Name, Email and Phone.",
          "Under Your details in the same panel, add your name, email and phone. They're shown to cleaners in job emails, and needed before anything can be sent.",
          "Set each property's default cleaner on the property's page (Cleaning), or in Settings on the property in the scheduler.",
        ],
      },
      {
        heading: "A clean",
        steps: [
          "Choose a clean to open it.",
          "Send to cleaner emails the job. The cleaner confirms or says they can't make it with one tap, and the status updates.",
          "Message opens a chat with the cleaner about this clean. Their replies show here (a red dot means unread).",
          "Edit changes the date, start time, how long, cleaner or note. If it was already sent, a new date or time goes to the cleaner to confirm again, and a new cleaner is sent the job (the old one is told). A booking's clean can't be moved before the guests check out.",
          "Tick Already agreed with the cleaner when you edit, if you've already sorted the new date, time or cleaner with them. It's marked Confirmed straight away and the cleaner is emailed the booking, with nothing for them to press.",
          "Mark as confirmed: if you agreed the clean with your cleaner by phone or chat, choose Mark as confirmed in the clean and it turns green. No email is sent.",
          "Mark done when it's finished, or Cancel this clean.",
        ],
      },
      {
        heading: "When a cleaner can't make it",
        steps: [
          "When a cleaner taps I can't make it, the clean turns red (Can't make it) and you get an alert and an email, with their reason if they gave one.",
          "Cleaners can also suggest another time (a day and start time, plus a note). You then see one alert, for example: tommy can't do Sat 26 Dec, but suggested Sun 27 Dec 10:00 am, with Accept, Send to backup cleaner and Ignore. The same choices are in the clean when you open it.",
          "A clean with a suggested time is purple, labelled New time suggested with the day and time, in the Schedule, the Calendar (Week, Month and Timeline) and the Overview. Tap it to open the clean and accept.",
          "The notification bell and the Activity page show the suggestion with its own buttons: Accept new time, Send to backup and Ignore, so you can answer it there. Tapping the notification itself opens that clean.",
          "The Cleaning Scheduler updates by itself when a cleaner replies (within a minute, or straight away when the notification arrives), so you don't need to reload the page.",
          "Accept moves the clean to the suggested time and marks it Confirmed (the cleaner proposed it), clears the alert, and emails the cleaner \"Booked\" with the new time. If the new time won't finish before the next guests check in, or clashes with another clean, you're warned first.",
          "Send to backup cleaner emails the clean to the property's backup cleaner instead.",
          "Ignore dismisses the suggestion. The clean stays as Can't make it until you arrange someone or move it.",
          "Or move it yourself: open the clean, choose Edit and change the date, time or cleaner. That clears the Can't make it and the alert, and the clean goes to the cleaner to confirm again (or tick Already agreed with the cleaner to confirm it straight away).",
        ],
      },
      {
        heading: "Add a clean by hand",
        steps: [
          "Choose Add clean (or the + in a day).",
          "Pick the Property, Date, Time and Cleaner, and add a note if you like (e.g. Deep clean, including oven and windows).",
          "Choose Send to cleaner, or Save without sending.",
        ],
      },
      {
        heading: "Cleaning settings for a property",
        steps: [
          "Choose Settings on the property.",
          "Set the standard checkout time (when cleans start), the standard check-in time (when they must be done by), how long a clean takes and an optional backup cleaner.",
          "New cleans from Airbnb bookings: Manual (you review and send each one) or Automatic (each new clean is emailed to the default cleaner straight away).",
          "Choose how long the cleaner has to confirm before they're reminded.",
        ],
      },
    ],
  },
  {
    id: "calendar",
    title: "Calendar (stays and cleans)",
    where: "Sidebar > Calendar, or the Calendar tab at the top of the Cleaning Scheduler.",
    intro:
      "A calendar of every stay from your Airbnb calendar, the dates you've blocked, and each clean. Use it to see your upcoming stays at a glance. It has three views: Week, Month and Timeline.",
    sections: [
      {
        heading: "Month (shown first)",
        steps: [
          "Open Calendar in the sidebar (or the Calendar tab in the Cleaning Scheduler). Month is shown first: a normal calendar, Monday to Sunday, one row per week. Today is highlighted pink, and days from the months either side are greyed.",
          "Use the arrows to move to the previous or next month, and Today to come back.",
          "Each guest stay is a bar from the check-in afternoon to the checkout morning, labelled Guest stay and the number of nights. A stay that runs past Sunday carries on in the next week's row. Past stays this month still show.",
          "With All properties selected, each property has its own colour and its name is on the bar. The colour key above the calendar shows which is which. To see one property, pick it in the property switcher at the top.",
          "Dates you've blocked on Airbnb have light grey stripes.",
          "Each clean is a small chip on its day with the time and the cleaner's name, coloured by status: green confirmed, amber waiting, red no cleaner (or can't make it), purple new time suggested, grey done. If there are more stays or cleans on a day than fit, it shows +2 more (or similar); tap it to see them all. Only stays and cleans are counted (blocked dates are the grey stripes, not part of +2 more).",
          "Tap a day to open everything on it: check-outs, cleans, check-ins, guests staying and blocked dates. Tap a clean there to open the usual clean panel, where you can send it, message the cleaner or edit it.",
          "Tap a stay's bar to see its check-in and checkout dates and times, the number of nights, and the clean after it.",
        ],
      },
      {
        heading: "On a phone",
        steps: [
          "Month shows the same calendar with coloured dots instead of bars: a dot in each property's colour for nights with guests, and a small square for cleans in the colour of their status.",
          "Tap a day: its check-outs, cleans, check-ins and blocked dates are listed underneath, like the iPhone Calendar app.",
        ],
      },
      {
        heading: "Week and Timeline",
        steps: [
          "Week shows one week with a row per property: each stay as a bar with its nights, and each clean with its time and cleaner.",
          "Timeline shows the whole month the same way, a row per property, so you can compare properties side by side.",
          "On a phone, Week and Timeline are a list by day.",
        ],
      },
    ],
  },
  {
    id: "listing",
    title: "Listing Optimiser",
    where: "Sidebar > Listing Optimiser.",
    intro: "Rewrites your Airbnb title, description and amenities to rank higher, from the details you give it.",
    sections: [
      {
        steps: [
          "Pick the property in the property switcher.",
          "Under Your current listing, paste at least your Title or Description, and fill in Property type, Location, Who it suits and Amenities (Add more). Choose a Tone: Any, Warm, Luxury or Practical.",
          "Choose Optimise listing.",
          "Your new listing is laid out like Airbnb's listing editor: copy each field into the matching box, or use Copy all. Fill in anything highlighted in [square brackets] first.",
          "Alternatives shows other versions of a section: choose Use this to swap one in. You can regenerate a single section too (it counts as a fifth of an optimisation).",
          "It also shows Top selling points, Amenities to tick in Airbnb, Search phrases worked in and Why we changed it.",
          "Listing history keeps your last 20 optimisations for the property. Choose Open to see one again.",
          "To put it on Airbnb, see Help > How do I update my Airbnb listing with the Listing Optimiser's results?",
          "Your plan includes 50 optimisations a month.",
        ],
      },
    ],
  },
  {
    id: "images",
    title: "Image Refinery",
    where: "Sidebar > Image Refinery.",
    intro: "Enhance your listing photos and get advice on the best cover photo and order. Photos are saved to the property.",
    sections: [
      {
        steps: [
          "Pick the property in the property switcher, then choose Add photos.",
          "The first time, read Before you enhance photos and tick the box: edited photos must still match the real space, as Airbnb requires.",
          "Auto enhance is free and doesn't use AI. AI enhance (one photo) or AI enhance all uses your monthly AI enhances (100 a month). Turn on Tidy up on a photo first to also remove loose, movable clutter (it takes about 2 minutes a photo).",
          "Use Before and the version picker to compare. Full size opens a photo larger.",
          "Photo advice suggests the Best cover photo and a Recommended order. Make cover sets the cover photo.",
          "Clear all deletes every saved photo for the property and their enhanced versions.",
        ],
      },
    ],
  },
  {
    id: "walkthrough",
    title: "Walkthrough Builder",
    where: "Sidebar > Walkthrough Builder.",
    intro: "Turns your listing photos into a short video tour: one clip per room, gliding slowly forward, flowing into the next with a quick dissolve like one drone flythrough.",
    sections: [
      {
        steps: [
          "Pick the property in the property switcher.",
          "Add your photos: one per room, in landscape, with the lights on and no people in them. Put the entrance first and outside last.",
          "Drag the photos (or use the arrows) to set the order the video plays them in.",
          "Under Background music, pick Calm, Warm or Bright, or No music. The tracks are made by us and free to use anywhere.",
          "Choose Generate walkthrough. It takes about 3 to 8 minutes, and we email you when it's ready.",
          "A photo with a person in it is marked Person detected: remove it and try again.",
          "When it's done, choose Download. Regenerate makes a new version (uses 1 video).",
          "Saved walkthroughs lists every video made for the property, newest first. You can delete one.",
          "Your plan includes 3 videos a month.",
        ],
      },
    ],
  },
  {
    id: "events",
    title: "Event Finder",
    where: "Sidebar > Event Finder.",
    intro: "Local events that drive demand near your properties, so you can plan pricing and availability.",
    sections: [
      {
        steps: [
          "Pick a property in the property switcher to search around it, or type an address, suburb or town under Near.",
          "Set the Radius and Dates.",
          "Events lists what's on; Busy dates shows the calendar with High demand days highlighted.",
          "Filter by Category and Est. size (estimated size).",
          "The first search for an area can take up to 15 seconds.",
        ],
      },
    ],
  },
  {
    id: "reports",
    title: "Reports",
    where: "Sidebar > Reports.",
    intro: "How your properties are doing, month by month.",
    sections: [
      {
        steps: [
          "This month so far shows live numbers; Monthly reports below keeps each finished month (saved on the 1st, and emailed if you have Monthly report on in Email settings).",
          "Bookings: Nights booked, Occupancy, Stays and Average stay.",
          "Income: an estimate from your Average nightly rate. Choose Set a nightly rate to add it on the property's page.",
          "Cleaning: Cleans completed, Cleaner confirm rate, Average time to confirm and Problems caught.",
          "Listing and marketing: Photos enhanced, Videos made and Listing optimisations. Time saved estimates the hours the tools saved you (How it's worked out explains it).",
          "Pick a property in the switcher to see just that one.",
        ],
      },
    ],
  },
  {
    id: "newsletter",
    title: "Newsletter",
    where: "Sidebar > Newsletter.",
    intro: "Hosting tips, platform changes and what's new in Host Tools, newest first.",
    sections: [
      {
        steps: [
          "Open Newsletter to read the issues. A red dot in the sidebar means a new one.",
          "Choose Email settings to choose whether you're emailed when a new issue is published.",
        ],
      },
    ],
  },
  {
    id: "billing",
    title: "Billing",
    where: "Sidebar > Billing.",
    intro: "Your Host Tools plan, usage and payment details.",
    sections: [
      {
        steps: [
          "Payment and subscription shows your status, number of properties and monthly total.",
          "Usage this month shows what's left of each monthly limit.",
          "Change number of properties: set the new number and choose Update plan. Adding one is charged straight away; removing one lowers the price from your next billing date.",
          "Update your card changes the card you pay with.",
          "Cancel subscription opens Stripe's secure portal to confirm. You keep access until the end of the month you've paid for.",
          "If your subscription has ended, choose Resubscribe.",
        ],
      },
    ],
  },
  {
    id: "account",
    title: "Account",
    where: "Your initial (top right) > Account, or Account at the bottom of the sidebar.",
    intro: "Your details, email, password, two-step verification, email settings, and deleting your account.",
    sections: [
      {
        steps: [
          "Your details: your Name and Phone (also shown to cleaners in job emails). Save changes.",
          "Email: Change email sends a confirmation link to the new address.",
          "Password: enter your Current password, the New password (at least 10 characters) and confirm it, then Change password.",
          "Two-step verification: Set up two-step verification adds a code from an authenticator app each time you log in.",
          "Delete my account is at the bottom. Cancel your subscription in Billing first.",
        ],
      },
    ],
  },
  {
    id: "email-settings",
    title: "Email settings",
    where: "Account > Email settings (also linked from Newsletter).",
    intro: "Choose which emails you get. Changes save straight away.",
    sections: [
      {
        steps: [
          "You can turn these off: Cleaner confirmed, Routine cleaning schedule updates, Walkthrough video ready, Monthly report, Newsletter, and Welcome and tips.",
          "Always sent: payments and billing, security, your account, a cleaner who declined or didn't respond, cancellations, urgent (no cleaner booked), undeliverable emails, and messages that need you.",
        ],
      },
    ],
  },
];
