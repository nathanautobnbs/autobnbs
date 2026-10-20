// Airbnb's amenity names, grouped the way Airbnb's amenity editor groups
// them, for the Listing Optimiser's checklist. Names match Airbnb's own
// wording so the host can tick the same items there. Each amenity is in
// one group only; Airbnb's most-used ones are pulled up into Essentials.
// `common` shows straight away; `more` sits behind "Show more".

export type AmenityGroup = { id: string; label: string; common: string[]; more: string[] };

export const AMENITY_GROUPS: AmenityGroup[] = [
  {
    id: "essentials",
    label: "Essentials",
    common: ["Wifi", "Kitchen", "Washer", "Dryer", "Air conditioning", "Heating", "TV", "Dedicated workspace", "Essentials"],
    more: ["Hair dryer", "Iron"],
  },
  {
    id: "bathroom",
    label: "Bathroom",
    common: ["Hot water", "Shampoo", "Body soap", "Bathtub"],
    more: ["Conditioner", "Shower gel", "Cleaning products", "Bidet", "Outdoor shower"],
  },
  {
    id: "bedroom",
    label: "Bedroom & laundry",
    common: ["Bed linens", "Extra pillows and blankets", "Hangers", "Room-darkening shades"],
    more: ["Clothing storage", "Drying rack for clothing", "Safe", "Mosquito net"],
  },
  {
    id: "kitchen",
    label: "Kitchen & dining",
    common: ["Refrigerator", "Microwave", "Cooking basics", "Dishes and silverware", "Stove", "Oven", "Dishwasher", "Coffee maker"],
    more: [
      "Hot water kettle",
      "Toaster",
      "Freezer",
      "Dining table",
      "Wine glasses",
      "Coffee",
      "Baking sheet",
      "Blender",
      "Barbecue utensils",
      "Rice maker",
      "Mini fridge",
      "Bread maker",
    ],
  },
  {
    id: "heating",
    label: "Heating & cooling",
    common: ["Indoor fireplace", "Ceiling fan", "Portable fans"],
    more: ["Central heating", "Radiant heating", "Split type ductless system", "Portable heater"],
  },
  {
    id: "entertainment",
    label: "Entertainment",
    common: ["Sound system", "Books and reading material", "Board games", "Game console"],
    more: ["Exercise equipment", "Ping pong table", "Pool table", "Piano", "Record player", "Arcade games"],
  },
  {
    id: "internet",
    label: "Internet & office",
    common: ["Ethernet connection", "Pocket wifi"],
    more: [],
  },
  {
    id: "parking",
    label: "Parking & facilities",
    common: ["Free parking on premises", "Free street parking", "Paid parking on premises", "Pool", "Hot tub", "EV charger"],
    more: ["Paid parking off premises", "Gym", "Sauna", "Elevator", "Single level home"],
  },
  {
    id: "outdoor",
    label: "Outdoor",
    common: ["Patio or balcony", "Backyard", "BBQ grill", "Outdoor furniture", "Outdoor dining area", "Beach access", "Waterfront"],
    more: [
      "Fire pit",
      "Hammock",
      "Outdoor kitchen",
      "Sun loungers",
      "Lake access",
      "Ski-in/Ski-out",
      "Beach essentials",
      "Kayak",
      "Bikes",
      "Private entrance",
    ],
  },
  {
    id: "family",
    label: "Family",
    common: ["Crib", "High chair", "Children's books and toys", "Pack 'n play/Travel crib"],
    more: [
      "Children's dinnerware",
      "Baby bath",
      "Baby monitor",
      "Baby safety gates",
      "Changing table",
      "Fireplace guards",
      "Outlet covers",
      "Babysitter recommendations",
    ],
  },
  {
    id: "safety",
    label: "Safety",
    common: ["Smoke alarm", "Carbon monoxide alarm", "Fire extinguisher", "First aid kit"],
    more: ["Lock on bedroom door", "Exterior security cameras on property", "Noise decibel monitors on property"],
  },
  {
    id: "services",
    label: "Services",
    common: ["Self check-in", "Lockbox", "Keypad", "Smart lock", "Pets allowed", "Long term stays allowed"],
    more: ["Host greets you", "Luggage dropoff allowed", "Breakfast", "Cleaning available during stay", "Building staff", "Smoking allowed"],
  },
];

const BY_KEY = new Map<string, string>();
for (const g of AMENITY_GROUPS) for (const name of [...g.common, ...g.more]) BY_KEY.set(name.toLowerCase(), name);

// Everyday wording hosts typed into the old free-text box.
const SYNONYMS: Record<string, string> = {
  "wi-fi": "Wifi",
  internet: "Wifi",
  "washing machine": "Washer",
  "clothes dryer": "Dryer",
  "tumble dryer": "Dryer",
  fridge: "Refrigerator",
  dishes: "Dishes and silverware",
  bbq: "BBQ grill",
  barbecue: "BBQ grill",
  "wood burner": "Indoor fireplace",
  "log burner": "Indoor fireplace",
  fireplace: "Indoor fireplace",
  kettle: "Hot water kettle",
  "hot tub": "Hot tub",
  spa: "Hot tub",
  deck: "Patio or balcony",
  balcony: "Patio or balcony",
  patio: "Patio or balcony",
  garden: "Backyard",
  "smoke alarms": "Smoke alarm",
  "smoke detector": "Smoke alarm",
  "free parking": "Free parking on premises",
  "off-street parking": "Free parking on premises",
  "off street parking": "Free parking on premises",
  "street parking": "Free street parking",
  workspace: "Dedicated workspace",
  desk: "Dedicated workspace",
  cot: "Crib",
  "travel cot": "Pack 'n play/Travel crib",
  linen: "Bed linens",
  "bed linen": "Bed linens",
  towels: "Essentials",
};

// The Airbnb name for `text`, or null if it isn't one.
export function amenityName(text: string): string | null {
  const key = text.trim().toLowerCase();
  return BY_KEY.get(key) ?? SYNONYMS[key] ?? null;
}

export function isAmenity(name: string): boolean {
  return BY_KEY.get(name.toLowerCase()) === name;
}

export function groupOf(name: string): AmenityGroup | undefined {
  return AMENITY_GROUPS.find((g) => g.common.includes(name) || g.more.includes(name));
}

// Ticked amenities in Airbnb's group order, for display and copying.
export function groupSelected(selected: string[]): { group: AmenityGroup; names: string[] }[] {
  const set = new Set(selected);
  return AMENITY_GROUPS.map((group) => ({ group, names: [...group.common, ...group.more].filter((n) => set.has(n)) })).filter(
    (g) => g.names.length > 0
  );
}

// Splits the old free-text amenities box into ticked Airbnb amenities and
// whatever's left over (for "Other").
export function parseAmenityText(text: string): { amenities: string[]; other: string } {
  const amenities: string[] = [];
  const other: string[] = [];
  for (const piece of text.split(/[,\n;•]+/).map((s) => s.trim()).filter(Boolean)) {
    const name = amenityName(piece);
    if (name) {
      if (!amenities.includes(name)) amenities.push(name);
    } else other.push(piece);
  }
  return { amenities, other: other.join(", ") };
}
