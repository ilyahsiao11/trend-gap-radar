/** @type {import("next").NextConfig} */
const nextConfig = {
  // Daily archives are written at runtime and should not ship with API functions.
  outputFileTracingExcludes: { "/api/*": [".radar-data/**"] },
};

export default nextConfig;
