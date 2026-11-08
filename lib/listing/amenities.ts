// Airbnb's amenity names, exactly as the listing editor on airbnb.co.nz
// shows them (Listing editor > Amenities > Add amenities), grouped the way
// it groups them. Checked 8 November 2026. Names match Airbnb's own
// wording, curly apostrophes and all, so the host can tick the same items
// there. The Listing Optimiser's picker shows COMMON_AMENITIES as chips and
// searches the rest; the groups order its "Amenities to tick" output.
//
// Airbnb's "Basics" tab repeats amenities from other groups, so each of
// those is listed once, in its own group. Check-in methods (self check-in,
// lockbox, keypad, smart lock), pets and smoking aren't amenities on
// Airbnb: they're set under Arrival guide and House rules.

export type AmenityGroup = { id: string; label: string; common: string[]; more: string[] };

export const AMENITY_GROUPS: AmenityGroup[] = [
  {
    id: "bathroom",
    label: "Bathroom",
    common: ["Hot water", "Shampoo", "Body soap", "Hair dryer", "Bathtub"],
    more: ["Conditioner", "Shower gel", "Cleaning products", "Bidet", "Outdoor shower"],
  },
  {
    id: "bedroom",
    label: "Bedroom and laundry",
    common: ["Essentials", "Bed linen", "Washing machine", "Dryer", "Extra pillows and blankets", "Hangers", "Iron"],
    more: ["Black-out blinds", "Clothing storage", "Drying rack for clothing", "Safe", "Mosquito net"],
  },
  {
    id: "entertainment",
    label: "Entertainment",
    common: ["TV", "Books and reading material", "Sound system", "Game console"],
    more: [
      "Ethernet connection",
      "Exercise equipment",
      "Piano",
      "Ping pong table",
      "Pool table",
      "Record player",
      "Arcade games",
      "Movie theatre",
      "Theme room",
      "Life-size games",
      "Mini golf",
      "Climbing wall",
      "Batting cage",
      "Bowling alley",
      "Laser tag",
      "Skate ramp",
    ],
  },
  {
    id: "family",
    label: "Family",
    common: ["Cot", "High chair", "Pack ’n play/Travel cot", "Children’s books and toys", "Board games"],
    more: [
      "Children’s tableware",
      "Baby bath",
      "Baby monitor",
      "Baby safety gates",
      "Change table",
      "Fireplace screens",
      "Power point covers",
      "Table corner guards",
      "Window grilles",
      "Babysitter recommendations",
      "Children's playroom",
      "Children’s bikes",
      "Outdoor playground",
    ],
  },
  {
    id: "heating",
    label: "Heating and cooling",
    common: ["Heating", "Air conditioning", "Indoor fireplace", "Ceiling fan", "Portable fans"],
    more: [],
  },
  {
    id: "safety",
    label: "Home safety",
    common: ["Smoke alarm", "Carbon monoxide alarm", "Fire extinguisher", "First aid kit"],
    more: [],
  },
  {
    id: "internet",
    label: "Internet and office",
    common: ["Wi-Fi", "Dedicated workspace", "Pocket Wi-Fi"],
    more: [],
  },
  {
    id: "kitchen",
    label: "Kitchen and dining",
    common: ["Kitchen", "Refrigerator", "Microwave", "Cooking basics", "Dishes and cutlery", "Stove", "Oven", "Dishwasher", "Coffee maker"],
    more: [
      "Kitchenette",
      "Hot water kettle",
      "Toaster",
      "Freezer",
      "Mini fridge",
      "Dining table",
      "Wine Glasses",
      "Coffee",
      "Baking sheet",
      "Blender",
      "Barbecue utensils",
      "Rice maker",
      "Bread maker",
      "Rubbish compactor",
    ],
  },
  {
    id: "location",
    label: "Location features",
    common: ["Private entrance", "Beach access", "Waterfront", "Lake access"],
    more: ["Ski-in/Ski-out", "Laundromat nearby", "Resort access"],
  },
  {
    id: "outdoor",
    label: "Outdoor",
    common: ["Patio or balcony", "Backyard", "BBQ", "Outdoor furniture", "Outdoor dining area"],
    more: ["Fire pit", "Hammock", "Outdoor kitchen", "Sun loungers", "Beach essentials", "Kayak", "Bikes", "Boat ramp"],
  },
  {
    id: "parking",
    label: "Parking and facilities",
    common: ["Free parking on premises", "Free street parking", "Paid parking on premises", "Pool", "Hot tub", "EV charger"],
    more: [
      "Free parking off premises",
      "Paid parking off premises",
      "Gym",
      "Sauna",
      "Lift",
      "Single level home",
      "Private living room",
      "eBike charger",
      "Gated community",
      "Porter",
      "Solar panels",
      "Composting",
      "Recycling",
      "Hockey rink",
    ],
  },
  {
    id: "services",
    label: "Services",
    common: ["Long-term stays allowed", "Luggage drop-off allowed"],
    more: ["Breakfast", "Cleaning available during stay"],
  },
];

// The chips the picker always shows, most common first.
export const COMMON_AMENITIES = [
  "Wi-Fi",
  "Kitchen",
  "Washing machine",
  "Heating",
  "TV",
  "Free parking on premises",
  "Free street parking",
  "Hot water",
  "Essentials",
  "Dedicated workspace",
  "Coffee maker",
  "Patio or balcony",
  "BBQ",
  "Smoke alarm",
  "Private entrance",
];

export const ALL_AMENITIES = AMENITY_GROUPS.flatMap((g) => [...g.common, ...g.more]);

// Lookups ignore case and the difference between ' and ’ (Airbnb uses both).
const key = (text: string) => text.trim().toLowerCase().replace(/[’‘]/g, "'");

const BY_KEY = new Map<string, string>();
for (const name of ALL_AMENITIES) BY_KEY.set(key(name), name);

// Everyday wording hosts type, and the US names this list used before it
// matched airbnb.co.nz (so older drafts come back with the right names).
const SYNONYMS: Record<string, string> = {
  // US names.
  wifi: "Wi-Fi",
  washer: "Washing machine",
  "bed linens": "Bed linen",
  "room-darkening shades": "Black-out blinds",
  "dishes and silverware": "Dishes and cutlery",
  crib: "Cot",
  "pack 'n play/travel crib": "Pack ’n play/Travel cot",
  "children's dinnerware": "Children’s tableware",
  "changing table": "Change table",
  "fireplace guards": "Fireplace screens",
  "outlet covers": "Power point covers",
  "bbq grill": "BBQ",
  elevator: "Lift",
  "pocket wifi": "Pocket Wi-Fi",
  "luggage dropoff allowed": "Luggage drop-off allowed",
  "long term stays allowed": "Long-term stays allowed",
  "trash compactor": "Rubbish compactor",
  "wine glasses": "Wine Glasses",
  // Everyday words.
  "wi fi": "Wi-Fi",
  internet: "Wi-Fi",
  "washing machine": "Washing machine",
  "clothes dryer": "Dryer",
  "tumble dryer": "Dryer",
  fridge: "Refrigerator",
  dishes: "Dishes and cutlery",
  cutlery: "Dishes and cutlery",
  bbq: "BBQ",
  barbecue: "BBQ",
  "wood burner": "Indoor fireplace",
  "log burner": "Indoor fireplace",
  fireplace: "Indoor fireplace",
  kettle: "Hot water kettle",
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
  "portacot": "Pack ’n play/Travel cot",
  "porta cot": "Pack ’n play/Travel cot",
  "travel cot": "Pack ’n play/Travel cot",
  highchair: "High chair",
  linen: "Bed linen",
  towels: "Essentials",
  blackout: "Black-out blinds",
  "blackout blinds": "Black-out blinds",
  aircon: "Air conditioning",
  "swimming pool": "Pool",
  jacuzzi: "Hot tub",
  "ev charging": "EV charger",
};

const SYNONYM_KEYS = new Map(Object.entries(SYNONYMS).map(([word, name]) => [key(word), name]));

// The Airbnb name for `text`, or null if it isn't one.
export function amenityName(text: string): string | null {
  const k = key(text);
  return BY_KEY.get(k) ?? SYNONYM_KEYS.get(k) ?? null;
}

export function isAmenity(name: string): boolean {
  return BY_KEY.get(key(name)) === name;
}

export function groupOf(name: string): AmenityGroup | undefined {
  return AMENITY_GROUPS.find((g) => g.common.includes(name) || g.more.includes(name));
}

// Up to `limit` Airbnb amenities matching what the host typed: names
// starting with it first, then names containing it, then everyday words
// ("fridge", "bbq") that mean an Airbnb amenity.
export function searchAmenities(query: string, exclude: string[] = [], limit = 8): string[] {
  const q = key(query);
  if (!q) return [];
  const skip = new Set(exclude.map(key));
  const starts = ALL_AMENITIES.filter((n) => key(n).startsWith(q));
  const contains = ALL_AMENITIES.filter((n) => !key(n).startsWith(q) && key(n).includes(q));
  const synonyms = Array.from(SYNONYM_KEYS.entries()).filter(([word]) => word.includes(q)).map(([, name]) => name);
  return Array.from(new Set([...starts, ...contains, ...synonyms]))
    .filter((n) => !skip.has(key(n)))
    .slice(0, limit);
}

// Ticked amenities in Airbnb's group order, for display and copying.
export function groupSelected(selected: string[]): { group: AmenityGroup; names: string[] }[] {
  const set = new Set(selected);
  return AMENITY_GROUPS.map((group) => ({ group, names: [...group.common, ...group.more].filter((n) => set.has(n)) })).filter(
    (g) => g.names.length > 0
  );
}
