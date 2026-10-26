// The two ways to work with AutoBNBs, colour-coded the same way on every
// page: Management is the light brand pink with dark text, Host Tools the
// deeper `host` pink with white text (tailwind.config.ts).
export type Path = "management" | "host-tools";

export const PATH_LABELS: Record<Path, { tag: string; name: string }> = {
  management: { tag: "New to Airbnb", name: "Management" },
  "host-tools": { tag: "Already hosting", name: "Host Tools" },
};

// What the badge sits on: a white page, a Management (light pink) surface
// or a Host Tools (deep pink) surface. It stays visible on each.
type Surface = "white" | "management" | "host";

const STYLES: Record<Path, Record<Surface, string>> = {
  management: {
    white: "bg-gold-600 text-gray-900",
    management: "bg-white text-gray-900",
    host: "bg-gold-600 text-gray-900",
  },
  "host-tools": {
    white: "bg-host text-white",
    management: "bg-host text-white",
    host: "bg-white text-host-deep",
  },
};

// "New to Airbnb" / "Already hosting".
export default function PathBadge({
  path,
  on = "white",
  className = "",
}: {
  path: Path;
  on?: Surface;
  className?: string;
}) {
  return (
    <span
      className={`inline-flex items-center rounded-full px-3 py-1 text-xs font-display font-bold uppercase tracking-wider ${STYLES[path][on]} ${className}`}
    >
      {PATH_LABELS[path].tag}
    </span>
  );
}
