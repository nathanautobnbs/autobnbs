// Security headers on every response. The Content Security Policy allows
// only what the site loads: its own files, the Supabase project (data,
// realtime, signed photo and video links), Cloudflare Turnstile and the
// Unsplash hero image. Stripe Checkout and the billing portal are full-page
// redirects, so Stripe needs no entry. 'unsafe-inline' scripts: Next.js's
// own inline bootstrap scripts (no nonces); 'unsafe-eval' only in dev.
const isDev = process.env.NODE_ENV !== "production";
const supabase = (() => {
  try {
    return new URL(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").host;
  } catch {
    return "*.supabase.co";
  }
})();
const TURNSTILE = "https://challenges.cloudflare.com";
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""} ${TURNSTILE}`,
  "style-src 'self' 'unsafe-inline'",
  `img-src 'self' data: blob: https://images.unsplash.com https://${supabase}`,
  `media-src 'self' blob: https://${supabase}`,
  "font-src 'self' data:",
  `connect-src 'self' https://${supabase} wss://${supabase} ${TURNSTILE}${isDev ? " ws: http://127.0.0.1:* http://localhost:*" : ""}`,
  `frame-src ${TURNSTILE}`,
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  ...(isDev ? [] : ["upgrade-insecure-requests"]),
].join("; ");
const securityHeaders = [
  { key: "Content-Security-Policy", value: csp },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()" },
  // Browsers only honour it over HTTPS; two years, as hstspreload.org asks.
  ...(isDev ? [] : [{ key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" }]),
];

/** @type {import('next').NextConfig} */
const nextConfig = {
  // lib/newsletter/flags.ts: read in the browser too (email settings).
  env: {
    NEWSLETTER_EMAILS_ENABLED: process.env.NEWSLETTER_EMAILS_ENABLED === "true" ? "true" : "false",
  },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
  images: {
    remotePatterns: [],
  },
  experimental: {
    // The Walkthrough Builder runs the ffmpeg binary (lib/walkthrough/ffmpeg.ts):
    // keep the package out of the bundle and ship the binary with the
    // functions that check and join clips.
    serverComponentsExternalPackages: ["ffmpeg-static"],
    outputFileTracingIncludes: {
      "/api/walkthrough/**": ["./node_modules/ffmpeg-static/ffmpeg"],
    },
  },
  // https://autobnbs.com is the one canonical domain (lib/site.ts).
  async redirects() {
    return [
      {
        source: "/:path*",
        has: [{ type: "host", value: "www.autobnbs.com" }],
        destination: "https://autobnbs.com/:path*",
        permanent: true,
      },
    ];
  },
};

export default nextConfig;
