import { afterEach, describe, expect, it, vi } from "vitest";
import { createSignal, type JSX } from "solid-js";
import { render } from "solid-js/web";
import remarkGfm from "remark-gfm";
import remarkParse from "remark-parse";
import { unified, type Pluggable } from "unified";
import { Block } from "../src/block";
import { defaultRehypePlugins, Streamdown } from "../src/streamdown";
import { parseMarkdownTree } from "../src/parser";
import type { Element, Root } from "hast";
import { cjk, createCjkPlugin } from "../src/plugins/cjk";

const cleanups: (() => void)[] = [];
function mount(ui: () => JSX.Element) {
  const container = document.createElement("div");
  document.body.append(container);
  const dispose = render(ui, container);
  cleanups.push(() => {
    dispose();
    container.remove();
  });
  return container;
}
afterEach(() => {
  cleanups.splice(0).forEach((f) => f());
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
const tick = (ms = 5) => new Promise((resolve) => setTimeout(resolve, ms));

// Streamdown 2.8.3 reference: vercel/streamdown tag streamdown@2.8.3 (18addc5).

describe("2.8.2 remend 1.5.2 streaming links (#805, #790)", () => {
  it("closes emphasis opened before a streaming link", async () => {
    const container = mount(() => (
      <Streamdown isAnimating>{"**see [docs](https://exa"}</Streamdown>
    ));
    await tick();
    const strong = container.querySelector('[data-streamdown="strong"]');
    expect(strong?.textContent).toBe("see docs");
    expect(
      strong?.querySelector('[data-streamdown="link"][data-incomplete="true"]'),
    ).not.toBeNull();
    expect(container.textContent).not.toContain("**");
  });

  it("keeps a link open until its real closing parenthesis", async () => {
    const container = mount(() => (
      <Streamdown isAnimating>
        {"See [Pi](https://en.wikipedia.org/wiki/Pi_(constant)"}
      </Streamdown>
    ));
    await tick();
    expect(container.textContent).toBe("See Pi");
    expect(container.textContent).not.toContain("](");
  });
});

describe("2.8.3 incomplete images with rehype-harden 1.1.11 (#825)", () => {
  it("passes the placeholder and then the completed URL to a custom image renderer", async () => {
    const [text, setText] = createSignal("![logo](https://exam");
    const components = {
      img: (props: { alt?: string; src?: string }) => (
        <span data-src={props.src}>{props.alt}</span>
      ),
    };
    const container = mount(() => (
      <Streamdown components={components} mode="streaming">
        {text()}
      </Streamdown>
    ));
    await tick();

    const pending = container.querySelector("[data-src]");
    expect(pending?.getAttribute("data-src")).toBe(
      "streamdown:incomplete-image",
    );
    expect(pending?.textContent).toBe("logo");
    expect(container.querySelector("img")).toBeNull();

    setText("![logo](https://example.com/logo.png)");
    await tick();
    expect(
      container.querySelector("[data-src]")?.getAttribute("data-src"),
    ).toBe("https://example.com/logo.png");
  });

  it("keeps the default loading placeholder while an image streams", async () => {
    const container = mount(() => (
      <Streamdown mode="streaming">{"![logo](https://exam"}</Streamdown>
    ));
    await tick();
    expect(
      container.querySelector('[data-streamdown="image-placeholder"]'),
    ).not.toBeNull();
    expect(container.querySelector("img")).toBeNull();
  });
});

describe("2.8.3 CJK singleTilde (#812)", () => {
  const markdown = "~単語~ and ~~二重~~";
  const struck = (container: Element) =>
    Array.from(container.querySelectorAll("del"), (del) => del.textContent);

  it("preserves single tildes as text in the plugin pipeline", async () => {
    const plugin = createCjkPlugin({ singleTilde: false });
    expect(plugin.singleTilde).toBe(false);
    const processor = unified()
      .use(remarkParse)
      .use(plugin.remarkPluginsBefore)
      .use(remarkGfm, { singleTilde: false })
      .use(plugin.remarkPluginsAfter);
    const tree = await processor.run(processor.parse(markdown));
    expect(tree).toMatchObject({
      type: "root",
      children: [
        {
          type: "paragraph",
          children: [
            { type: "text", value: "~単語~ and " },
            { type: "delete", children: [{ type: "text", value: "二重" }] },
          ],
        },
      ],
    });
  });

  it("omits singleTilde from plugins that do not set it", () => {
    expect(cjk).not.toHaveProperty("singleTilde");
    expect(createCjkPlugin({ singleTilde: undefined })).not.toHaveProperty(
      "singleTilde",
    );
  });

  it.each<[string, typeof cjk]>([
    ["the default plugin", cjk],
    ["an undefined option", createCjkPlugin({ singleTilde: undefined })],
    ["an enabled option", createCjkPlugin({ singleTilde: true })],
  ])("strikes through both words with %s", async (_name, plugin) => {
    const container = mount(() => (
      <Streamdown mode="static" plugins={{ cjk: plugin }}>
        {markdown}
      </Streamdown>
    ));
    await tick();
    expect(struck(container)).toEqual(["単語", "二重"]);
  });

  it.each<[string, Pluggable[] | undefined]>([
    ["default GFM", undefined],
    ["a bare GFM plugin", [remarkGfm]],
    [
      "a GFM tuple with conflicting options",
      [[remarkGfm, Object.freeze({ singleTilde: true }), "extra argument"]],
    ],
    ["a GFM tuple enabled with true", [[remarkGfm, true]]],
    ["a GFM tuple with null options", [[remarkGfm, null]]],
  ])("preserves single tildes with %s", async (_name, remarkPlugins) => {
    if (remarkPlugins) {
      for (const plugin of remarkPlugins) {
        if (Array.isArray(plugin)) Object.freeze(plugin);
      }
      Object.freeze(remarkPlugins);
    }
    const container = mount(() => (
      <Streamdown
        mode="static"
        plugins={{ cjk: createCjkPlugin({ singleTilde: false }) }}
        remarkPlugins={remarkPlugins}
      >
        {markdown}
      </Streamdown>
    ));
    await tick();
    expect(container.textContent).toBe("~単語~ and 二重");
    expect(struck(container)).toEqual(["二重"]);
  });

  it.each<[string, Pluggable[]]>([
    ["absent", []],
    ["disabled", [[remarkGfm, false]]],
  ])("keeps tildes and URLs literal with GFM %s", async (_name, gfm) => {
    const content = "~単語~ and https://example.com";
    const container = mount(() => (
      <Streamdown
        mode="static"
        plugins={{ cjk: createCjkPlugin({ singleTilde: false }) }}
        remarkPlugins={gfm}
      >
        {content}
      </Streamdown>
    ));
    await tick();
    expect(container.textContent).toBe(content);
    expect(container.querySelector("a, del")).toBeNull();
  });

  it("does not override GFM in a preset", async () => {
    const container = mount(() => (
      <Streamdown
        mode="static"
        plugins={{ cjk: createCjkPlugin({ singleTilde: false }) }}
        remarkPlugins={[{ plugins: [remarkGfm] }]}
      >
        {markdown}
      </Streamdown>
    ));
    await tick();
    expect(struck(container)).toEqual(["単語", "二重"]);
  });

  it("does not share a processor between singleTilde settings", async () => {
    const on = mount(() => (
      <Streamdown mode="static" plugins={{ cjk }}>
        {markdown}
      </Streamdown>
    ));
    const off = mount(() => (
      <Streamdown
        mode="static"
        plugins={{ cjk: createCjkPlugin({ singleTilde: false }) }}
      >
        {markdown}
      </Streamdown>
    ));
    await tick();
    expect(struck(on)).toEqual(["単語", "二重"]);
    expect(struck(off)).toEqual(["二重"]);
  });
});

describe("2.8.2 block dir without wrappers (#799)", () => {
  const rootOf = (container: Element) =>
    container.firstElementChild as HTMLElement;

  it("puts dir on the root container without a wrapper in streaming mode", async () => {
    const container = mount(() => (
      <Streamdown dir="rtl">{"مرحبا\n\nبالعالم\n\n- واحد\n- اثنان"}</Streamdown>
    ));
    await tick();
    const root = rootOf(container);
    const children = Array.from(root.children) as HTMLElement[];
    expect(root.getAttribute("dir")).toBe("rtl");
    expect(children.map((el) => el.tagName)).toEqual(["P", "P", "UL"]);
    for (const el of children) expect(el.style.display).not.toBe("contents");
  });

  it('keeps standalone images and tables as direct children of the root with dir="rtl"', async () => {
    const container = mount(() => (
      <Streamdown dir="rtl">
        {
          "![صورة](https://example.com/pic.png)\n\n| English | عربي |\n| --- | --- |\n| Hello | مرحبا |"
        }
      </Streamdown>
    ));
    await tick();
    const root = rootOf(container);
    expect(root.getAttribute("dir")).toBe("rtl");
    expect(Array.from(root.children)).toEqual([
      container.querySelector('[data-streamdown="image-wrapper"]'),
      container.querySelector('[data-streamdown="table-wrapper"]'),
    ]);
  });

  it.each([
    ["rtl", "| المنتج | السعر |\n| --- | --- |\n| كتاب | ٢٥ |"],
    ["ltr", "| Product | Price |\n| --- | --- |\n| Book | 25 |"],
  ])('applies %s to the table wrapper with dir="auto"', async (dir, md) => {
    const container = mount(() => <Streamdown dir="auto">{md}</Streamdown>);
    await tick();
    expect(
      container
        .querySelector('[data-streamdown="table-wrapper"]')
        ?.getAttribute("dir"),
    ).toBe(dir);
  });

  it.each([
    ["rtl", "![صورة](https://example.com/pic.png)"],
    ["ltr", "![A photo](https://example.com/pic.png)"],
  ])('applies %s to standalone images with dir="auto"', async (dir, md) => {
    const container = mount(() => <Streamdown dir="auto">{md}</Streamdown>);
    await tick();
    expect(
      container
        .querySelector('[data-streamdown="image-wrapper"]')
        ?.getAttribute("dir"),
    ).toBe(dir);
  });

  it("applies dir to a standalone image when Block is used directly", async () => {
    const container = mount(() => (
      <Block
        content={"![صورة](https://example.com/pic.png)"}
        dir="rtl"
        index={0}
        isIncomplete={false}
        shouldNormalizeHtmlIndentation={false}
        shouldParseIncompleteMarkdown={false}
      />
    ));
    await tick();
    expect(
      container
        .querySelector('[data-streamdown="image-wrapper"]')
        ?.getAttribute("dir"),
    ).toBe("rtl");
  });

  it('keeps blocks as direct children of the root with dir="auto"', async () => {
    const container = mount(() => (
      <Streamdown dir="auto">{"Hello\n\nمرحبا"}</Streamdown>
    ));
    await tick();
    const children = Array.from(rootOf(container).children);
    expect(children.map((el) => el.tagName)).toEqual(["P", "P"]);
    expect(children.map((el) => el.getAttribute("dir"))).toEqual([
      "ltr",
      "rtl",
    ]);
  });

  it("does not override a dir an element already carries", async () => {
    const container = mount(() => (
      <Streamdown dir="rtl">{'<p dir="ltr">Hello</p>\n\nمرحبا'}</Streamdown>
    ));
    await tick();
    const children = Array.from(rootOf(container).children);
    expect(children.map((el) => el.getAttribute("dir"))).toEqual([
      "ltr",
      "rtl",
    ]);
  });
});

describe("2.8.3 rehype-harden >= 1.1.10 keeps source positions", () => {
  // rehype-harden 1.1.10+ rebuilds every node without `position` or `data`.
  // Solid's reveal keys characters by source offset, so losing positions makes
  // characters restart their fade on structural rewrites.
  const native = {
    streamdownDefaults: true,
    defaultRehypePlugins: Object.values(defaultRehypePlugins),
  };

  it("keeps positions on elements and text after the default pipeline", () => {
    const tree = parseMarkdownTree("Hello *world*\n\n- item", native);
    const paragraph = tree.children[0] as Element;
    const emphasis = paragraph.children[1] as Element;
    expect(paragraph.position?.start.offset).toBe(0);
    expect(emphasis.tagName).toBe("em");
    expect(emphasis.position?.start.offset).toBe(6);
    expect(emphasis.children[0]?.position?.start.offset).toBe(7);
    const list = tree.children.find(
      (node) => node.type === "element" && node.tagName === "ul",
    ) as Element;
    expect(list.position?.start.offset).toBe(15);
  });

  it("keeps data set by a rehype plugin that runs before hardening", () => {
    const tag = () => (tree: Root) => {
      (tree.children[0] as Element).data = { tagged: true } as never;
    };
    const { harden, ...beforeHarden } = defaultRehypePlugins;
    const tree = parseMarkdownTree("Hello", {
      ...native,
      rehypePlugins: [...Object.values(beforeHarden), tag, harden!],
    });
    expect((tree.children[0] as Element).data).toEqual({ tagged: true });
  });

  it("still blocks unsafe links", () => {
    const tree = parseMarkdownTree("[a](javascript:alert(1)) b", native);
    const paragraph = tree.children[0] as Element;
    expect(
      paragraph.children.some(
        (node) => node.type === "element" && node.tagName === "a",
      ),
    ).toBe(false);
    expect(paragraph.position?.start.offset).toBe(0);
  });

  it("keys animated characters by source offset", async () => {
    const container = mount(() => (
      <Streamdown animated isAnimating>
        {"Hello *world*"}
      </Streamdown>
    ));
    await tick();
    const keys = Array.from(
      container.querySelectorAll("[data-sd-animate]"),
      (node) => node.getAttribute("data-sd-key"),
    );
    expect(keys.length).toBeGreaterThan(0);
    for (const key of keys) expect(key).toMatch(/^source:/);
  });
});
