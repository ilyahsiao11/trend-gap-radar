import { describe, expect, it } from "vitest";
import { plainText, summaryText, webUrl } from "./normalize";

describe("feed URL normalization", () => {
  const base = "https://feed.example/news/index.xml";
  it.each(["javascript:alert(1)", "data:text/html,hello", "vbscript:demo", "file:///tmp/item",
    "  JaVaScRiPt:demo", "javascript&#58;demo", "ftp://feed.example/item"])
  ("drops non-HTTP destinations after decoding feed entities: %s", value => {
    expect(webUrl(value, base)).toBeNull();
  });

  it("resolves HTTP(S) and feed-relative links and keeps encoded query values", () => {
    expect(webUrl("item?q=a&amp;page=2", base)).toBe("https://feed.example/news/item?q=a&page=2");
    expect(webUrl("http://www.example/item", base)).toBe("http://www.example/item");
    expect(webUrl("//www.example/item", base)).toBe("https://www.example/item");
    expect(webUrl("item", "file:///tmp/feed.xml")).toBeNull();
  });
});

describe("feed text normalization", () => {
  it("cleans V2EX device headings even when Markdown lists were flattened", () => {
    const raw = "**我的设备**- 安卓电视\n- 笔记本电脑\n\n**场景及目前的办法** - 在电视上看动画片";
    expect(plainText(raw)).toBe("我的设备 安卓电视 笔记本电脑 场景及目前的办法 在电视上看动画片");
  });

  it("unwraps nested emphasis, headings, links, quotes, lists and code", () => {
    const raw = [
      "# 使用指南", "> 阅读 __[操作手册](https://example.org/docs(v2))__ 和 _附录_。",
      "", "1. 执行 `npm run build`", "2. [x] **查看 *输出***", "",
      "```ts", "const item_id = 2;", "```",
    ].join("\n");
    expect(plainText(raw)).toBe("使用指南 阅读 操作手册 和 附录。 执行 npm run build 查看 输出 const item_id = 2;");
  });

  it("keeps reference labels and strips HTML after entity decoding", () => {
    const raw = "&amp;lt;section&amp;gt;**设备**&lt;/section&gt;\n使用 <kbd>Ctrl</kbd> &amp; [说明][docs]。\n\n[docs]: https://example.org/help\n<!-- hidden --><script>discard()</script>";
    expect(plainText(raw)).toBe("设备 使用 Ctrl & 说明。");
  });

  it("preserves meaningful technical and numeric punctuation", () => {
    const raw = "2-3k 相机、C#、C++、model_name、Vec&lt;T&gt;、Result&lt;Item&gt; 和 2 * 3";
    expect(plainText(raw)).toBe("2-3k 相机、C#、C++、model_name、Vec<T>、Result<Item> 和 2 * 3");
  });

  it("cuts long research summaries at a readable word boundary and marks the omission", () => {
    const prefix = "Ablation studies compare control groups. ".repeat(29) + "Done.";
    expect(summaryText(`${prefix} Experiments proceed for a second round.`, "json"))
      .toBe(`${prefix}…`);
  });

  it("does not split a visible symbol at the feed size cap", () => {
    const prefix = "研".repeat(1197);
    expect(summaryText(prefix + "👩‍💻确认后继续", "rss")).toBe(`${prefix}…`);
  });
});

describe("RSS summary footers", () => {
  it.each(["Discussion | Link", "Discussion · Link", "DISCUSSION|LINK"])("strips the complete %s pair from a tagline", footer => {
    expect(summaryText(`Keep the discussion and share the link. ${footer}`, "rss"))
      .toBe("Keep the discussion and share the link.");
  });

  it.each([
    ["Tagline without punctuation<br><a href='/comments'>Comments</a>", "Tagline without punctuation"],
    ["A short tagline | Comments", "A short tagline"],
    ["A short tagline. Comments", "A short tagline."],
    ["Comments", ""],
  ])("removes an isolated comment footer from %s", (summary, expected) => {
    expect(summaryText(summary, "rss")).toBe(expected);
  });

  it.each([
    "Join the discussion or send the link",
    "We track reader comments",
    "This Discussion | Link label appears in the settings.",
    "PostDiscussion | Link",
  ])("preserves prose in %s", summary => {
    expect(summaryText(summary, "rss")).toBe(summary);
  });

  it("strips the footer before the 1200-character cutoff and keeps the JSON summary contract", () => {
    const body = "a".repeat(1196);
    expect(summaryText(body + " Discussion | Link", "rss")).toBe(body);
    expect(summaryText("Product note. Comments", "json")).toBe("Product note. Comments");
  });

  it.each([
    ["索尼无线降噪耳机国行正式发售。&lt;a href=&#34;/post&#34;&gt;查看全文&lt;/a&gt;", "索尼无线降噪耳机国行正式发售。"],
    ["我们下期再见！&gt; ...&lt;a href='/post'&gt;查看全文&lt;/a&gt;", "我们下期再见！"],
    ["[真人秀]魔鬼的计谋：死 ...&lt;a href='/post'&gt;查看全文&lt;/a&gt;", "[真人秀]魔鬼的计谋：死…"],
    ["在网页右上角点击这里即可查看全文", "在网页右上角点击这里即可查看全文"],
  ])("removes the isolated RSS navigation text from %s", (raw, expected) => {
    expect(summaryText(raw, "rss")).toBe(expected);
  });
});
