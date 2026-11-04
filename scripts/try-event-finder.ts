// Runs real Event Finder searches from the command line, through the same
// geocoding and Eventfinda code as /api/events/search:
//   npx tsx scripts/try-event-finder.ts "Paraparaumu" 25 60
// Reads EVENTFINDA_USERNAME / EVENTFINDA_PASSWORD from .env.local.
import fs from "fs";
import { addDays } from "@/lib/cleaning/dates";
import { searchEventfinda } from "@/lib/events/eventfinda/client";
import { locateNZ } from "@/lib/events/geocode";
import { distanceKm } from "@/lib/events/geo";
import { busiestDates, demandByDate } from "@/lib/events/demand";

for (const line of fs.readFileSync(".env.local", "utf8").split(/\r?\n/)) {
  const m = line.match(/^([A-Z_]+)=(.*)$/);
  if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^"|"$/g, "");
}

async function main() {
  const [location = "Wellington Central", radius = "25", days = "60"] = process.argv.slice(2);
  const place = await locateNZ(location);
  if (!place) return console.log(`Couldn't place "${location}"`);
  console.log(`"${location}" -> ${place.name} (${place.lat.toFixed(4)}, ${place.lng.toFixed(4)})`);

  const from = new Intl.DateTimeFormat("en-CA", { timeZone: "Pacific/Auckland" }).format(new Date());
  const to = addDays(from, Number(days) - 1);
  const started = Date.now();
  const { events, capped } = await searchEventfinda({ centre: place, radiusKm: Number(radius), from, to });
  const inRadius = events.filter((e) => distanceKm(place, e) <= Number(radius));
  console.log(`${inRadius.length} events${capped ? " (capped: the most popular)" : ""} within ${radius} km, ${from} to ${to}, in ${((Date.now() - started) / 1000).toFixed(1)}s`);

  const count = (key: "category" | "size") =>
    Object.entries(inRadius.reduce<Record<string, number>>((acc, e) => ((acc[e[key]] = (acc[e[key]] ?? 0) + 1), acc), {}))
      .map(([k, n]) => `${k} ${n}`)
      .join(", ");
  console.log(`By category: ${count("category")}`);
  console.log(`By est. size: ${count("size")}`);

  console.log("Busiest dates:");
  for (const d of busiestDates(demandByDate(inRadius, from, to), 5)) {
    console.log(`  ${d.date}  score ${d.score}  ${d.events.map((e) => e.name).slice(0, 4).join("; ")}${d.events.length > 4 ? "; …" : ""}`);
  }
  console.log("Large (est.):");
  for (const e of inRadius.filter((e) => e.size === "large").slice(0, 8)) {
    console.log(`  ${e.start}  ${e.name} @ ${e.venue}, ${e.town} [${e.category}]  ${e.url}`);
  }
  console.log("Sample:");
  for (const e of inRadius.slice(0, 6)) {
    console.log(`  ${e.start}${e.end !== e.start ? `..${e.end}` : ""} (${e.days.length}d)  ${e.name} @ ${e.venue}, ${e.town} [${e.category}/${e.size}] ${distanceKm(place, e).toFixed(1)}km`);
  }

  const again = Date.now();
  await searchEventfinda({ centre: place, radiusKm: Number(radius), from, to });
  console.log(`Same search again (cached): ${Date.now() - again} ms`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
