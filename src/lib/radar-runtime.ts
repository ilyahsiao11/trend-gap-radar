import type { createRadarService } from "./radar";

// Independent route bundles in one Node process share the snapshot and its
// in-flight load. The health route can peek without initializing the service.
export const radarRuntime = globalThis as typeof globalThis & {
  trendGapRadar?: ReturnType<typeof createRadarService>;
};
