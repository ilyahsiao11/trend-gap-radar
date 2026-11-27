// Next.js may load separate route bundles in the same Node process. Share a
// read-only view so a health probe never initializes the radar or its archive.
export const radarRuntime = globalThis as typeof globalThis & {
  trendGapPeekRadarCache?: () => Readonly<{ expiresAt: number; value: { fetchedAt: string } }> | undefined;
};
