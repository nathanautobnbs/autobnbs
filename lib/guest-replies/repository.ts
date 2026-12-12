import { browserSupabase, check, currentUserId } from "@/lib/supabase/browser";
import { defaultSettings, emptyHouseInfo, type AISettings, type HouseInfo } from "./types";

// The host's house info and AI settings, one row per property. Same shape
// as the Cleaning Scheduler's repository: the Supabase implementation
// (house_info and ai_settings, keyed by user and property) is the live one;
// the localStorage one is kept so pre-accounts data can be imported.
export interface GuestRepliesRepository {
  loadHouseInfo(propertyId: string): Promise<HouseInfo>;
  saveHouseInfo(info: HouseInfo): Promise<void>;
  loadSettings(propertyId: string): Promise<AISettings>;
  saveSettings(settings: AISettings): Promise<void>;
}

export const LEGACY_GUEST_REPLIES_KEYS = {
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
    const rows = read<Record<string, HouseInfo>>(LEGACY_GUEST_REPLIES_KEYS.houseInfo, {});
    // Spread over the empty row so fields added later get defaults.
    return { ...emptyHouseInfo(propertyId), ...rows[propertyId] };
  },

  async saveHouseInfo(info) {
    const rows = read<Record<string, HouseInfo>>(LEGACY_GUEST_REPLIES_KEYS.houseInfo, {});
    write(LEGACY_GUEST_REPLIES_KEYS.houseInfo, { ...rows, [info.propertyId]: info });
  },

  async loadSettings(propertyId) {
    const rows = read<Record<string, AISettings>>(LEGACY_GUEST_REPLIES_KEYS.settings, {});
    const saved = rows[propertyId];
    const defaults = defaultSettings(propertyId);
    return saved ? { ...defaults, ...saved, quietHours: { ...defaults.quietHours, ...saved.quietHours } } : defaults;
  },

  async saveSettings(settings) {
    const rows = read<Record<string, AISettings>>(LEGACY_GUEST_REPLIES_KEYS.settings, {});
    write(LEGACY_GUEST_REPLIES_KEYS.settings, { ...rows, [settings.propertyId]: settings });
  },
};

type HouseInfoRow = {
  property_id: string;
  wifi_name: string;
  wifi_password: string;
  check_in_time: string;
  check_in_steps: string;
  check_out_time: string;
  check_out_steps: string;
  parking: string;
  house_rules: string;
  appliances: string;
  rubbish: string;
  emergency_contacts: string;
  local_tips: string;
  other_notes: string;
  updated_at: string | null;
};

type SettingsRow = {
  property_id: string;
  auto_reply: boolean;
  approve_first: boolean;
  tone: AISettings["tone"];
  quiet_hours_enabled: boolean;
  quiet_hours_from: string;
  quiet_hours_to: string;
};

const fromHouseInfoRow = (r: HouseInfoRow): HouseInfo => ({
  propertyId: r.property_id,
  wifiName: r.wifi_name,
  wifiPassword: r.wifi_password,
  checkInTime: r.check_in_time,
  checkInSteps: r.check_in_steps,
  checkOutTime: r.check_out_time,
  checkOutSteps: r.check_out_steps,
  parking: r.parking,
  houseRules: r.house_rules,
  appliances: r.appliances,
  rubbish: r.rubbish,
  emergencyContacts: r.emergency_contacts,
  localTips: r.local_tips,
  otherNotes: r.other_notes,
  updatedAt: r.updated_at,
});

const toHouseInfoRow = (i: HouseInfo): HouseInfoRow => ({
  property_id: i.propertyId,
  wifi_name: i.wifiName,
  wifi_password: i.wifiPassword,
  check_in_time: i.checkInTime,
  check_in_steps: i.checkInSteps,
  check_out_time: i.checkOutTime,
  check_out_steps: i.checkOutSteps,
  parking: i.parking,
  house_rules: i.houseRules,
  appliances: i.appliances,
  rubbish: i.rubbish,
  emergency_contacts: i.emergencyContacts,
  local_tips: i.localTips,
  other_notes: i.otherNotes,
  updated_at: i.updatedAt,
});

export const supabaseGuestRepliesRepository: GuestRepliesRepository = {
  async loadHouseInfo(propertyId) {
    const userId = await currentUserId();
    const row = check(
      await browserSupabase().from("house_info").select("*").eq("user_id", userId).eq("property_id", propertyId).maybeSingle(),
      "load the house info"
    ) as HouseInfoRow | null;
    return row ? fromHouseInfoRow(row) : emptyHouseInfo(propertyId);
  },

  async saveHouseInfo(info) {
    const userId = await currentUserId();
    check(
      await browserSupabase()
        .from("house_info")
        .upsert({ user_id: userId, ...toHouseInfoRow(info) }, { onConflict: "user_id,property_id" }),
      "save the house info"
    );
  },

  async loadSettings(propertyId) {
    const userId = await currentUserId();
    const row = check(
      await browserSupabase().from("ai_settings").select("*").eq("user_id", userId).eq("property_id", propertyId).maybeSingle(),
      "load the AI settings"
    ) as SettingsRow | null;
    if (!row) return defaultSettings(propertyId);
    return {
      propertyId,
      autoReply: row.auto_reply,
      approveFirst: row.approve_first,
      tone: row.tone,
      quietHours: { enabled: row.quiet_hours_enabled, from: row.quiet_hours_from, to: row.quiet_hours_to },
    };
  },

  async saveSettings(settings) {
    const userId = await currentUserId();
    const row: SettingsRow = {
      property_id: settings.propertyId,
      auto_reply: settings.autoReply,
      approve_first: settings.approveFirst,
      tone: settings.tone,
      quiet_hours_enabled: settings.quietHours.enabled,
      quiet_hours_from: settings.quietHours.from,
      quiet_hours_to: settings.quietHours.to,
    };
    check(
      await browserSupabase().from("ai_settings").upsert({ user_id: userId, ...row }, { onConflict: "user_id,property_id" }),
      "save the AI settings"
    );
  },
};

export const guestRepliesRepository: GuestRepliesRepository = supabaseGuestRepliesRepository;
