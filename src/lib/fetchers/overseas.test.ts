import { describe, expect, it } from "vitest";
import { sources } from "../../config/sources";
import { fetchAllSources } from "./index";
import { parseOverseasListing } from "./overseas";

const lobster = {
  short_id: "tiny01", title: "A small &amp; fast compiler",
  url: "https://example.org/compilers", comments_url: "https://lobste.rs/s/tiny01",
  description_plain: "Written for **small** programs.", tags: ["compilers", "rust", null],
  created_at: "2026-11-27T03:11:13.547-06:00", score: 21, comment_count: 7,
};
const paper = {
  paper: {
    id: "2611.30025", title: "A new learning benchmark", summary: "<p>Paper abstract</p>", upvotes: 18,
    publishedAt: "2026-11-27T00:00:00.000Z",
  },
  numComments: 4, publishedAt: "2026-11-26T19:00:00.000Z",
};

describe("public overseas JSON listings", () => {
  it("maps Lobsters fields and keeps the article URL before the discussion", () => {
    expect(parseOverseasListing("lobsters", [lobster])).toEqual([{
      id: "lobsters:tiny01", source: "lobsters", region: "overseas", title: "A small & fast compiler",
      url: lobster.url, publishedAt: "2026-11-27T09:11:13.547Z", points: 21, comments: 7,
      description: "Written for small programs.", tags: ["compilers", "rust"], feedRank: 1,
    }]);
  });

  it.each([undefined, "", "javascript:alert(1)", "data:text/plain,article"])("uses the Lobsters discussion when its article URL is %s", url => {
    expect(parseOverseasListing("lobsters", [{ ...lobster, url }])[0].url).toBe(lobster.comments_url);
  });

  it("drops unsafe Lobsters destinations and keeps valid posts with incomplete optional fields", () => {
    const input = [null, { ...lobster, short_id: "" },
      { ...lobster, url: "ftp://example.org", comments_url: "javascript:alert(1)" },
      { short_id: "text02", title: "A text-only story", comments_url: "/s/text02" },
    ];
    expect(parseOverseasListing("lobsters", input)).toEqual([expect.objectContaining({
      id: "lobsters:text02", url: "https://lobste.rs/s/text02", feedRank: 4,
      publishedAt: null, points: 0, comments: 0, tags: [], description: "",
    })]);
  });

  it("maps HF Papers' nested data and retains its original publication date", () => {
    expect(parseOverseasListing("huggingface", [paper])).toEqual([{
      id: "huggingface:2611.30025", source: "huggingface", region: "overseas",
      url: "https://huggingface.co/papers/2611.30025", title: "A new learning benchmark",
      publishedAt: paper.publishedAt, points: 18, comments: 4, description: "Paper abstract", tags: [], feedRank: 1,
    }]);
  });

  it("filters invalid papers and accepts older arXiv IDs and missing counters", () => {
    const input = [null, { paper: { title: "No ID" } },
      { paper: { id: "../spaces", title: "Invalid path" } },
      { paper: { id: "cs/0701001v2", title: "Legacy arXiv paper", publishedAt: "2007-01-01T00:00:00Z" } }];
    expect(parseOverseasListing("huggingface", input)).toEqual([expect.objectContaining({
      id: "huggingface:cs/0701001v2", url: "https://huggingface.co/papers/cs/0701001v2",
      points: 0, comments: 0, feedRank: 4, publishedAt: "2007-01-01T00:00:00.000Z",
    })]);
  });

  it.each(["lobsters", "huggingface"] as const)("distinguishes empty %s listings from incompatible responses", source => {
    expect(parseOverseasListing(source, [])).toEqual([]);
    expect(() => parseOverseasListing(source, { message: "Temporarily unavailable" })).toThrow("Unexpected API response");
  });

  it("preserves received order across Lobsters pages and caps both listings after deduplication", () => {
    const stories = Array.from({ length: 40 }, (_, index) => ({ ...lobster, short_id: "lobster" + index }));
    const papers = Array.from({ length: 40 }, (_, index) => ({ ...paper,
      paper: { ...paper.paper, id: "2611." + (30000 + index) },
    }));
    const lobsters = parseOverseasListing("lobsters", [stories[0], ...stories]);
    const daily = parseOverseasListing("huggingface", [papers[0], ...papers]);
    expect(lobsters).toHaveLength(35);
    expect(lobsters.at(-1)).toMatchObject({ id: "lobsters:lobster34", feedRank: 36 });
    expect(daily).toHaveLength(30);
    expect(daily.at(-1)).toMatchObject({ id: "huggingface:2611.30029", feedRank: 31 });
  });
});

const rssSources = ["arstechnica", "techcrunch"] as const;
const xml = "<?xml version=\"1.0\"?><rss version=\"2.0\"><channel>"
  + "<item><title>Invalid link</title><link>javascript:alert(1)</link></item>"
  + Array.from({ length: 32 }, (_, index) => "<item><title>News &amp; tech " + index
    + "</title><link>https://example.org/story/" + index + "</link>"
    + "<description><![CDATA[<p>Article <strong>summary</strong>.</p>]]></description>"
    + "<category>Tech</category><pubDate>Fri, 27 Nov 2026 10:51:20 +0000</pubDate></item>").join("")
  + "</channel></rss>";

describe("overseas news feeds", () => {
  it("routes all four sources with distinct healthy counts and preserves real interaction metrics", async () => {
    const { items, sourceHealth } = await fetchAllSources(async input => {
      const url = String(input);
      if (url === sources.lobsters.endpoints[0]) return Response.json([lobster]);
      if (url === sources.lobsters.endpoints[1]) return Response.json([lobster, { ...lobster, short_id: "tiny02" }]);
      if (url === sources.huggingface.endpoints[0]) return Response.json([paper]);
      if (rssSources.some(source => sources[source].endpoints[0] === url)) return new Response(xml);
      return new Response(null, { status: 503 });
    });
    expect(items.find(item => item.source === "lobsters")).toMatchObject({ points: 21, comments: 7 });
    expect(items.find(item => item.source === "huggingface")).toMatchObject({ points: 18, comments: 4 });
    for (const [source, count] of [["lobsters", 2], ["huggingface", 1], ["arstechnica", 30], ["techcrunch", 30]] as const) {
      expect(sourceHealth).toContainEqual(expect.objectContaining({ source, status: "ok", itemCount: count }));
    }
    for (const source of rssSources) {
      expect(items.find(item => item.source === source)).toMatchObject({
        region: "overseas", description: "Article summary.", title: "News & tech 0", tags: ["Tech"],
        points: 0, comments: 0, feedRank: 2, publishedAt: "2026-11-27T10:51:20.000Z",
      });
      expect(items.filter(item => item.source === source).at(-1)?.feedRank).toBe(31);
    }
  });

  it.each(rssSources)("reports malformed XML from %s without dropping the other feed", async source => {
    const result = await fetchAllSources(async input => {
      if (String(input) === sources[source].endpoints[0]) return new Response("<html><body>Unavailable</body></html>");
      if (rssSources.some(id => sources[id].endpoints[0] === String(input))) return new Response(xml);
      return new Response(null, { status: 503 });
    });
    const other = rssSources.find(id => id !== source);
    expect(result.sourceHealth).toContainEqual(expect.objectContaining({ source, status: "error", itemCount: 0 }));
    expect(result.sourceHealth).toContainEqual(expect.objectContaining({ source: other, status: "ok", itemCount: 30 }));
  });
});
