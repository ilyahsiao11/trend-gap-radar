import type { NextConfig } from "next";
import { unstable_getResponseFromNextConfig } from "next/experimental/testing/server";
import { expect, it } from "vitest";

const configUrl = new URL("../../../next.config.mjs", import.meta.url);
const { default: nextConfig }: { default: NextConfig } = await import(configUrl.href);

it.each(["/", "/api/radar", "/api/rss?mode=all", "/api/health", "/api/translate", "/api/ai/brief", "/api/ai/digest-intro"])("sets security headers on %s", async path => {
  const response = await unstable_getResponseFromNextConfig({ url: `https://example.org${path}`, nextConfig });
  expect(response.headers.get("X-Content-Type-Options")).toBe("nosniff");
  expect(response.headers.get("X-Frame-Options")).toBe("DENY");
  expect(response.headers.get("Referrer-Policy")).toBe("strict-origin-when-cross-origin");
});
