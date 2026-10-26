/** @type {import('next').NextConfig} */
const nextConfig = {
  images: {
    remotePatterns: [],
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
