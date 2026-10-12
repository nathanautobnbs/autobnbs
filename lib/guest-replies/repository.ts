import { defaultSettings, emptyHouseInfo, type AISettings, type HouseInfo } from "./types";

// The host's house info and AI settings, one row per property. Same shape
// as the Cleaning Scheduler's repository: async, table-shaped methods so a
// Supabase implementation (house_info and ai_settings tables keyed by
// property_id) can replace the localStorage one below.
export interface GuestRepliesRepository {
  loadHouseInfo(propertyId: string): Promise<HouseInfo>;
  saveHouseInfo(info: HouseInfo): Promise<void>;
  loadSettings(propertyId: string): Promise<AISettings>;
  saveSettings(settings: AISettings): Promise<void>;
}

const KEYS = {
  houseInfo: "autobnbs.guestReplies.houseInfo",
  settings: "autobnbs.guestReplies.settings",
} as const;

function read<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function write(key: string, value: unknown): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    throw new Error("Couldn't save — your browser is blocking local storage for this site.");
  }
}

export const localStorageGuestRepliesRepository: GuestRepliesRepository = {
  async loadHouseInfo(propertyId) {
    const rows = read<Record<string, HouseInfo>>(KEYS.houseInfo, {});
    // Spread over the empty row so fields added later get defaults.
    return { ...emptyHouseInfo(propertyId), ...rows[propertyId] };
  },

  async saveHouseInfo(info) {
    const rows = read<Record<string, HouseInfo>>(KEYS.houseInfo, {});
    write(KEYS.houseInfo, { ...rows, [info.propertyId]: info });
  },

  async loadSettings(propertyId) {
    const rows = read<Record<string, AISettings>>(KEYS.settings, {});
    const saved = rows[propertyId];
    const defaults = defaultSettings(propertyId);
    return saved ? { ...defaults, ...saved, quietHours: { ...defaults.quietHours, ...saved.quietHours } } : defaults;
  },

  async saveSettings(settings) {
    const rows = read<Record<string, AISettings>>(KEYS.settings, {});
    write(KEYS.settings, { ...rows, [settings.propertyId]: settings });
  },
};

export const guestRepliesRepository: GuestRepliesRepository = localStorageGuestRepliesRepository;
