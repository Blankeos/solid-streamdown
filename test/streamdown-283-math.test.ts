import katex from "katex";
import rehypeStringify from "rehype-stringify";
import remarkParse from "remark-parse";
import remarkRehype from "remark-rehype";
import { unified } from "unified";
import { describe, expect, it } from "vitest";
import { createMathPlugin, type MathPluginOptions } from "../src/plugins/math";

// @streamdown/math 1.1.0 reference: vercel/streamdown ba57310 (#801),
// packages/streamdown-math/__tests__/index.test.ts.
function process(markdown: string, options: MathPluginOptions = {}) {
  const plugin = createMathPlugin(options);
  const file = unified()
    .use(remarkParse)
    .use([plugin.remarkPlugin])
    .use(remarkRehype)
    .use([plugin.rehypePlugin])
    .use(rehypeStringify)
    .processSync(markdown);

  return { file, html: String(file) };
}

describe("1.1.0 math plugin (#801)", () => {
  it("renders with KaTeX 0.19.1 or later (GHSA-238p-pmpm-9mq7)", () => {
    const [major, minor, patch] = katex.version.split(".").map(Number);
    expect(major === 0 && (minor ?? 0) >= 19).toBe(true);
    if (minor === 19) expect(patch).toBeGreaterThanOrEqual(1);
    // KaTeX 0.18+ prefixed its internal CSS classes; output must match the
    // stylesheet consumers import from the same version.
    expect(process("$$\nx^2\n$$").html).toContain(
      katex.renderToString("x^2", { displayMode: true }).slice(0, 40),
    );
  });

  it("renders inline math with double dollars", () => {
    const { html } = process("a $$x$$ b");
    expect(html).toContain('class="katex"');
  });

  it("renders block math", () => {
    const { html } = process("$$\nx^2\n$$");
    expect(html).toContain("katex-display");
  });

  it("renders single dollar text math when enabled", () => {
    const { html } = process("a $x$ b", { singleDollarTextMath: true });
    expect(html).toContain('class="katex"');
  });

  it("does not treat single dollars as math by default", () => {
    const { html } = process("a $x$ b");
    expect(html).not.toContain('class="katex"');
    expect(html).toContain("$x$");
  });

  it("renders invalid LaTeX with errorColor without throwing", () => {
    const { file, html } = process("$$\\notarealcommand$$", {
      errorColor: "#ff0000",
    });
    expect(html).toContain("#ff0000");
    expect(html).toContain("\\notarealcommand");
    expect(file.messages.length).toBeGreaterThan(0);
  });

  it("does not treat dollars inside inline code as math", () => {
    const { html } = process("`$$x$$`");
    expect(html).not.toContain('class="katex"');
    expect(html).toContain("$$x$$");
  });

  it("handles an unclosed math block without throwing", () => {
    expect(() => process("$$\nx^2")).not.toThrow();

    const { html } = process("$$\nx^2");
    expect(html).toContain("katex");
  });

  it("renders inline math inside a list item", () => {
    const { html } = process("- a $$x$$ b");
    expect(html).toContain("<li>");
    expect(html).toContain('class="katex"');
  });

  it("renders block math inside a blockquote", () => {
    const { html } = process("> $$\n> x^2\n> $$");
    expect(html).toContain("<blockquote>");
    expect(html).toContain("katex-display");
  });
});
