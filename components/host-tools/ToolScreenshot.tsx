import Image from "next/image";
import type { Screenshot } from "./tools";

// A dashboard screenshot on the marketing pages: soft shadow, rounded
// corners and an "Example" label, since it shows the made-up demo account.
export function ExampleTag({ className = "" }: { className?: string }) {
  return (
    <span
      className={`rounded-full bg-gray-900 px-2.5 py-1 text-[10px] font-display font-bold uppercase tracking-wider text-white shadow-md shadow-gray-900/20 ${className}`}
    >
      Example
    </span>
  );
}

export default function ToolScreenshot({
  shot,
  sizes,
  className = "",
  priority = false,
}: {
  shot: Screenshot;
  sizes: string;
  className?: string;
  priority?: boolean;
}) {
  return (
    <figure className={`relative ${className}`}>
      <div className="relative overflow-hidden rounded-2xl bg-white shadow-2xl shadow-gray-900/15 ring-1 ring-gray-900/5 max-h-[36rem]">
        <Image
          src={shot.src}
          width={shot.width}
          height={shot.height}
          alt={shot.alt}
          sizes={sizes}
          priority={priority}
          className="block w-full h-auto"
        />
      </div>
      {/* Sits on the top edge, clear of the screenshot's own heading. */}
      <figcaption className="absolute -top-2.5 left-5">
        <ExampleTag />
      </figcaption>
    </figure>
  );
}
