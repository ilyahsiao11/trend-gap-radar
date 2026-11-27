import { describe, expect, it } from "vitest";
import type { SurgingKeyword } from "../engine/reports";
import { bubbleColor, bubbleLabel, bubbleScale, layoutBubbles } from "./bubbles";

function word(term: string, frequency: number, averageVelocity = 50): SurgingKeyword {
  return { term, frequency, averageVelocity, category: "development", sourceIds: ["devto", "hackernews"] };
}

const words = [
  word("本地大模型", 22), word("TypeScript", 19), word("agent", 19, 94),
  ...Array.from({ length: 17 }, (_, index) => word("混合词项-" + index, 2 + (index % 11))),
];

describe("bubble layout", () => {
  it("places every word deterministically, independent of input order", () => {
    const original = structuredClone(words);
    const layout = layoutBubbles(words, 680);
    expect(layout).toEqual(layoutBubbles([...words].reverse(), 680));
    expect(layout.bubbles.map(bubble => bubble.word.term).slice(0, 3)).toEqual(["本地大模型", "agent", "TypeScript"]);
    expect(words).toEqual(original);
  });

  it.each([290, 358, 780, 1200])("keeps circles inside a %ipx panel with space between neighbors", width => {
    const { bubbles, height } = layoutBubbles(words, width);
    expect(bubbles).toHaveLength(words.length);
    for (const [index, bubble] of bubbles.entries()) {
      expect(bubble.x - bubble.radius).toBeGreaterThanOrEqual(0);
      expect(bubble.x + bubble.radius).toBeLessThanOrEqual(width);
      expect(bubble.y - bubble.radius).toBeGreaterThanOrEqual(0);
      expect(bubble.y + bubble.radius).toBeLessThanOrEqual(height);
      for (const neighbor of bubbles.slice(index + 1)) {
        const gap = Math.hypot(bubble.x - neighbor.x, bubble.y - neighbor.y) - bubble.radius - neighbor.radius;
        expect(gap).toBeGreaterThan(4.99);
      }
    }
  });

  it("uses a frequency area scale and gives equal frequencies equal radii", () => {
    const { bubbles } = layoutBubbles([word("C", 1), word("A", 8), word("B", 8, 7)], 350);
    expect(bubbles[0].radius).toBe(bubbles[1].radius);
    expect(bubbles[0].radius).toBeGreaterThan(bubbles[2].radius);
  });

  it("keeps all twenty tied terms readable in a compact phone layout", () => {
    const tied = words.map(item => ({ ...item, frequency: 2 }));
    const { bubbles, height } = layoutBubbles(tied, 310);
    expect(height).toBeLessThan(340);
    expect(bubbles.every(bubble => bubble.radius >= 21)).toBe(true);
  });

  it("forms a multirow desktop cluster and retains common technical terms on one line", () => {
    const sample = [
      word("ai", 16), word("agent", 5), word("language", 3), word("claude", 3),
      word("programming", 2), word("linux", 2), word("code", 2), word("mcp", 2),
    ];
    const { bubbles, height } = layoutBubbles(sample, 1100);
    const centers = bubbles.map(bubble => bubble.y);
    expect(Math.max(...centers) - Math.min(...centers)).toBeGreaterThan(80);
    expect(height).toBeLessThan(290);
    for (const bubble of bubbles) {
      const label = bubbleLabel(bubble.word.term, bubble.radius);
      expect(label.lines.map(line => line.text)).toEqual([bubble.word.term]);
      expect(label.fontSize).toBeGreaterThanOrEqual(10.5);
      expect(label.lines[0].width).toBeLessThanOrEqual(bubble.radius * 1.56);
    }
    const phrase = bubbleLabel("local agent", 27);
    expect(phrase.lines.map(line => line.text)).toEqual(["local", "agent"]);
    const compact = bubbleLabel("programming", 24);
    expect(compact.lines.map(line => line.text)).toEqual([expect.stringMatching(/^prog.*…$/u)]);
    expect(compact.lines[0].width).toBeLessThanOrEqual(24 * 1.56);
  });

  it("uses distinct cool, middle and warm anchors for observed word velocities", () => {
    const sample = [word("rust", 4, 20.8), word("linux", 5, 36), word("显卡", 2, 52)];
    const scale = bubbleScale(sample);
    expect(scale).toEqual({ low: 20, high: 52 });
    expect(bubbleColor(20, scale)).toBe("var(--bubble-0)");
    expect(bubbleColor(36, scale)).toBe("var(--bubble-50)");
    expect(bubbleColor(52, scale)).toBe("var(--bubble-100)");
    expect(bubbleColor(50, scale)).toContain("color-mix");
    expect(bubbleScale([word("ai", 2, 60), word("ml", 3, 61)])).toEqual({ low: 50, high: 70 });
    expect(bubbleScale([word("ai", 2, 99)])).toEqual({ low: 80, high: 100 });
    expect(bubbleScale([])).toEqual({ low: 0, high: 100 });
  });

  it("produces no marks for hidden panels, empty words or nonfinite values", () => {
    for (const width of [0, -1, NaN, Infinity]) expect(layoutBubbles(words, width)).toEqual({ bubbles: [], height: 0 });
    expect(layoutBubbles([word("  ", 2), word("n/a", NaN), word("未测", 2, NaN)], 350))
      .toEqual({ bubbles: [], height: 0 });
  });

  it("fits long bilingual labels within two bounded lines without splitting graphemes", () => {
    const emoji = "👨‍💻";
    const { lines } = bubbleLabel(("指标AI" + emoji).repeat(12), 26);
    expect(lines).toHaveLength(2);
    expect(lines[1].text).toMatch(/…$/u);
    for (const line of lines) {
      expect(line.width).toBeLessThanOrEqual(26 * 1.44 + 0.001);
      expect(line.text.replaceAll(emoji, "")).not.toMatch(/[👨💻\u200d]/u);
    }
    expect(bubbleLabel("AI", 30).lines.map(line => line.text)).toEqual(["AI"]);
  });
});
