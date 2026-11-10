/** @type {import('next').NextConfig} */
const nextConfig = {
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
