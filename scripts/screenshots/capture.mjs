// Captures the Host Tools marketing screenshots (and the /host-tools hero
// recording) from the made-up demo account at /demo/dashboard.
//
//   1. npm run dev            (the demo dashboard only exists in development)
//   2. node scripts/screenshots/capture.mjs [--only cleaning,guests] [--no-video]
//
// Writes optimised WebP files (and hero.webm) to public/host-tools/.
// Everything shown is invented demo data (lib/demo/data.ts); the demo
// photos are made from images already in public/.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { chromium } from "playwright";
import sharp from "sharp";

const BASE = process.env.DEMO_BASE_URL ?? "http://localhost:3000";
const OUT = path.resolve("public/host-tools");
const WORK = fs.mkdtempSync(path.join(os.tmpdir(), "autobnbs-shots-"));
const args = process.argv.slice(2);
const only = args.includes("--only") ? args[args.indexOf("--only") + 1].split(",") : null;
const withVideo = !args.includes("--no-video") && (!only || only.includes("hero"));

const VIEWPORT = { width: 1440, height: 900 };
const SCALE = 2; // captured at 2x, saved at OUTPUT_WIDTH
const OUTPUT_WIDTH = 1600;

// Hides the dev-mode badge and the site navbar, and stops animations, so
// the shots are clean.
const CLEAN_CSS = `
  nextjs-portal, [data-nextjs-toast], #__next-build-watcher { display: none !important; }
  header, nav[aria-label="Main"] { visibility: hidden !important; }
  *, *::before, *::after { caret-color: transparent !important; }
`;

// ---------- Demo photos, made from the site's own images ----------

async function makePhotos() {
  const pool = sharp("public/pool.png").extract({ left: 0, top: 64, width: 1280, height: 592 });
  const room = sharp("public/q.png").resize({ width: 1280, kernel: "lanczos3" });
  const dull = (img) => img.clone().modulate({ brightness: 0.74, saturation: 0.72 }).linear(0.9, 6).jpeg({ quality: 90 });
  // Image Refinery set: 4:3, like most listing photos, and a little dull
  // so the enhance has something to do.
  const fourThree = (img, crop) => img.clone().extract(crop).resize(1200, 900, { kernel: "lanczos3" });
  const photos = {
    "pool-at-dusk.jpg": dull(fourThree(pool, { left: 250, top: 0, width: 789, height: 592 })),
    "living-room.jpg": dull(fourThree(sharp("public/q.png"), { left: 21, top: 0, width: 432, height: 324 })),
    "deck-loungers.jpg": dull(fourThree(pool, { left: 560, top: 112, width: 640, height: 480 })),
  };
  // Walkthrough set: crops of the same two images.
  const roomMeta = await room.clone().toBuffer({ resolveWithObject: true });
  const rw = roomMeta.info.width;
  const rh = roomMeta.info.height;
  Object.assign(photos, {
    "01-pool.jpg": pool.clone().jpeg({ quality: 88 }),
    "02-lounge.jpg": room.clone().jpeg({ quality: 88 }),
    "03-fireplace.jpg": room.clone().extract({ left: Math.round(rw * 0.55), top: 0, width: Math.round(rw * 0.45), height: rh }).jpeg({ quality: 88 }),
    "04-loungers.jpg": pool.clone().extract({ left: 640, top: 200, width: 640, height: 392 }).jpeg({ quality: 88 }),
    "05-windows.jpg": room.clone().extract({ left: 0, top: 0, width: Math.round(rw * 0.6), height: Math.round(rh * 0.75) }).jpeg({ quality: 88 }),
    "06-house.jpg": pool.clone().extract({ left: 0, top: 0, width: 700, height: 420 }).jpeg({ quality: 88 }),
  });
  const files = {};
  for (const [name, img] of Object.entries(photos)) {
    files[name] = path.join(WORK, name);
    await img.toFile(files[name]);
  }
  return files;
}

// ---------- Helpers ----------

async function openTool(context, section, { clock = false } = {}) {
  const page = await context.newPage();
  if (clock) await page.clock.install();
  await page.goto(`${BASE}/demo/dashboard?section=${section}`, { waitUntil: "networkidle" });
  await page.addStyleTag({ content: CLEAN_CSS });
  await page.waitForTimeout(600);
  return page;
}

// The tool's own panel (right of the sidebar), from its heading down.
const panel = (page) => page.locator("h2").first().locator("xpath=../..");

async function save(page, name, box) {
  await page.mouse.move(2, 2);
  await page.waitForTimeout(250);
  const png = await page.screenshot({ clip: box, fullPage: true, animations: "disabled" });
  const file = path.join(OUT, `${name}.webp`);
  await sharp(png).resize({ width: OUTPUT_WIDTH, withoutEnlargement: true }).webp({ quality: 80, effort: 6 }).toFile(file);
  const { width, height } = await sharp(file).metadata();
  console.log(`  ${name}.webp  ${width}x${height}  ${Math.round(fs.statSync(file).size / 1024)} KB`);
}

// An element's box in page coordinates (boundingBox() is relative to the
// scrolled viewport; the screenshots are full-page).
async function box(locator) {
  await locator.first().waitFor();
  return locator.first().evaluate((el) => {
    const r = el.getBoundingClientRect();
    return { x: r.left + window.scrollX, y: r.top + window.scrollY, width: r.width, height: r.height };
  });
}

// A region of the panel: from the top of `from` to the bottom of `to`,
// across the panel's full width, with a little breathing room.
async function region(page, from, to, pad = 16) {
  const p = await box(panel(page));
  const a = await box(from);
  const b = await box(to ?? from);
  const top = Math.max(0, a.y - pad);
  return { x: p.x - 12, y: top, width: p.width + 24, height: b.y + b.height + pad - top };
}

// ---------- The shots ----------

const shots = {
  async cleaning(context) {
    const page = await openTool(context, "cleaning");
    await page.getByRole("button", { name: "Calendar", exact: true }).click();
    await page.waitForTimeout(2600); // the calendar sync adds a new stay
    const card = page.locator("h3", { hasText: "Cleaning jobs" }).locator("xpath=ancestor::div[contains(@class,'glass-card')][1]");
    const clip = await region(page, card);
    const legend = await box(page.getByText("Guest stay", { exact: true }));
    clip.height = legend.y + legend.height + 28 - clip.y;
    await save(page, "cleaning-scheduler", clip);
    await page.close();
  },

  async guests(context) {
    const page = await openTool(context, "guests");
    await page.getByRole("button", { name: /Tom/ }).first().click();
    await page.waitForTimeout(800);
    const tabs = page.getByRole("button", { name: "Guest inbox" });
    const send = page.getByRole("button", { name: "Send", exact: true }).first();
    const clip = await region(page, tabs, send, 14);
    clip.height += 14;
    await save(page, "ai-guest-replies", clip);
    await page.close();
  },

  async listing(context) {
    const page = await openTool(context, "listing");
    await page.getByRole("button", { name: "Optimise listing" }).click();
    await page.getByText("Your listing", { exact: true }).first().waitFor({ timeout: 15000 }).catch(() => {});
    await page.waitForTimeout(800);
    const top = await box(page.getByRole("heading", { name: "Your new listing" }));
    const p = await box(panel(page));
    await save(page, "listing-optimiser", { x: p.x - 12, y: top.y - 40, width: p.width + 24, height: 800 });
    await page.close();
  },

  async images(context, photos) {
    const page = await openTool(context, "images");
    await page.locator('input[type="file"]').first().setInputFiles([photos["pool-at-dusk.jpg"], photos["living-room.jpg"], photos["deck-loungers.jpg"]]);
    await page.waitForTimeout(600);
    await page.getByRole("button", { name: /Auto enhance all/ }).click();
    await page.waitForTimeout(2600);
    await page.getByRole("button", { name: "AI enhance" }).first().click();
    await page.waitForTimeout(3200);
    // Slide the comparison a little past halfway, so both sides show.
    const slider = page.locator('input[type="range"]').first();
    if (await slider.count()) await slider.fill("45");
    await page.waitForTimeout(400);
    const grid = page.locator("li.glass-card").first().locator("xpath=..");
    await save(page, "image-refinery", await region(page, grid, grid, 20));
    await page.close();
  },

  async walkthrough(context, photos) {
    const page = await openTool(context, "walkthrough", { clock: true });
    const set = ["01-pool.jpg", "02-lounge.jpg", "03-fireplace.jpg", "04-loungers.jpg", "05-windows.jpg", "06-house.jpg"];
    await page.locator('input[type="file"]').first().setInputFiles(set.map((n) => photos[n]));
    await page.waitForTimeout(800);
    await page.getByRole("button", { name: /Generate walkthrough/ }).click();
    await page.getByText("Generating your walkthrough", { exact: false }).first().waitFor({ timeout: 15000 });
    // Let the progress estimate move along a little.
    await page.clock.fastForward("01:40");
    await page.waitForTimeout(1200);
    const p = await box(panel(page));
    const top = await box(page.locator("h2"));
    const bottom = await box(page.getByText("Generating your walkthrough", { exact: false }));
    const card = await box(page.getByRole("heading", { name: "Property photos" }));
    const y = card.y - 50;
    await save(page, "walkthrough-builder", { x: p.x - 12, y, width: p.width + 24, height: bottom.y + 110 - y });
    await page.close();
  },

  async events(context) {
    const page = await openTool(context, "events");
    await page.getByRole("heading", { name: "Busy dates" }).waitFor({ timeout: 15000 }).catch(() => {});
    await page.waitForTimeout(800);
    const p = await box(panel(page));
    const top = await box(page.locator("h2"));
    await save(page, "event-finder", { x: p.x - 12, y: top.y + top.height + 30, width: p.width + 24, height: 820 });
    await page.close();
  },
};

// ---------- The hero recording ----------

const VIDEO = { width: 1280, height: 800 };

async function recordHero(browser) {
  const dir = path.join(WORK, "video");
  const context = await browser.newContext({ viewport: VIDEO, recordVideo: { dir, size: VIDEO }, locale: "en-NZ", timezoneId: "Pacific/Auckland" });
  const page = await context.newPage();
  const started = Date.now();
  await page.goto(`${BASE}/demo/dashboard?section=guests`, { waitUntil: "networkidle" });
  await page.addStyleTag({ content: CLEAN_CSS });
  // Start at the dashboard, not the site header.
  const dash = await page.locator("h1", { hasText: "Dashboard" }).boundingBox();
  await page.evaluate((y) => window.scrollTo(0, y), Math.max(0, dash.y - 24));
  await page.waitForTimeout(1200);
  const from = (Date.now() - started) / 1000;

  // AI Guest Replies: open a conversation with a draft, approve it.
  await page.waitForTimeout(900);
  await page.getByRole("button", { name: /Tom/ }).first().click();
  await page.waitForTimeout(1400);
  const poster = await page.screenshot();
  await page.waitForTimeout(1800);
  await page.getByRole("button", { name: "Send", exact: true }).first().click();
  await page.waitForTimeout(2800);

  // Cleaning Scheduler: the calendar syncs and a new stay appears.
  await page.getByRole("button", { name: "Cleaning Scheduler" }).click();
  await page.waitForTimeout(700);
  await page.getByRole("button", { name: "Calendar", exact: true }).click();
  await page.waitForTimeout(900);
  await page.evaluate(() => {
    const card = [...document.querySelectorAll("h3")].find((h) => h.textContent === "Cleaning jobs");
    window.scrollTo({ top: card.getBoundingClientRect().top + window.scrollY - 40, behavior: "smooth" });
  });
  await page.waitForTimeout(4400);
  const to = (Date.now() - started) / 1000;

  await context.close();
  const raw = fs.readdirSync(dir).find((f) => f.endsWith(".webm"));
  const ffmpeg = chromium.executablePath().replace(/chromium-\d+[\\/].*$/, "") + (process.platform === "win32" ? "ffmpeg-1011/ffmpeg-win64.exe" : "ffmpeg-1011/ffmpeg-linux");
  const out = path.join(OUT, "hero.webm");
  execFileSync(ffmpeg, [
    "-y", "-ss", from.toFixed(2), "-to", to.toFixed(2), "-i", path.join(dir, raw),
    "-vf", "scale=1120:-2",
    "-an", "-c:v", "libvpx", "-b:v", "1400k", "-crf", "10", "-deadline", "good", out,
  ], { stdio: "inherit" });
  await sharp(poster).resize({ width: 1120 }).webp({ quality: 78 }).toFile(path.join(OUT, "hero-poster.webp"));
  console.log(`  hero.webm  ${(to - from).toFixed(1)}s  ${Math.round(fs.statSync(out).size / 1024)} KB`);
}

// ---------- Run ----------

fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch();
try {
  const photos = await makePhotos();
  const context = await browser.newContext({ viewport: VIEWPORT, deviceScaleFactor: SCALE, locale: "en-NZ", timezoneId: "Pacific/Auckland" });
  // Any request off this machine is a mistake: the demo answers everything locally.
  context.on("request", (req) => {
    const url = new URL(req.url());
    if (!["localhost", "127.0.0.1"].includes(url.hostname) && !url.protocol.startsWith("blob") && !url.protocol.startsWith("data")) {
      console.warn(`  ! external request: ${url.origin}${url.pathname}`);
    }
  });
  for (const [name, shot] of Object.entries(shots)) {
    if (only && !only.includes(name)) continue;
    console.log(name);
    await shot(context, photos);
  }
  await context.close();
  if (withVideo) {
    console.log("hero");
    await recordHero(browser);
  }
} finally {
  await browser.close();
  fs.rmSync(WORK, { recursive: true, force: true });
}
