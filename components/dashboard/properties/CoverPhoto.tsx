"use client";

import { useEffect, useState } from "react";
import { House } from "lucide-react";
import { coverPhotoUrl } from "@/lib/properties/media";

// A property's cover photo (see coverPhotoUrl), or a plain placeholder.
export default function CoverPhoto({ propertyId, name, className = "" }: { propertyId: string; name: string; className?: string }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    setUrl(null);
    coverPhotoUrl(propertyId)
      .then((u) => !cancelled && setUrl(u))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [propertyId]);

  return (
    <div className={`relative overflow-hidden bg-gray-100 ${className}`}>
      {url ? (
        // eslint-disable-next-line @next/next/no-img-element -- signed storage link
        <img src={url} alt={`${name} cover photo`} className="absolute inset-0 w-full h-full object-cover" />
      ) : (
        <div className="absolute inset-0 flex items-center justify-center text-gray-400" aria-hidden>
          <House size={22} />
        </div>
      )}
    </div>
  );
}
