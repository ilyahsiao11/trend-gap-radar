import { describe, expect, it } from "vitest";
import { plainText } from "./normalize";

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
});
