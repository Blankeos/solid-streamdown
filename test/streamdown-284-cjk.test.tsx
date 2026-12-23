// Streamdown 2.8.4 reference: @streamdown/cjk 1.0.8, vercel/streamdown
// 91c047d, 1d7f7fa (#836) and #822. Ports the new cases of
// packages/streamdown-cjk/__tests__/index.test.ts and
// packages/streamdown/__tests__/cjk-friendly.test.tsx.
import type { Link, Paragraph, PhrasingContent, Root, Text } from "mdast";
import remarkGfm from "remark-gfm";
import remarkParse from "remark-parse";
import { unified } from "unified";
import { visit } from "unist-util-visit";
import { afterEach, describe, expect, it } from "vitest";
import type { JSX } from "solid-js";
import { render as renderSolid } from "solid-js/web";
import { cjk, createCjkPlugin } from "../src/plugins/cjk";
import { Streamdown } from "../src/streamdown";

const CJK_COMMA_OR_FULL_STOP = /[、。]/;

const cleanups: (() => void)[] = [];
function mount(ui: () => JSX.Element) {
  const container = document.createElement("div");
  document.body.append(container);
  const dispose = renderSolid(ui, container);
  cleanups.push(() => {
    dispose();
    container.remove();
  });
  return container;
}
afterEach(() => cleanups.splice(0).forEach((cleanup) => cleanup()));

const getLinks = (tree: Root): Link[] => {
  const links: Link[] = [];
  visit(tree, "link", (node: Link) => {
    links.push(node);
  });
  return links;
};
const getTexts = (tree: Root): Text[] => {
  const texts: Text[] = [];
  visit(tree, "text", (node: Text) => {
    texts.push(node);
  });
  return texts;
};

describe("2.8.4 CJK autolink boundary splitting", () => {
  const processMarkdown = async (markdown: string) => {
    const [autolinkBoundaryPlugin] = cjk.remarkPluginsAfter;
    const processor = unified()
      .use(remarkParse)
      .use(remarkGfm)
      .use([autolinkBoundaryPlugin!]);
    return (await processor.run(processor.parse(markdown))) as Root;
  };

  it.each([
    ["***", ""],
    ["___", ""],
    ["~~~", ""],
    ["*_", "*"],
    ["_*", "_"],
    ["*~", "*"],
    ["~*", "~"],
  ])(
    "should trim only the final same-marker run (case %#)",
    async (delimiters, retained) => {
      const tree = await processMarkdown(
        `https://example.com/a${delimiters}、続き`,
      );
      expect(getLinks(tree).map((link) => link.url)).toEqual([
        `https://example.com/a${retained}`,
      ]);
      expect(
        getTexts(tree)
          .map((text) => text.value)
          .join(""),
      ).toBe(`https://example.com/a${delimiters}、続き`);
    },
  );

  it.each([
    ["**www.**；结束", []],
    ["**www.invalid_**；结束", []],
    ["https://test.com/path/**；结束", ["https://test.com/path/**"]],
    [
      "https://test.com/**https://other.com/**。",
      ["https://test.com/**https://other.com/**"],
    ],
  ])("should apply GFM text autolinking to %s", async (trailing, urls) => {
    const markdown = `https://example.com；${trailing}`;
    const tree = await processMarkdown(markdown);
    expect(getLinks(tree).map((link) => link.url)).toEqual([
      "https://example.com",
      ...urls,
    ]);
    expect(
      getTexts(tree)
        .map((text) => text.value)
        .join(""),
    ).toBe(markdown);
  });
});

describe("2.8.4 CJK autolink boundary transform (#822)", () => {
  const getPluginTransform = () => {
    const plugin = cjk.remarkPluginsAfter[0] as () => (tree: Root) => void;
    return plugin();
  };
  const linkTree = (label: string): Root => ({
    type: "root",
    children: [
      {
        type: "paragraph",
        children: [
          {
            type: "link",
            url: label,
            children: [{ type: "text", value: label }],
          },
        ],
      },
    ],
  });

  it.each(["*", "_", "~"])(
    "should split long non-trailing %s runs without backtracking",
    (marker) => {
      const transform = getPluginTransform();
      for (const length of [25_000, 50_000, 100_000]) {
        const head = `https://example.com/${marker.repeat(length)}a`;
        const tree = linkTree(`${head}、続き`);
        const start = performance.now();
        transform(tree);
        const elapsed = performance.now() - start;
        expect((tree.children[0] as Paragraph).children).toEqual([
          {
            type: "link",
            url: head,
            children: [{ type: "text", value: head }],
          },
          { type: "text", value: "、" },
          { type: "text", value: "続き" },
        ]);
        // A generous ceiling: the former quadratic regex takes seconds here.
        expect(elapsed).toBeLessThan(1000);
      }
    },
  );

  it.each(["*", "_", "~"])(
    "should extract a long trailing %s run",
    (marker) => {
      const transform = getPluginTransform();
      const closing = marker.repeat(100_000);
      const head = "https://example.com/a";
      const tree = linkTree(`${head}${closing}、続き`);
      transform(tree);
      expect((tree.children[0] as Paragraph).children).toEqual([
        { type: "link", url: head, children: [{ type: "text", value: head }] },
        { type: "text", value: closing },
        { type: "text", value: "、" },
        { type: "text", value: "続き" },
      ]);
    },
  );
});

describe("2.8.4 emphasis around autolinks before CJK punctuation", () => {
  const processor = unified()
    .use(remarkParse)
    .use(cjk.remarkPluginsBefore)
    .use(remarkGfm)
    .use(cjk.remarkPluginsAfter);

  // Adjacent text nodes are merged so the split pieces compare equal to a
  // single text node from the parser
  const shape = (node: Root | PhrasingContent | Paragraph): string => {
    if (node.type === "text") return JSON.stringify(node.value);
    const children: string[] = [];
    let text = "";
    for (const child of "children" in node ? node.children : []) {
      if (child.type === "text") {
        text += child.value;
        continue;
      }
      if (text) {
        children.push(JSON.stringify(text));
        text = "";
      }
      children.push(shape(child as PhrasingContent));
    }
    if (text) children.push(JSON.stringify(text));
    const url = node.type === "link" ? `<${node.url}>` : "";
    return `${node.type}${url}(${children.join(",")})`;
  };
  const render = (markdown: string) =>
    shape(processor.runSync(processor.parse(markdown), markdown) as Root);

  // GFM parses these correctly when a space separates the closing delimiter
  // from the punctuation, so that output, minus the space, is the expectation
  it.each([
    "日本語版は **https://example.com/**、英語版は別ページです。",
    "見て *https://example.com/*、次",
    "見て __https://example.com/__、次",
    "見て ***https://example.com/***、次",
    "見て ***https://example.com/**、次",
    "見て ~~https://example.com/~~、次",
    "見て ~https://example.com/~、次",
    "見て **www.example.com/**、次",
    "は**https://example.com/**、次",
    "see **https://example.com/a**。次",
    "は__https://example.com/__、次",
    "foo__https://example.com/__、次",
    "見て \\*\\*https://example.com/**、次",
    "見て https://example.com/**、次",
  ])(
    "should parse %s like GFM does with a space before the punctuation",
    (markdown) => {
      const boundary = CJK_COMMA_OR_FULL_STOP.exec(markdown)?.index ?? -1;
      const spaced = `${markdown.slice(0, boundary)} ${markdown.slice(boundary)}`;
      const expected = render(spaced).replace(
        ` ${markdown[boundary]}`,
        markdown[boundary]!,
      );
      expect(render(markdown)).toBe(expected);
    },
  );

  it.each([
    "**https://example.com/a**、**https://example.com/b**。",
    "https://example.com；__https://test.com__；*www.other.com/docs*。结束",
    "https://example.com、~~https://test.com/~~、~https://other.com/~。",
    "https://example.com、foo__https://test.com/__、次",
    "https://example.com、***https://test.com/**、次",
    "https://example.com、、**https://test.com/a_(b_(c))**；；次",
  ])(
    "keeps delimiters out of subsequent URL destinations in %s",
    (markdown) => {
      const spaced = markdown.replaceAll(/([、；。])/g, " $1");
      expect(render(markdown)).toBe(
        render(spaced).replaceAll(/ ([、；。])/g, "$1"),
      );
    },
  );

  it("keeps an escaped opener literal before a subsequent URL", () => {
    const result = render("https://example.com、\\*https://test.com/*、次");
    expect(result).toContain('link<https://test.com/>("https://test.com/")');
    expect(result).not.toContain("emphasis(");
  });

  it("should strike through an autolink between single tildes by default", () => {
    expect(render("見て ~https://example.com/~、次")).toBe(
      'root(paragraph("見て ",delete(link<https://example.com/>("https://example.com/")),"、次"))',
    );
  });

  it("should leave single tildes literal when singleTilde is false", () => {
    const plugin = createCjkPlugin({ singleTilde: false });
    const noSingleTilde = unified()
      .use(remarkParse)
      .use(plugin.remarkPluginsBefore)
      .use(remarkGfm, { singleTilde: false })
      .use(plugin.remarkPluginsAfter);
    const run = (markdown: string) =>
      shape(
        noSingleTilde.runSync(noSingleTilde.parse(markdown), markdown) as Root,
      );
    expect(run("見て ~https://example.com/~、次")).toBe(
      'root(paragraph("見て ~",link<https://example.com/>("https://example.com/"),"~、次"))',
    );
    expect(run("https://example.com、~https://test.com/~、次")).toBe(
      'root(paragraph(link<https://example.com>("https://example.com"),"、~",link<https://test.com/>("https://test.com/"),"~、次"))',
    );
  });
});

describe("2.8.4 Streamdown CJK autolinks (91c047d)", () => {
  // The streaming case also needs remend's cjkAutolinkBoundary, which the
  // Streamdown component turns on with plugins.cjk; static rendering covers
  // the plugin side alone.
  it("keeps bold around an autolink followed by CJK punctuation", () => {
    const container = mount(() => (
      <Streamdown
        linkSafety={{ enabled: false }}
        mode="static"
        plugins={{ cjk }}
      >
        {"日本語版は **https://example.com/**、英語版は別ページです。"}
      </Streamdown>
    ));
    const link = container.querySelector(
      '[data-streamdown="strong"] > [data-streamdown="link"]',
    );
    expect(link?.getAttribute("href")).toBe("https://example.com/");
    expect(container.textContent).toBe(
      "日本語版は https://example.com/、英語版は別ページです。",
    );
  });

  it("keeps URLs past CJK punctuation intact while streaming without the plugin", () => {
    const content = "見て https://example.com/a、_next";
    const container = mount(() => (
      <Streamdown linkSafety={{ enabled: false }} mode="streaming">
        {content}
      </Streamdown>
    ));
    const link = container.querySelector('[data-streamdown="link"]');
    expect(link?.textContent).toBe("https://example.com/a、_next");
    expect(container.textContent).toBe(content);
  });
});
