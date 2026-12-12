"use client";

import { browserSupabase, check, currentUserId } from "@/lib/supabase/browser";

// A property's saved photos (Image Refinery) and walkthrough videos, in
// the private property-media bucket (supabase/property_profiles.sql):
//   <user id>/<property id>/photos/<photo id>/original | auto | ai
//   <user id>/<property id>/videos/<task id>.mp4   (written by the server)
// Files are shown through signed links that last an hour, made with the
// host's own session; storage policies keep each host to their own files.

export const MEDIA_BUCKET = "property-media";
const SIGNED_URL_SECONDS = 60 * 60;

export type PhotoVersion = "original" | "auto" | "ai";

export type SavedPhoto = {
  id: string;
  propertyId: string;
  name: string;
  originalType: "image/jpeg" | "image/png" | "image/webp";
  hasAuto: boolean;
  hasAi: boolean;
  aiTidied: boolean;
  selected: PhotoVersion;
  position: number;
  // When the row was made (ISO); only set on photos loaded from the database.
  createdAt?: string;
};

type PhotoRow = {
  id: string;
  property_id: string;
  name: string;
  original_type: SavedPhoto["originalType"];
  has_auto: boolean;
  has_ai: boolean;
  ai_tidied: boolean;
  selected: PhotoVersion;
  position: number;
  created_at: string;
};

const PHOTO_COLUMNS = "id,property_id,name,original_type,has_auto,has_ai,ai_tidied,selected,position,created_at";

const toPhoto = (r: PhotoRow): SavedPhoto => ({
  id: r.id,
  propertyId: r.property_id,
  name: r.name,
  originalType: r.original_type,
  hasAuto: r.has_auto,
  hasAi: r.has_ai,
  aiTidied: r.ai_tidied,
  selected: r.selected,
  position: r.position,
  createdAt: r.created_at,
});

const storage = () => {
  const s = browserSupabase().storage;
  // The made-up demo account has no file storage.
  if (!s) throw new Error("Saving photos isn't available in the demo.");
  return s.from(MEDIA_BUCKET);
};

export const photoPath = (userId: string, propertyId: string, photoId: string, version: PhotoVersion) =>
  `${userId}/${propertyId}/photos/${photoId}/${version}`;

// The version a saved photo is shown and downloaded as (falls back when
// the picked one isn't there).
export function shownVersion(p: Pick<SavedPhoto, "selected" | "hasAuto" | "hasAi">): PhotoVersion {
  if (p.selected === "ai" && p.hasAi) return "ai";
  if (p.selected === "auto" && p.hasAuto) return "auto";
  return p.hasAi && p.selected !== "original" ? "ai" : p.hasAuto && p.selected !== "original" ? "auto" : "original";
}

// Signed links for many files at once; a file that's missing gets none.
export async function signedUrls(paths: string[]): Promise<Record<string, string>> {
  if (paths.length === 0) return {};
  const { data, error } = await storage().createSignedUrls(paths, SIGNED_URL_SECONDS);
  if (error) throw new Error("Couldn't load your saved files. Please try again.");
  return Object.fromEntries(
    (data ?? []).flatMap((d) => (d.signedUrl && !d.error && d.path ? [[d.path, d.signedUrl] as const] : []))
  );
}

export async function signedUrl(path: string, download?: string): Promise<string> {
  const { data, error } = await storage().createSignedUrl(path, SIGNED_URL_SECONDS, download ? { download } : undefined);
  if (error || !data?.signedUrl) throw new Error("Couldn't open that file. Please try again.");
  return data.signedUrl;
}

// Edited versions can be replaced (a redone enhance); the original is
// uploaded once and never overwritten (the storage policy refuses it too:
// supabase/image_refinery.sql).
async function upload(path: string, body: Blob, contentType: string, upsert = true) {
  const { error } = await storage().upload(path, body, { contentType, upsert, cacheControl: "3600" });
  if (error) {
    console.error("Storage upload failed:", error.message);
    throw new Error(
      /size|exceed/i.test(error.message) ? "That photo is too big to save (50 MB at most)." : "Couldn't save the photo to your account."
    );
  }
}

export const propertyPhotos = {
  // In listing order (the first is the cover).
  async list(propertyId: string): Promise<SavedPhoto[]> {
    const userId = await currentUserId();
    const rows = check(
      await browserSupabase()
        .from("property_photos")
        .select(PHOTO_COLUMNS)
        .eq("user_id", userId)
        .eq("property_id", propertyId)
        .order("position")
        .order("created_at"),
      "load your saved photos"
    ) as PhotoRow[] | null;
    return (rows ?? []).map(toPhoto);
  },

  // The row first (the bucket only takes a saved photo's files), then the
  // original. If the upload fails the row goes again.
  async create(photo: Omit<SavedPhoto, "hasAuto" | "hasAi" | "aiTidied" | "selected">, file: Blob): Promise<SavedPhoto> {
    const userId = await currentUserId();
    const { error } = await browserSupabase().from("property_photos").insert({
      id: photo.id,
      user_id: userId,
      property_id: photo.propertyId,
      name: photo.name.slice(0, 200) || "photo",
      original_type: photo.originalType,
      position: photo.position,
    });
    if (error) {
      if (error.hint === "photo_limit_reached") throw new Error(error.message);
      console.error("Supabase: save photo failed:", error.message);
      throw new Error("Couldn't save the photo to your account.");
    }
    try {
      await upload(photoPath(userId, photo.propertyId, photo.id, "original"), file, photo.originalType, false);
    } catch (err) {
      await browserSupabase().from("property_photos").delete().eq("user_id", userId).eq("id", photo.id);
      throw err;
    }
    return { ...photo, hasAuto: false, hasAi: false, aiTidied: false, selected: "original" };
  },

  // Saves an enhanced version, and makes it the selected one.
  async saveVersion(photo: Pick<SavedPhoto, "id" | "propertyId">, version: "auto" | "ai", blob: Blob, tidied = false) {
    const userId = await currentUserId();
    await upload(photoPath(userId, photo.propertyId, photo.id, version), blob, blob.type || "image/jpeg");
    const patch = version === "ai" ? { has_ai: true, ai_tidied: tidied, selected: "ai" } : { has_auto: true };
    check(
      await browserSupabase().from("property_photos").update(patch).eq("user_id", userId).eq("id", photo.id),
      "save the photo"
    );
  },

  async update(id: string, patch: Partial<Pick<SavedPhoto, "selected" | "position">>) {
    const userId = await currentUserId();
    check(await browserSupabase().from("property_photos").update(patch).eq("user_id", userId).eq("id", id), "save the photo");
  },

  // Saves the listing order: ids first to last.
  async reorder(ids: string[]) {
    const userId = await currentUserId();
    await Promise.all(
      ids.map(async (id, position) =>
        check(await browserSupabase().from("property_photos").update({ position }).eq("user_id", userId).eq("id", id), "save the photo order")
      )
    );
  },

  async remove(photo: Pick<SavedPhoto, "id" | "propertyId">) {
    const userId = await currentUserId();
    const paths = (["original", "auto", "ai"] as const).map((v) => photoPath(userId, photo.propertyId, photo.id, v));
    const { error } = await storage().remove(paths);
    if (error) throw new Error("Couldn't delete the photo. Please try again.");
    check(await browserSupabase().from("property_photos").delete().eq("user_id", userId).eq("id", photo.id), "delete the photo");
  },

  async signedFor(photos: SavedPhoto[]): Promise<Record<string, string>> {
    const userId = await currentUserId();
    const paths = photos.flatMap((p) =>
      (["original", ...(p.hasAuto ? ["auto"] : []), ...(p.hasAi ? ["ai"] : [])] as PhotoVersion[]).map((v) =>
        photoPath(userId, p.propertyId, p.id, v)
      )
    );
    return signedUrls(paths);
  },
};

// ---------- Walkthrough videos ----------

export type SavedVideo = {
  taskId: string;
  status: "running" | "succeeded" | "failed";
  createdAt: string;
  videoPath: string | null;
};

export const propertyVideos = {
  // Newest first; failed ones left out.
  async list(propertyId: string): Promise<SavedVideo[]> {
    const userId = await currentUserId();
    const rows = check(
      await browserSupabase()
        .from("walkthrough_jobs")
        .select("task_id,status,created_at,video_path")
        .eq("user_id", userId)
        .eq("property_id", propertyId)
        .neq("status", "failed")
        .order("created_at", { ascending: false })
        .limit(50),
      "load your walkthrough videos"
    ) as { task_id: string; status: SavedVideo["status"]; created_at: string; video_path: string | null }[] | null;
    return (rows ?? []).map((r) => ({ taskId: r.task_id, status: r.status, createdAt: r.created_at, videoPath: r.video_path }));
  },
};

// ---------- Cover photo ----------

// The property's cover: its first photo in the Image Refinery (the host
// picks it by moving a photo to the front there), else the first photo of
// its latest walkthrough video. null when it has neither.
export async function coverPhotoUrl(propertyId: string): Promise<string | null> {
  const photos = await propertyPhotos.list(propertyId);
  const userId = await currentUserId();
  if (photos[0]) {
    const path = photoPath(userId, propertyId, photos[0].id, shownVersion(photos[0]));
    return (await signedUrls([path]))[path] ?? null;
  }
  const rows = check(
    await browserSupabase()
      .from("walkthrough_jobs")
      .select("clips")
      .eq("user_id", userId)
      .eq("property_id", propertyId)
      .eq("status", "succeeded")
      .order("created_at", { ascending: false })
      .limit(1),
    "load your walkthrough photos"
  ) as { clips: { photo?: string }[] | null }[] | null;
  const photo = rows?.[0]?.clips?.[0]?.photo;
  return photo ? (await signedUrls([photo]))[photo] ?? null : null;
}

// Every file under a folder of the bucket, however deep.
async function listFiles(prefix: string): Promise<string[]> {
  const files: string[] = [];
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await storage().list(prefix, { limit: 1000, offset });
    if (error) throw new Error("Couldn't delete the property's saved files. Please try again.");
    for (const item of data ?? []) {
      const path = `${prefix}/${item.name}`;
      // Folders have no id.
      if (item.id) files.push(path);
      else files.push(...(await listFiles(path)));
    }
    if (!data || data.length < 1000) return files;
  }
}

// Before a property is deleted: its photos and videos (the rows go with
// the property).
export async function deletePropertyMedia(propertyId: string): Promise<void> {
  if (!browserSupabase().storage) return;
  const userId = await currentUserId();
  const files = await listFiles(`${userId}/${propertyId}`);
  for (let i = 0; i < files.length; i += 100) {
    const { error } = await storage().remove(files.slice(i, i + 100));
    if (error) throw new Error("Couldn't delete the property's saved files. Please try again.");
  }
}
