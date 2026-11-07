import type { HouseInfo, HouseInfoTextField } from "./types";

export type HouseInfoSection = {
  title: string;
  time?: "checkInTime" | "checkOutTime";
  fields: { key: HouseInfoTextField; label: string; placeholder: string; rows?: number }[];
};

// The guide, in the order a guest needs it.
export const HOUSE_INFO_SECTIONS: HouseInfoSection[] = [
  {
    title: "Wifi",
    fields: [
      { key: "wifiName", label: "Network name", placeholder: "e.g. BeachBach", rows: 1 },
      { key: "wifiPassword", label: "Password", placeholder: "e.g. kiwi-sunset-24", rows: 1 },
    ],
  },
  {
    title: "Check-in",
    time: "checkInTime",
    fields: [{ key: "checkInSteps", label: "Steps", placeholder: "e.g. Lockbox by the front door, code 4821. Lights are on the left as you walk in." }],
  },
  {
    title: "Check-out",
    time: "checkOutTime",
    fields: [{ key: "checkOutSteps", label: "Steps", placeholder: "e.g. Load the dishwasher, leave towels in the bathroom, keys back in the lockbox." }],
  },
  { title: "Parking", fields: [{ key: "parking", label: "Parking", placeholder: "e.g. One car in the driveway; free street parking after 6pm." }] },
  { title: "House rules", fields: [{ key: "houseRules", label: "House rules", placeholder: "e.g. No smoking, no pets, no parties. Quiet after 10pm." }] },
  {
    title: "Appliances and heating",
    fields: [{ key: "appliances", label: "Appliances and heating", placeholder: "e.g. Heat pump remote is in the TV unit drawer. Washing machine is in the garage." }],
  },
  {
    title: "Rubbish and recycling",
    fields: [{ key: "rubbish", label: "Rubbish and recycling", placeholder: "e.g. Red bin for rubbish, yellow for recycling. Bins go out Tuesday night." }],
  },
  {
    title: "Emergency contacts",
    fields: [{ key: "emergencyContacts", label: "Emergency contacts", placeholder: "e.g. Emergencies: 111. Host: 021 123 4567. Nearest after-hours medical: …" }],
  },
  {
    title: "Local recommendations",
    fields: [{ key: "localTips", label: "Local recommendations", placeholder: "e.g. Best coffee: … Supermarket: … Favourite walk: …" }],
  },
  { title: "Other notes", fields: [{ key: "otherNotes", label: "Other notes", placeholder: "Anything else the AI should know." }] },
];

export const sectionFilled = (info: HouseInfo, s: HouseInfoSection) =>
  (s.time !== undefined && info[s.time] !== "") || s.fields.some((f) => info[f.key].trim() !== "");

export function houseInfoCompleteness(info: HouseInfo): { filled: number; total: number } {
  return { filled: HOUSE_INFO_SECTIONS.filter((s) => sectionFilled(info, s)).length, total: HOUSE_INFO_SECTIONS.length };
}

// Fewer than half the sections filled: the AI will pass most questions
// back to the host.
export const isMostlyEmpty = ({ filled, total }: { filled: number; total: number }) => filled < total / 2;
