/** @type {import("next").NextConfig} */
const nextConfig = {
  async headers() {
    return [{
      source: "/:path*",
      headers: [
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "X-Frame-Options", value: "DENY" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      ],
    }];
  },
  // Daily archives are written at runtime and should not ship with API functions.
  outputFileTracingExcludes: { "/api/*": [".radar-data/**"] },
};

export default nextConfig;
