// Captures the Host Tools marketing screenshots (and the /host-tools hero
// recording) from the made-up demo account at /demo/dashboard.
//
//   1. npm run dev            (the demo dashboard only exists in development)
//   2. node scripts/screenshots/capture.mjs [--only cleaning,guests] [--no-video]
//
// Writes optimised WebP files (and hero.webm) to public/host-tools/.
// Everything shown is invented demo data (lib/demo/data.ts), except the
// photos: real ones of the host's own property in scripts/screenshots/photos,
// cropped so no person or personal item shows. Their Auto and AI versions
// are the real output of lib/images (autoEnhance, and aiEnhance with tidy
// up), made beforehand; the demo hands them back instead of calling the AI.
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

// ---------- Demo photos ----------

const PHOTOS = path.resolve("scripts/screenshots/photos");
const REFINERY = ["dining", "kitchen", "hallway"];
// In the order the video shows them: entrance, kitchen, living room.
const WALKTHROUGH = ["02-hallway.jpg", "03-kitchen.jpg", "01-lounge.jpg"];
const WALKTHROUGH_VIDEO = path.join(PHOTOS, "walkthrough", "walkthrough.mp4");

// The "before" photos under plain names (what the dashboard shows), and
// the real enhanced versions as data URLs for the page.
function demoPhotos() {
  const files = {};
  const results = {};
  const dataUrl = (file) => `data:image/jpeg;base64,${fs.readFileSync(file).toString("base64")}`;
  for (const name of REFINERY) {
    files[name] = path.join(WORK, `${name}.jpg`);
    fs.copyFileSync(path.join(PHOTOS, "refinery", `${name}-before.jpg`), files[name]);
    results[`${name}.jpg`] = {
      auto: dataUrl(path.join(PHOTOS, "refinery", `${name}-auto.jpg`)),
      ai: dataUrl(path.join(PHOTOS, "refinery", `${name}-ai.jpg`)),
    };
  }
  for (const name of WALKTHROUGH) files[name] = path.join(PHOTOS, "walkthrough", name);
  return { files, results };
}

// ---------- Helpers ----------

async function openTool(context, section, { clock = false } = {}) {
  const page = await context.newPage();
  if (clock) await page.clock.install();
  await page.goto(`${BASE}/demo/dashboard?section=${section}`, { waitUntil: "networkidle" });
  await page.addStyleTag({ content: CLEAN_CSS });
  await page.waitForTimeout(600);
  // Tools that work on one property ask which first (the demo opens on All properties).
  if (await page.getByText("Which property is this for?").count()) {
    await page.getByRole("button", { name: /Paraparaumu Beach Bach/ }).first().click();
    await page.waitForTimeout(800);
  }
  return page;
}

// The tool's own panel (right of the sidebar, under the top bar).
const panel = (page) => page.locator("[data-dashboard-panel]");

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
    await page.evaluate((results) => (window.__autobnbsDemoPhotos = results), photos.results);
    await page.locator('input[type="file"]').first().setInputFiles(REFINERY.map((n) => photos.files[n]));
    await page.waitForTimeout(600);
    await page.getByRole("button", { name: /Auto enhance all/ }).click();
    await page.waitForTimeout(2600);
    // AI enhance (with Tidy up, as the AI version was made) on the first photo.
    await page.getByRole("checkbox").first().check();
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
    // The finished video is the real Walkthrough Builder output for these
    // photos (made beforehand); the demo page asks for it here.
    await context.route("**/api/walkthrough/demo-walkthrough/video**", (route) =>
      route.fulfill({ path: WALKTHROUGH_VIDEO, contentType: "video/mp4" })
    );
    const page = await openTool(context, "walkthrough");
    await page.locator('input[type="file"]').first().setInputFiles(WALKTHROUGH.map((n) => photos.files[n]));
    await page.waitForTimeout(1500);
    await page.getByRole("button", { name: /Generate walkthrough/ }).click();
    const video = page.locator("video").first();
    await video.waitFor({ timeout: 30000 });
    // A frame from the middle of the first clip, not a fade.
    await video.evaluate(async (v) => {
      if (v.readyState < 1) await new Promise((r) => v.addEventListener("loadedmetadata", r, { once: true }));
      v.pause();
      v.currentTime = 2;
      await new Promise((r) => v.addEventListener("seeked", r, { once: true }));
    });
    await page.waitForTimeout(600);
    const card = video.locator("xpath=ancestor::div[contains(@class,'glass-card')][1]");
    await save(page, "walkthrough-builder", await region(page, card, card, 14));
    await page.close();
  },

  async events(context) {
    const page = await openTool(context, "events");
    await page.getByRole("heading", { name: "Busy dates" }).waitFor({ timeout: 15000 }).catch(() => {});
    await page.waitForTimeout(800);
    const p = await box(panel(page));
    // From under the tool's one-line description.
    const top = await box(panel(page).locator("> p").first());
    await save(page, "event-finder", { x: p.x - 12, y: top.y + top.height + 8, width: p.width + 24, height: 820 });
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
  const photos = demoPhotos();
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
