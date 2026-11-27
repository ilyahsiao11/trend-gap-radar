import type { SurgingKeyword } from "../engine/reports";

export interface Bubble {
  word: SurgingKeyword;
  x: number;
  y: number;
  radius: number;
}

const spacing = 5;
const directions = Array.from({ length: 32 }, (_, index) => {
  const angle = (index * Math.PI * 2) / 32;
  return { x: Math.cos(angle), y: Math.sin(angle) };
});

export function layoutBubbles(words: readonly SurgingKeyword[], width: number) {
  const bubbles: Bubble[] = [];
  if (!Number.isFinite(width) || width <= 0) return { bubbles, height: 0 };
  const sorted = words
    .filter(word => word.term.trim() && Number.isFinite(word.frequency) && word.frequency > 0
      && Number.isFinite(word.averageVelocity))
    .sort((a, b) => b.frequency - a.frequency || b.averageVelocity - a.averageVelocity
      || (a.term < b.term ? -1 : a.term > b.term ? 1 : 0));
  if (!sorted.length) return { bubbles, height: 0 };

  const padding = Math.min(spacing, width / 8);
  const availableRadius = width / 2 - padding;
  const minRadius = Math.min(availableRadius, Math.max(21, Math.min(34, width / 24)));
  const relativeFrequency = (word: SurgingKeyword) => word.frequency / sorted[0].frequency;
  const weightSum = sorted.reduce((sum, word) => sum + relativeFrequency(word), 0);
  // Budget the area over the visible panel so twenty equally frequent terms
  // do not produce twenty maximum-size disks on a phone.
  const areaBudget = width * 225 * 0.68 / Math.PI;
  const extraArea = Math.max(0, areaBudget - sorted.length * minRadius ** 2);
  const maxRadius = Math.min(Math.max(55, Math.min(72, width / 13)), availableRadius,
    Math.sqrt(minRadius ** 2 + extraArea / weightSum));
  const center = width / 2;
  // A wider panel packs into a shallower ellipse. Each candidate touches
  // an existing circle with a fixed gutter, then passes a collision test.
  const aspect = Math.max(1.45, Math.min(2.4, width / 225));
  let top = 0;
  let bottom = 0;
  for (const word of sorted) {
    const radius = Math.sqrt(minRadius ** 2 + (maxRadius ** 2 - minRadius ** 2) * relativeFrequency(word));
    let x = center;
    let y = bubbles.length ? bottom + spacing + radius : 0;
    let best = y ** 2;
    for (const placed of bubbles) {
      const distance = radius + placed.radius + spacing;
      for (const direction of directions) {
        const candidateX = placed.x + direction.x * distance;
        const candidateY = placed.y + direction.y * distance;
        if (candidateX - radius < padding || candidateX + radius > width - padding) continue;
        const cost = ((candidateX - center) / aspect) ** 2 + candidateY ** 2;
        if (cost >= best) continue;
        const intersects = bubbles.some(other =>
          Math.hypot(other.x - candidateX, other.y - candidateY) + 1e-7 < other.radius + radius + spacing);
        if (!intersects) {
          best = cost;
          x = candidateX;
          y = candidateY;
        }
      }
    }
    bubbles.push({ word, x, y, radius });
    top = Math.min(top, y - radius);
    bottom = Math.max(bottom, y + radius);
  }
  // Relax the horizontal spacing on a broad canvas. Stretch only center
  // distances: circles stay round and collision clearances cannot decrease.
  const halfSpan = Math.max(...bubbles.map(bubble => Math.abs(bubble.x - center) + bubble.radius));
  const spread = Math.max(1, Math.min(1.5, width * 0.42 / halfSpan));
  for (const bubble of bubbles) {
    bubble.x = center + (bubble.x - center) * spread;
    bubble.y += padding - top;
  }
  return { bubbles, height: Math.ceil(bottom - top + 2 * padding) };
}

const graphemes = new Intl.Segmenter("zh-CN", { granularity: "grapheme" });

// The legend prints the displayed domain. A 20-point minimum span keeps a
// near tie from looking like a large velocity difference.
export function bubbleScale(words: readonly SurgingKeyword[]) {
  const scores = words.map(word => word.averageVelocity).filter(Number.isFinite);
  if (!scores.length) return { low: 0, high: 100 };
  const low = Math.floor(Math.min(...scores));
  const high = Math.ceil(Math.max(...scores));
  if (high - low >= 20) return { low, high };
  const start = Math.max(0, Math.min(80, Math.floor((low + high) / 2) - 10));
  return { low: start, high: start + 20 };
}

const anchors = [0, 30, 50, 67, 85, 100];
export function bubbleColor(velocity: number, scale: { low: number; high: number }) {
  const normalized = 100 * (velocity - scale.low) / (scale.high - scale.low);
  const score = Math.max(0, Math.min(100, normalized));
  const upper = anchors.findIndex(stop => stop >= score);
  if (score === anchors[upper]) return `var(--bubble-${anchors[upper]})`;
  const start = anchors[upper - 1], end = anchors[upper];
  const blend = Math.round(100 * (score - start) / (end - start));
  return `color-mix(in srgb, var(--bubble-${end}) ${blend}%, var(--bubble-${start}))`;
}

function emWidth(char: string) {
  if (/^[ilj.,':!|\s]$/u.test(char)) return 0.32;
  if (/^[mwMW@%]$/u.test(char)) return 0.88;
  if (/^[A-Z]$/u.test(char)) return 0.67;
  return /^[\x20-\x7e]$/u.test(char) ? 0.56 : 1;
}

// Allow a modest font adjustment for a complete word. For two lines, favor
// a natural break near the middle and keep each line within the circle's chord.
export function bubbleLabel(term: string, radius: number) {
  const preferredSize = Math.min(15, radius * 0.43);
  const minimumSize = Math.min(10.5, preferredSize);
  const glyphs = Array.from(graphemes.segment(term), part => part.segment);
  const widths = glyphs.map(emWidth);
  const total = widths.reduce((sum, value) => sum + value, 0);
  const singleWidth = radius * 1.56;
  if (total * minimumSize <= singleWidth * 1.12) {
    const fontSize = Math.max(minimumSize, Math.min(preferredSize, singleWidth / Math.max(1, total)));
    return { fontSize, lines: [{ text: term, width: Math.min(singleWidth, total * fontSize) }] };
  }

  // Preserve word shapes. An ellipsis on a long unbroken identifier reads
  // better than an arbitrary mid-syllable break; the tooltip has the full term.
  if (/^[a-z0-9.]+$/iu.test(term)) {
    let em = 1;
    let end = 0;
    while (end < widths.length && (em + widths[end]) * minimumSize <= singleWidth) {
      em += widths[end];
      end++;
    }
    const text = glyphs.slice(0, end).join("") + "…";
    return { fontSize: minimumSize, lines: [{ text, width: Math.min(singleWidth, em * minimumSize) }] };
  }

  const lineWidth = radius * 1.44;
  const emLimit = lineWidth / minimumSize;
  let left = 0;
  let best = Infinity;
  let split = 0;
  for (let i = 1; i < glyphs.length; i++) {
    left += widths[i - 1];
    if (left > emLimit) break;
    const right = total - left;
    const natural = /[\s\-_/]/u.test(glyphs[i - 1]) || /[a-z][A-Z]/u.test(glyphs[i - 1] + glyphs[i]);
    const cost = Math.max(left, right) + (natural ? 0 : 1);
    if (cost < best) { best = cost; split = i; }
  }
  const first = glyphs.slice(0, split);
  const last = glyphs.slice(split);
  let lastWidth = widths.slice(split).reduce((sum, value) => sum + value, 0);
  if (lastWidth > emLimit) {
    while (last.length && lastWidth + 1 > emLimit) lastWidth -= emWidth(last.pop()!);
    last.push("…");
  }
  const lines = [first.join("").trim(), last.join("").trim()].map(text => ({
    text, em: Array.from(graphemes.segment(text), part => emWidth(part.segment)).reduce((sum, value) => sum + value, 0),
  }));
  const fontSize = Math.min(preferredSize, lineWidth / Math.max(...lines.map(line => line.em)));
  return { fontSize, lines: lines.map(line => ({ text: line.text, width: line.em * fontSize })) };
}
