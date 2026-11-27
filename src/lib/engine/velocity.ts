import type { SourceId, SourceItem, TrendStatus } from '../types';

const hour = 3_600_000;
const steps = 9;

function positive(value: number) {
  return Number.isFinite(value) ? Math.max(0, value) : 0;
}

// Nine 3-hour samples. Each historical value models how much of today's
// engagement had accumulated then. It is an estimate from a single snapshot.
export function calculateVelocity(items: SourceItem[], now: number) {
  const weighted = items.map(item => {
    const published = item.publishedAt ? Date.parse(item.publishedAt) : NaN;
    const age = Number.isFinite(published) ? positive((now - published) / hour) : null;
    return { source: item.source, age, interactions: positive(item.points) + 2 * positive(item.comments) };
  });

  function sample(hoursAgo: number) {
    const bySource = new Map<SourceId, number>();
    let heat = 0;
    for (const { source, age, interactions } of weighted) {
      // Undated RSS records have no placement on the timeline. Give them
      // a conservative constant contribution rather than a fabricated spike.
      const ageThen = (age ?? 36) - (age === null ? 0 : hoursAgo);
      if (ageThen < 0) continue;
      const accrued = age === null || hoursAgo === 0 ? 1
        : -Math.expm1(-ageThen / 8) / -Math.expm1(-Math.max(age, 0.001) / 8);
      const signals = interactions * accrued;
      const freshness = 2 ** (-ageThen / 36);
      // The base signal lets unscored feeds participate. The rate term keeps
      // a day-old post with many votes distinct from a fast new discussion.
      const rate = (4 + 15 * Math.log1p(signals / (ageThen + 2))) * freshness;
      bySource.set(source, Math.max(bySource.get(source) ?? 0, rate));
      heat += (7 + 10 * Math.log1p(signals)) * freshness;
    }
    const rates = [...bySource.values()].sort((a, b) => b - a);
    const strongest = rates[0] ?? 0;
    const others = rates.slice(1).reduce((sum, value) => sum + value, 0);
    const resonance = 1 + 0.13 * Math.max(0, rates.length - 1);
    return {
      velocity: Math.min(100, Math.round((strongest + 0.18 * others) * resonance)),
      heatIndex: Math.round(100 * (1 - Math.exp(-heat * resonance / 70))),
    };
  }

  const current = sample(0);
  const sparkline = Array.from({ length: steps - 1 }, (_, i) => sample(24 - 3 * i).velocity);
  const delta = current.velocity - sparkline[sparkline.length - 1];
  sparkline.push(current.velocity);
  let trendStatus: TrendStatus = 'steady';
  if (current.velocity >= 55 && delta >= 6) trendStatus = 'surging';
  else if (delta >= 3) trendStatus = 'rising';
  else if (delta <= -3) trendStatus = 'cooling';
  return { velocityScore: current.velocity, heatIndex: current.heatIndex, trendStatus, sparkline };
}
