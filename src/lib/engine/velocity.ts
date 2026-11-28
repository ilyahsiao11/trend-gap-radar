import { sources } from '../../config/sources';
import type { SourceId, SourceItem, TrendStatus } from '../types';

const hour = 3_600_000;

// Reference hourly pace in weighted interactions (one per vote, two per reply).
const referencePace = {
  hackernews: 12, reddit: 10, devto: 2.5, v2ex: 5, producthunt: 10, sspai: 5, ithome: 5,
  lobsters: 4, huggingface: 0.7, arstechnica: 5, techcrunch: 5,
};

type RssSource = Extract<(typeof sources)[SourceId], { type: 'rss' }>['id'];
type FeedProfile = { base: number; rankBonus: number; halfLifeHours: number };
const editorialFeed = { base: 42, rankBonus: 20, halfLifeHours: 30 };
const rssProfiles: Partial<Record<keyof typeof referencePace, FeedProfile>> & Record<RssSource, FeedProfile> = {
  producthunt: editorialFeed,
  sspai: editorialFeed,
  // News publishers' different cadences benefit from different freshness windows.
  ithome: { base: 32, rankBonus: 28, halfLifeHours: 18 },
  arstechnica: { base: 36, rankBonus: 22, halfLifeHours: 26 },
  techcrunch: { base: 34, rankBonus: 24, halfLifeHours: 21 },
};

// Reference levels use each chart's own units. Placement is a stronger signal
// on Douyin, where heat often changes very little across the first 25 entries.
const chartScales = {
  douyin: { reference: 9_000_000, placement: 30 },
  zhihu: { reference: 1_600_000, placement: 22 },
  bilibili: { reference: 60_000, placement: 24 },
  juejin: { reference: 18, placement: 26 },
} satisfies Record<Exclude<SourceId, keyof typeof referencePace | 'baidu'>, { reference: number; placement: number }>;

function positive(value: number) {
  return Number.isFinite(value) ? Math.min(Number.MAX_SAFE_INTEGER, Math.max(0, value)) : 0;
}

function resonance(sourceCount: number) {
  return 1 + 0.13 * Math.max(0, sourceCount - 1);
}

function placementWeight(rank: number | undefined, halfLife: number) {
  return rank !== undefined && Number.isSafeInteger(rank) && rank >= 1
    ? 2 ** (-(rank - 1) / halfLife) : 0;
}

function activityAt(elapsed: number, pace: number) {
  const peakHour = 4 + Math.min(14, 4 * Math.log2(1 + pace));
  return elapsed < peakHour
    ? 0.35 * Math.min(1, elapsed + 0.1) + 0.65 * elapsed / peakHour
    : 2 ** (-(elapsed - peakHour) / 20);
}

function isChartSource(source: SourceId): source is keyof typeof chartScales {
  return Object.hasOwn(chartScales, source);
}

function chartObservation(item: SourceItem, source: keyof typeof chartScales, age: number | null, interactions: number) {
  const { reference, placement } = chartScales[source];
  const weight = placementWeight(item.feedRank, 12);
  const rankScore = weight > 0 ? 8 + placement * weight : 0;
  const hasPlatformHeat = source === 'douyin' || source === 'zhihu';
  // A question's creation date can predate today's Zhihu ranking by years.
  // Douyin timestamps the entire chart; only that timestamp ages its reading.
  const boardFreshness = source === 'douyin' ? 2 ** (-(age ?? 0) / 48) : 1;
  const signal = hasPlatformHeat ? positive(item.heatValue ?? 0) : interactions;
  // Bilibili and Juejin references are typical weighted totals at 24 hours.
  // Undated articles retain their observed count and position, without an inferred hourly pace.
  const measured = !hasPlatformHeat && age !== null && signal > 0;
  const ratio = signal / reference / (measured ? (age + 12) / 36 : 1);
  // Answers accumulate over the question's lifetime; they corroborate at
  // most 10% of the signal and cannot swamp today's publisher-reported heat.
  const answers = positive(item.comments);
  function sample(hoursAgo: number) {
    if (source !== 'douyin' && age !== null && age < hoursAgo) return null;
    const level = measured ? ratio * activityAt(age - hoursAgo, ratio) : ratio;
    // Saturation keeps a single platform's headline units below 90. Strong
    // multi-platform agreement can still reach the common 100-point ceiling.
    let fraction = level / (1 + level);
    if (source === 'zhihu') fraction = 0.9 * fraction + 0.1 * answers / (100 + answers);
    return boardFreshness * (rankScore + (82 - placement) * fraction);
  }
  return { source, sample, heat: sample(0) ?? 0, measured };
}

function observe(item: SourceItem, now: number) {
  const published = item.publishedAt ? Date.parse(item.publishedAt) : NaN;
  const age = published <= now ? (now - published) / hour : null;
  const interactions = positive(item.points) + 2 * positive(item.comments);
  const source = item.source;
  if (source === 'baidu') {
    // The public board exposes position only. One snapshot cannot establish a slope.
    const rank = placementWeight(item.feedRank, 14);
    const reading = rank > 0 ? 20 + 47 * rank : 0;
    return { source, sample: () => reading, heat: reading, measured: false };
  }
  if (isChartSource(source)) {
    return chartObservation(item, source, age, interactions);
  }

  // Two hours of smoothing limit the influence of the first few votes.
  const pace = age === null ? 0 : interactions / ((age + 2) * referencePace[source]);
  const feed = age !== null && item.points === 0 && item.comments === 0 ? rssProfiles[source] : undefined;
  const baseline = feed ? feed.base + feed.rankBonus * placementWeight(item.feedRank, 8) : 4;
  const halfLife = feed?.halfLifeHours ?? 36;
  const heatWeight = feed ? 0.75 * baseline : 7 + 10 * Math.log1p(interactions);
  const heat = heatWeight * 2 ** (-(age ?? 36) / halfLife);
  function sample(hoursAgo: number) {
    if (age !== null && age < hoursAgo) return null;
    const elapsed = age === null ? 36 : age - hoursAgo;
    const activity = activityAt(elapsed, pace);
    const engagement = 100 * Math.log1p(10 * pace * activity) / Math.log(101);
    return baseline * 2 ** (-elapsed / halfLife) + engagement;
  }
  return { source, sample, heat, measured: pace > 0 };
}

export function calculateVelocity(items: SourceItem[], now: number) {
  const observations = items.map(item => observe(item, now));
  // Each point uses the observed pace to estimate a lifecycle, with one
  // contribution per distinct source. No historical vote counts are inferred.
  function sample(hoursAgo: number) {
    const bySource = new Map<SourceId, number>();
    for (const observation of observations) {
      const velocity = observation.sample(hoursAgo);
      if (velocity !== null) {
        bySource.set(observation.source, Math.max(bySource.get(observation.source) ?? 0, velocity));
      }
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
  if (observations.some(({ measured }) => measured)) {
    if (velocityScore >= 55 && delta >= 4) trendStatus = 'surging';
    else if (delta >= 2) trendStatus = 'rising';
    else if (delta <= -2) trendStatus = 'cooling';
  }
  const sourceCount = new Set(observations.map(({ source }) => source)).size;
  const heat = observations.reduce((sum, entry) => sum + entry.heat, 0);
  const heatIndex = Math.round(100 * (1 - Math.exp(-heat * resonance(sourceCount) / 70)));
  return { velocityScore, heatIndex, trendStatus, sparkline };
}
