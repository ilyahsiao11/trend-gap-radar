import { describe, expect, it } from "vitest";
import { parseTime } from "./normalize";
import { parseFeed } from "./rss";

const base = "https://example.org/feed";
const now = Date.parse("2026-06-13T12:00:00Z");

describe("RSS and Atom", () => {
  it("reads RSS CDATA, encoded HTML, named entities, relative links and RFC dates", () => {
    const xml = `<rss version="2.0"><channel><item>
      <title><![CDATA[Tools &amp; tips &mdash; A]]></title><link>/story?q=a&amp;b=2</link>
      <description>&lt;p&gt;Use &amp;copy; freely&lt;/p&gt;</description>
      <pubDate>Sat, 13 Jun 2026 10:00:00 GMT</pubDate><category>Dev</category>
    </item></channel></rss>`;
    expect(parseFeed(xml, base)).toEqual([{
      id: "https://example.org/story?q=a&b=2", title: "Tools & tips — A",
      url: "https://example.org/story?q=a&b=2", description: "Use © freely",
      publishedAt: "2026-06-13T10:00:00.000Z", tags: ["Dev"],
    }]);
  });

  it("reads Atom namespaces, xml:base, alternate links and updated as a fallback", () => {
    const xml = `<atom:feed xmlns:atom="http://www.w3.org/2005/Atom" xml:base="https://example.org/posts/">
      <atom:entry><atom:id>tag:example:123</atom:id><atom:title>编译器</atom:title>
      <atom:link rel="self" href="/internal"/><atom:link rel="alternate" href="123"/>
      <atom:content type="html"><![CDATA[<p>原理 &amp; 实战</p>]]></atom:content>
      <atom:category term="tech"/><atom:updated>2小时前</atom:updated></atom:entry>
    </atom:feed>`;
    expect(parseFeed(xml, base, now)).toEqual([{
      id: "tag:example:123", title: "编译器", url: "https://example.org/posts/123",
      description: "原理 & 实战", tags: ["tech"], publishedAt: "2026-06-13T10:00:00.000Z",
    }]);
  });

  it("ignores unusable entries and preserves unknown dates", () => {
    expect(parseFeed("<feed><entry><title>A</title><link href='javascript:1'/></entry><entry><title>B</title><link href='/b'/></entry></feed>", base))
      .toEqual([expect.objectContaining({ title: "B", publishedAt: null })]);
    expect(() => parseFeed("<html>unavailable</html>", base)).toThrow("Invalid RSS/Atom");
  });

  it.each(["2h ago", "2 hours ago", "2小时前", "2h"])("parses relative time %s", (value) => {
    expect(parseTime(value, now)).toBe("2026-06-13T10:00:00.000Z");
  });
});
