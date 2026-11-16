"use client";

import { useState, type VideoHTMLAttributes } from "react";

type Props = Omit<VideoHTMLAttributes<HTMLVideoElement>, "style"> & {
  src: string;
  // The tallest the video may be (a CSS length), so a portrait video
  // doesn't run off the screen.
  maxHeight?: string;
};

// A video player shaped like the video itself (4:3, 3:2, 16:9 or
// portrait), so it never shows dark bars. It fills the width it's given,
// unless that would make it taller than maxHeight; then it's narrower and
// centred. Until the video's size is known it holds a 16:9 space.
export function FittedVideo({ maxHeight = "70vh", className = "", onLoadedMetadata, ...props }: Props) {
  const [ratio, setRatio] = useState<number | null>(null);
  return (
    <video
      {...props}
      onLoadedMetadata={(e) => {
        const v = e.currentTarget;
        if (v.videoWidth > 0 && v.videoHeight > 0) setRatio(v.videoWidth / v.videoHeight);
        onLoadedMetadata?.(e);
      }}
      className={`block w-full mx-auto ${ratio ? "" : "bg-gray-900"} ${className}`}
      style={{
        aspectRatio: ratio ?? 16 / 9,
        maxWidth: ratio ? `min(100%, calc(${maxHeight} * ${ratio}))` : undefined,
        maxHeight,
      }}
    />
  );
}
