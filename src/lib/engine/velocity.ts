import { sources } from '../../config/sources';
import type { SourceId, SourceItem, TrendStatus } from '../types';

const hour = 3_600_000;

// Reference hourly pace in weighted interactions (one vote or half a reply).
// V2EX exposes replies; Dev.to exposes reactions plus comments. Fixed scales
// keep a topic's score stable when unrelated topics or sources are filtered.
const referencePace: Record<SourceId, number> = {
  hackernews: 12, reddit: 10, devto: 2.5, v2ex: 5, producthunt: 10, sspai: 5,
};

function positive(value: number) {
  return Number.isFinite(value) ? Math.max(0, value) : 0;
}

function resonance(sourceCount: number) {
  return 1 + 0.13 * Math.max(0, sourceCount - 1);
}

function rssStartingScore(rank: number | undefined) {
  // Placement adds up to 20 points, halving every eight places. Legacy
  // snapshots without a position receive only the freshness baseline.
  const placement = rank !== undefined && Number.isSafeInteger(rank) && rank >= 1
    ? 20 * 2 ** (-(rank - 1) / 8) : 0;
  return 42 + placement;
}

export function calculateVelocity(items: SourceItem[], now: number) {
  const observations = items.map(item => {
    const published = item.publishedAt ? Date.parse(item.publishedAt) : NaN;
    const age = published <= now ? (now - published) / hour : null;
    const interactions = positive(item.points) + 2 * positive(item.comments);
    // Two hours of smoothing limit the influence of the first few votes.
    const pace = age === null ? 0 : interactions / ((age + 2) * referencePace[item.source]);
    const peakHour = 4 + Math.min(14, 4 * Math.log2(1 + pace));
    const rankedFeed = age !== null && sources[item.source].type === 'rss'
      && item.points === 0 && item.comments === 0;
    const baseline = rankedFeed ? rssStartingScore(item.feedRank) : 4;
    const halfLife = rankedFeed ? 30 : 36;
    // Placement is weaker heat evidence than a busy discussion. Both the
    // heatmap and velocity lose half their RSS signal after 30 hours.
    const heatWeight = rankedFeed ? 0.75 * baseline : 7 + 10 * Math.log1p(interactions);
    const heat = heatWeight * 2 ** (-(age ?? 36) / halfLife);
    return { source: item.source, age, pace, peakHour, baseline, halfLife, heat };
  });

  // Each point uses the same observed hourly pace. The lifecycle estimates
  // an initial build-up, a later peak for busier discussions, then decay.
  // It does not infer historical vote counts or require stored observations.
  function sample(hoursAgo: number) {
    const bySource = new Map<SourceId, number>();
    for (const { source, age, pace, peakHour, baseline, halfLife } of observations) {
      if (age !== null && age < hoursAgo) continue;
      const elapsed = age === null ? 36 : age - hoursAgo;
      const activity = elapsed < peakHour
        ? 0.35 * Math.min(1, elapsed + 0.1) + 0.65 * elapsed / peakHour
        : 2 ** (-(elapsed - peakHour) / 20);
      // At peak, one reference pace contributes ~52 points. Ten reach 100.
      const engagement = 100 * Math.log1p(10 * pace * activity) / Math.log(101);
      const velocity = baseline * 2 ** (-elapsed / halfLife) + engagement;
      bySource.set(source, Math.max(bySource.get(source) ?? 0, velocity));
    }
    const rates = [...bySource.values()].sort((a, b) => b - a);
    const strongest = rates[0] ?? 0;
    const others = rates.slice(1).reduce((sum, rate) => sum + rate, 0);
    return Math.min(100, (strongest + 0.18 * others) * resonance(rates.length));
  }

  const samples = Array.from({ length: 9 }, (_, index) => sample(24 - 3 * index));
  const sparkline = samples.map(Math.round);
  const velocityScore = sparkline[8];
  const delta = samples[8] - samples[7];
  let trendStatus: TrendStatus = 'steady';
  // Publication and placement alone cannot establish an interaction trend.
  if (observations.some(({ pace }) => pace > 0)) {
    if (velocityScore >= 55 && delta >= 4) trendStatus = 'surging';
    else if (delta >= 2) trendStatus = 'rising';
    else if (delta <= -2) trendStatus = 'cooling';
  }
  const sourceCount = new Set(observations.map(({ source }) => source)).size;
  const heat = observations.reduce((sum, entry) => sum + entry.heat, 0);
  const heatIndex = Math.round(100 * (1 - Math.exp(-heat * resonance(sourceCount) / 70)));
  return { velocityScore, heatIndex, trendStatus, sparkline };
}
