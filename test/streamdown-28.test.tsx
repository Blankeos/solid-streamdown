import { afterEach, describe, expect, it, vi } from "vitest";
import { createSignal, type JSX } from "solid-js";
import { render } from "solid-js/web";
import type { Link, Root as MdastRoot, Text } from "mdast";
import remarkGfm from "remark-gfm";
import remarkParse from "remark-parse";
import { unified } from "unified";
import { visit } from "unist-util-visit";
import remend from "remend";
import { Streamdown } from "../src/stream-markdown";
import { detectTextDirection } from "../src/detect-direction";
import { createCn } from "../src/ui-utils";
import { defaultComponents } from "../src/public-components";
import { cjk, createCjkPlugin } from "../src/plugins/cjk";
import { parseMarkdownIntoBlocks } from "../src/utils/parse-blocks";
import type { CustomRendererProps } from "../src/plugin-types";
import type { Components } from "../src/types";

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
const hrefs = (container: Element) =>
  Array.from(container.querySelectorAll("a"), (link) =>
    link.getAttribute("href"),
  );

// Streamdown 2.8.1 reference: vercel/streamdown tag streamdown@2.8.1 (9e8fb51).

describe("2.8.0 codeBlockRawLanguages (#614)", () => {
  const DIAGRAM = "┌──┐\n│hi│\n└──┘";
  const fence = `\`\`\`ascii\n${DIAGRAM}\n\`\`\``;

  it("renders matching languages verbatim without code block chrome", async () => {
    const container = mount(() => (
      <Streamdown codeBlockRawLanguages={["ascii"]}>{fence}</Streamdown>
    ));
    await tick();
    const raw = container.querySelector('[data-streamdown="raw-code-block"]');
    expect(raw).toBeTruthy();
    expect(raw?.tagName).toBe("PRE");
    expect(raw?.textContent).toContain(DIAGRAM);
    expect(raw?.getAttribute("data-language")).toBe("ascii");
    expect(
      container.querySelector('[data-streamdown="code-block"]'),
    ).toBeNull();
  });

  it("disables ligatures and preserves whitespace", async () => {
    const container = mount(() => (
      <Streamdown codeBlockRawLanguages={["ascii"]}>{fence}</Streamdown>
    ));
    await tick();
    const raw = container.querySelector<HTMLElement>(
      '[data-streamdown="raw-code-block"]',
    );
    expect(raw?.style.whiteSpace).toBe("pre");
    expect(raw?.style.fontVariantLigatures).toBe("none");
  });

  it("does not affect languages that are not listed or an omitted option", async () => {
    const container = mount(() => (
      <>
        <Streamdown codeBlockRawLanguages={["ascii"]}>
          {"```js\nconst a = 1;\n```"}
        </Streamdown>
        <Streamdown>{fence}</Streamdown>
      </>
    ));
    await tick();
    expect(
      container.querySelectorAll('[data-streamdown="code-block"]'),
    ).toHaveLength(2);
    expect(
      container.querySelector('[data-streamdown="raw-code-block"]'),
    ).toBeNull();
  });

  it("lets custom renderers take precedence", async () => {
    const Custom = (props: CustomRendererProps) => (
      <div data-testid="custom">{props.code}</div>
    );
    const container = mount(() => (
      <Streamdown
        codeBlockRawLanguages={["ascii"]}
        plugins={{ renderers: [{ language: "ascii", component: Custom }] }}
      >
        {fence}
      </Streamdown>
    ));
    await tick();
    expect(container.querySelector('[data-testid="custom"]')).toBeTruthy();
    expect(
      container.querySelector('[data-streamdown="raw-code-block"]'),
    ).toBeNull();
  });

  it("marks the block incomplete while streaming", async () => {
    const container = mount(() => (
      <Streamdown codeBlockRawLanguages={["ascii"]} isAnimating>
        {"```ascii\n┌──┐\n│hi"}
      </Streamdown>
    ));
    await tick();
    const raw = container.querySelector('[data-streamdown="raw-code-block"]');
    expect(raw).toBeTruthy();
    expect(raw?.getAttribute("data-incomplete")).toBe("true");
  });

  it("reacts to codeBlockRawLanguages changes", async () => {
    const [languages, setLanguages] = createSignal<string[] | undefined>();
    const container = mount(() => (
      <Streamdown codeBlockRawLanguages={languages()}>{fence}</Streamdown>
    ));
    await tick();
    expect(
      container.querySelector('[data-streamdown="raw-code-block"]'),
    ).toBeNull();
    setLanguages(["ascii"]);
    await tick();
    expect(
      container.querySelector('[data-streamdown="raw-code-block"]'),
    ).toBeTruthy();
  });
});

describe("2.8.0 code download extension (#712)", () => {
  const download = async (language: string) => {
    const names: string[] = [];
    Object.assign(URL, {
      createObjectURL: () => "blob:x",
      revokeObjectURL: () => {},
    });
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      names.push(this.download);
    });
    const container = mount(() => (
      <Streamdown>{`\`\`\`${language}\ncode\n\`\`\``}</Streamdown>
    ));
    await tick(20);
    container
      .querySelector<HTMLButtonElement>(
        '[data-streamdown="code-block-download-button"]',
      )!
      .click();
    return names[0];
  };
  it.each([
    ["Python", "file.py"],
    ["JSON", "file.json"],
    ["TypeScript", "file.ts"],
  ])("matches the %j language case-insensitively", async (language, name) => {
    expect(await download(language)).toBe(name);
  });
  it.each(["constructor", "toString", "__proto__"])(
    "uses .txt for the %j language",
    async (language) => {
      expect(await download(language)).toBe("file.txt");
    },
  );
});

describe("2.8.0 text direction counts only letters (#721)", () => {
  it.each([
    ["Call ٠٥٠١٢٣٤٥٦٧ today", "ltr"],
    ["Invoice ۱۴۰۳/۰۵/۲۱", "ltr"],
    ["Read בְּרֵאשִׁית aloud", "ltr"],
    ["Word كِتَابٌ", "ltr"],
    ["٣ abc אבג", "ltr"],
    ["בְּרֵאשִׁית", "rtl"],
    ["كِتَابٌ", "rtl"],
    ["السعر ٢٥ ريال", "rtl"],
    ["٢٠٢٤", "rtl"],
    ["۲۵٪", "rtl"],
  ])("detects %j as %s", (text, dir) => {
    expect(detectTextDirection(text)).toBe(dir);
  });
  it("gives text the same direction with and without vowel marks", () => {
    expect(detectTextDirection("Word كِتَابٌ")).toBe(
      detectTextDirection("Word كتاب"),
    );
  });
  it("ignores Arabic digits and vowel marks per block in both modes", () => {
    for (const mode of ["static", "streaming"] as const) {
      const container = mount(() => (
        <Streamdown dir="auto" mode={mode}>
          {"Call ٠٥٠١٢٣٤٥٦٧ today\n\nWord كِتَابٌ"}
        </Streamdown>
      ));
      const dirs = Array.from(
        container.querySelectorAll("p"),
        (p) => p.closest("[dir]")?.getAttribute("dir") ?? null,
      );
      expect(dirs).toEqual(["ltr", "ltr"]);
    }
  });
  it("keeps table cells with only Arabic digits RTL in static mode", () => {
    const container = mount(() => (
      <Streamdown dir="auto" mode="static">
        {"| المنتج | السعر |\n| --- | --- |\n| كتاب | ٢٥ |"}
      </Streamdown>
    ));
    const cells = container.querySelectorAll("td");
    expect(cells[1]?.textContent).toBe("٢٥");
    expect(cells[1]?.getAttribute("dir")).toBe("rtl");
  });
});

describe("2.8.0 logical classes mirror in RTL (#654)", () => {
  const cn = createCn();
  it.each([
    ["ps-4", "pl-8", "pl-8"],
    ["pl-4", "ps-2", "ps-2"],
    ["pe-4", "pr-2", "pr-2"],
    ["ms-1", "ml-3", "ml-3"],
    ["me-1", "mr-3", "mr-3"],
    ["border-s-4", "border-l-2", "border-l-2"],
    ["border-l-4", "border-s-2", "border-s-2"],
    ["end-0", "right-2", "right-2"],
    ["start-0", "left-2", "left-2"],
    ["text-start", "text-left", "text-left"],
  ])('cn("%s", "%s") === "%s"', (base, override, expected) => {
    expect(cn(base, override)).toBe(expected);
  });
  it.each([
    ["ps-4", "pt-2"],
    ["ps-4", "mr-2"],
    ["border-s-4", "pl-2"],
    ["end-0", "top-2"],
    ["border-s-4", "border-muted"],
  ])('cn("%s", "%s") keeps both', (a, b) => {
    expect(cn(a, b)).toBe(`${a} ${b}`);
  });
  it("keeps a narrow logical utility after a broad axis, like the physical one", () => {
    expect(cn("px-4", "ps-2")).toBe("px-4 ps-2");
    expect(cn("px-4", "pl-2")).toBe("px-4 pl-2");
  });
  it("uses logical classes on lists, table headers and blockquotes", () => {
    const container = mount(() => (
      <Streamdown>
        {"> quote\n\n| a |\n| - |\n| b |\n\n- one\n  1. nested"}
      </Streamdown>
    ));
    const blockquote = container.querySelector("blockquote")!;
    expect(blockquote.classList.contains("border-s-4")).toBe(true);
    expect(blockquote.classList.contains("ps-4")).toBe(true);
    expect(
      container.querySelector("th")!.classList.contains("text-start"),
    ).toBe(true);
    expect(container.querySelector("ol")!.className).toContain("[li_&]:ps-6");
    expect(container.querySelector("ul")!.className).toContain("[li_&]:ps-6");
  });
  it("lets a physical className override the logical blockquote padding", () => {
    const Blockquote = defaultComponents.blockquote;
    const container = mount(() => (
      <Blockquote className="border-l-2 pl-8">Quote text</Blockquote>
    ));
    const classes = container.querySelector("blockquote")!.classList;
    expect(classes.contains("pl-8")).toBe(true);
    expect(classes.contains("ps-4")).toBe(false);
    expect(classes.contains("border-l-2")).toBe(true);
    expect(classes.contains("border-s-4")).toBe(false);
  });
});

describe("2.8.0/2.8.1 sanitized ids and fragment links (#695, #768, #777)", () => {
  it("prefixes raw HTML ids so they cannot clobber window", () => {
    const container = mount(() => (
      <Streamdown>{'<div id="clobbered">raw</div>'}</Streamdown>
    ));
    expect(container.querySelector("#user-content-clobbered")).toBeTruthy();
    expect(container.querySelector("#clobbered")).toBeNull();
    expect((globalThis as { clobbered?: unknown }).clobbered).toBeUndefined();
  });

  it("rewrites raw HTML fragments but leaves prefixed and external links alone", () => {
    const container = mount(() => (
      <Streamdown linkSafety={{ enabled: false }} mode="static">
        {
          '<div id="details">Details</div>\n\n<a href="#details">Raw</a>\n\n[Prefixed](#user-content-details)\n\n[External](https://example.com/#details)'
        }
      </Streamdown>
    ));
    expect(container.querySelector("[id]")?.id).toBe("user-content-details");
    expect(hrefs(container)).toEqual([
      "#user-content-details",
      "#user-content-details",
      "https://example.com/#details",
    ]);
  });

  for (const mode of ["static", "streaming"] as const) {
    it(`leaves hash-route and same-page links without a clobbered target alone in ${mode} mode`, () => {
      const container = mount(() => (
        <Streamdown linkSafety={{ enabled: false }} mode={mode}>
          {"[a](#/tools/x) and [b](#section)"}
        </Streamdown>
      ));
      expect(hrefs(container)).toEqual(["#/tools/x", "#section"]);
    });
  }

  it("only rewrites links whose raw HTML target exists", () => {
    const container = mount(() => (
      <Streamdown linkSafety={{ enabled: false }}>
        {
          '<div id="details">Details</div>\n\n[Go](#details) [Route](#/tools/x) [Other](#section)'
        }
      </Streamdown>
    ));
    expect(hrefs(container)).toEqual([
      "#user-content-details",
      "#/tools/x",
      "#section",
    ]);
  });

  it("rewrites links to non-ASCII raw HTML ids across streaming blocks", () => {
    const container = mount(() => (
      <Streamdown linkSafety={{ enabled: false }}>
        {'<div id="café">Details</div>\n\n[Go](#café) [Other](#cafe)'}
      </Streamdown>
    ));
    expect(hrefs(container)).toEqual(["#user-content-caf%C3%A9", "#cafe"]);
  });

  it("decodes character references in raw HTML ids across streaming blocks", () => {
    const container = mount(() => (
      <Streamdown linkSafety={{ enabled: false }}>
        {
          '<div id="a&amp;b">One</div>\n\n<div id="caf&#233;">Two</div>\n\n[One](#a&b) [Two](#café)'
        }
      </Streamdown>
    ));
    expect(hrefs(container)).toEqual([
      "#user-content-a&b",
      "#user-content-caf%C3%A9",
    ]);
  });

  for (const count of [32, 64]) {
    it(`bounds document-wide ID work linearly for ${count} streaming blocks`, () => {
      const markdown = Array.from(
        { length: count },
        (_, index) => `<div id="linear-id-${index}">Target</div>`,
      ).join("\n\n");
      const addSpy = vi.spyOn(Set.prototype, "add");
      const stringifySpy = vi.spyOn(JSON, "stringify");
      let idInsertions = 0;
      let serializedIds = 0;
      try {
        const container = mount(() => <Streamdown>{markdown}</Streamdown>);
        expect(container.querySelectorAll("div[id]")).toHaveLength(count);
        idInsertions = addSpy.mock.calls.filter(
          ([value]) =>
            typeof value === "string" && value.startsWith("linear-id-"),
        ).length;
        serializedIds = stringifySpy.mock.results.reduce(
          (total, result) =>
            total +
            (result.type === "return" && typeof result.value === "string"
              ? [...result.value.matchAll(/linear-id-/g)].length
              : 0),
          0,
        );
      } finally {
        addSpy.mockRestore();
        stringifySpy.mockRestore();
      }
      expect(idInsertions).toBeLessThanOrEqual(count * 4);
      expect(serializedIds).toBeLessThanOrEqual(count * 4);
    });
  }

  it("does not reuse document IDs after streaming content changes", () => {
    const [markdown, setMarkdown] = createSignal(
      '[Go](#details)\n\n<div id="details">Details</div>',
    );
    const container = mount(() => (
      <Streamdown linkSafety={{ enabled: false }}>{markdown()}</Streamdown>
    ));
    expect(container.querySelector("a")?.getAttribute("href")).toBe(
      "#user-content-details",
    );
    setMarkdown('[Go](#details)\n\n<div id="other">Other</div>');
    expect(container.querySelector("a")?.getAttribute("href")).toBe("#details");
  });

  it("does not share document IDs between simultaneous renderers", () => {
    const container = mount(() => (
      <>
        <Streamdown linkSafety={{ enabled: false }}>
          {'[First](#details)\n\n<div id="details">Details</div>'}
        </Streamdown>
        <Streamdown linkSafety={{ enabled: false }}>
          {'[Second](#details)\n\n<div id="other">Other</div>'}
        </Streamdown>
      </>
    ));
    expect(hrefs(container)).toEqual(["#user-content-details", "#details"]);
  });

  it("keeps footnote references and backrefs aligned", () => {
    const container = mount(() => (
      <Streamdown linkSafety={{ enabled: false }} mode="static">
        {"Note[^1].\n\n[^1]: Details."}
      </Streamdown>
    ));
    const links = container.querySelectorAll('a[href^="#"]');
    expect(links.length).toBe(2);
    for (const link of links) {
      expect(
        container.querySelector(
          `[id="${link.getAttribute("href")!.slice(1)}"]`,
        ),
      ).toBeTruthy();
      expect(link.getAttribute("href")).not.toContain(
        "user-content-user-content-",
      );
    }
  });

  for (const mode of ["static", "streaming"] as const) {
    for (const allowedTags of [undefined, { snippet: ["id"] }]) {
      it(`keeps raw HTML targets reachable in ${mode} mode (${allowedTags ? "extended" : "default"} schema)`, () => {
        const container = mount(() => (
          <Streamdown
            allowedTags={allowedTags}
            linkSafety={{ enabled: false }}
            mode={mode}
          >
            {'<div id="details">Details</div>\n\n[Go](#details)'}
          </Streamdown>
        ));
        const target = container.querySelector("[id]");
        expect(target?.id).toBe("user-content-details");
        expect(container.querySelector("a")?.getAttribute("href")).toBe(
          `#${target?.id}`,
        );
      });
    }
  }
});

describe("2.8.0 custom components refresh without Markdown changes (#750)", () => {
  const Old = (props: { children?: JSX.Element }) => (
    <p>Old {props.children}</p>
  );
  const New = (props: { children?: JSX.Element }) => (
    <p>New {props.children}</p>
  );
  const OldCode = (props: { children?: JSX.Element }) => (
    <code>Old {props.children}</code>
  );
  const NewCode = (props: { children?: JSX.Element }) => (
    <code>New {props.children}</code>
  );
  const paragraphs = (container: Element) =>
    Array.from(container.querySelectorAll("p"), (p) => p.textContent);

  for (const mode of ["static", "streaming"] as const) {
    describe(mode, () => {
      it("replaces renderers in every unchanged block", () => {
        const [components, setComponents] = createSignal<Components>({
          p: Old,
        });
        const container = mount(() => (
          <Streamdown components={components()} mode={mode}>
            {"balance\n\ntotal"}
          </Streamdown>
        ));
        expect(paragraphs(container)).toEqual(["Old balance", "Old total"]);
        setComponents({ p: New });
        expect(paragraphs(container)).toEqual(["New balance", "New total"]);
      });

      it("adds and removes a renderer without changing Markdown", () => {
        const [components, setComponents] = createSignal<
          Components | undefined
        >();
        const container = mount(() => (
          <Streamdown components={components()} mode={mode}>
            balance
          </Streamdown>
        ));
        expect(container.textContent).toBe("balance");
        setComponents({ p: New });
        expect(container.textContent).toBe("New balance");
        setComponents(undefined);
        expect(container.textContent).toBe("balance");
      });

      it("handles different keys with the same number of renderers", () => {
        const [components, setComponents] = createSignal<Components>({
          p: Old,
        });
        const container = mount(() => (
          <Streamdown components={components()} mode={mode}>
            {"# heading\n\nbalance"}
          </Streamdown>
        ));
        expect(container.querySelector("h1")?.textContent).toBe("heading");
        expect(paragraphs(container)).toEqual(["Old balance"]);
        setComponents({ h1: New });
        expect(paragraphs(container)).toEqual(["New heading", "balance"]);
      });

      it("updates the inlineCode renderer without changing Markdown", () => {
        const [components, setComponents] = createSignal<Components>({
          inlineCode: OldCode,
        });
        const container = mount(() => (
          <Streamdown components={components()} mode={mode}>
            {"`balance`"}
          </Streamdown>
        ));
        expect(container.textContent).toBe("Old balance");
        setComponents({ inlineCode: NewCode });
        expect(container.textContent).toBe("New balance");
      });

      it("keeps rendered nodes for new maps with the same renderers", () => {
        const Paragraph = vi.fn(New);
        const [components, setComponents] = createSignal<Components>({
          p: Paragraph,
        });
        const container = mount(() => (
          <Streamdown components={components()} mode={mode}>
            balance
          </Streamdown>
        ));
        expect(container.textContent).toBe("New balance");
        const calls = Paragraph.mock.calls.length;
        const node = container.querySelector("p");
        setComponents({ p: Paragraph });
        expect(container.textContent).toBe("New balance");
        expect(Paragraph).toHaveBeenCalledTimes(calls);
        expect(container.querySelector("p")).toBe(node);
      });
    });
  }
});

describe("2.8.0 fenced code and position-aware custom tags (#684, #708, #744)", () => {
  const Note = (props: { children?: JSX.Element }) => (
    <div data-testid="note">{props.children}</div>
  );
  it("does not render HTML comment placeholders inside code", () => {
    const container = mount(() => (
      <Streamdown
        allowedTags={{ note: [] }}
        components={{ note: Note }}
        mode="static"
      >
        {"<note>\n```js\nconst a = 1;\n\nconst b = 2;\n```\n</note>"}
      </Streamdown>
    ));
    const code = container.querySelector('[data-testid="note"] pre');
    expect(code?.textContent).toContain("const a = 1;");
    expect(code?.textContent).toContain("const b = 2;");
    expect(code?.textContent).not.toContain("<!---->");
  });

  it("keeps a loose list whole after a self-closing tag", () => {
    const container = mount(() => (
      <Streamdown allowedTags={{ cite: ["id"] }} mode="static">
        {'Intro <cite id="a" />\n\n- one\n\n- two\n\nLast'}
      </Streamdown>
    ));
    const lists = container.querySelectorAll("ul");
    expect(lists).toHaveLength(1);
    expect(lists[0].querySelectorAll("li")).toHaveLength(2);
  });

  it("keeps a soft line break inside a tag that follows text", () => {
    const Verse = (props: { children?: JSX.Element }) => (
      <span data-testid="verse">{props.children}</span>
    );
    const container = mount(() => (
      <Streamdown
        allowedTags={{ verse: [] }}
        components={{ verse: Verse }}
        mode="static"
      >
        {"He said: <verse>line one\nline two</verse> and left."}
      </Streamdown>
    ));
    const verse = container.querySelector('[data-testid="verse"]');
    expect(verse?.textContent).toBe("line one\nline two");
    expect(verse?.closest("p")?.textContent).toBe(
      "He said: line one\nline two and left.",
    );
  });

  it.each([
    ["a bullet item", "- <note>\n  **bold**\n  </note>"],
    ["an ordered item", "1. <note>\n   **bold**\n   </note>"],
    ["an indented line", "- a\n\n  <note>\n  **bold**\n  </note>"],
  ])("still parses markdown in a tag that starts %s", (_name, md) => {
    const container = mount(() => (
      <Streamdown
        allowedTags={{ note: [] }}
        components={{ note: Note }}
        mode="static"
      >
        {md}
      </Streamdown>
    ));
    expect(
      container.querySelector('[data-testid="note"] [data-streamdown="strong"]')
        ?.textContent,
    ).toBe("bold");
  });

  it.each([
    ["on its own line", "<note>\na\n</note> <note>\n**b**\n</note>"],
    ["that ends a body line", "<note>\na</note><note>\n**b**\n</note>"],
    ["followed by a space", "<note>\na</note> <note>\n**b**\n</note>"],
    ["of a tag listed later", "<aside>\na</aside><note>\n**b**\n</note>"],
    [
      "of a tag listed later while streaming",
      "<aside>\na</aside><note>\n**b**",
    ],
  ])("still parses markdown in a tag after a closing tag %s", (_name, md) => {
    const container = mount(() => (
      <Streamdown
        allowedTags={{ note: [], aside: [] }}
        components={{ note: Note }}
        mode="static"
      >
        {md}
      </Streamdown>
    ));
    expect(
      container.querySelector('[data-testid="note"] [data-streamdown="strong"]')
        ?.textContent,
    ).toBe("b");
  });

  it.each([
    ["outer tag first", { outer: [], inner: [] }],
    ["inner tag first", { inner: [], outer: [] }],
  ])("parses markdown in a nested tag with the %s", (_name, allowedTags) => {
    const Outer = (props: { children?: JSX.Element }) => (
      <div data-testid="outer">{props.children}</div>
    );
    const Inner = (props: { children?: JSX.Element }) => (
      <div data-testid="inner">{props.children}</div>
    );
    const container = mount(() => (
      <Streamdown
        allowedTags={allowedTags}
        components={{ outer: Outer, inner: Inner }}
        mode="static"
      >
        {"<outer>\n<inner>\n**b**\n</inner>\n</outer>"}
      </Streamdown>
    ));
    expect(
      container.querySelector(
        '[data-testid="inner"] [data-streamdown="strong"]',
      )?.textContent,
    ).toBe("b");
    expect(
      container
        .querySelector('[data-testid="outer"]')
        ?.contains(container.querySelector('[data-testid="inner"]')),
    ).toBe(true);
  });
});

describe("2.8.0 link safety modal keyboard and focus (#727, #738, #743)", () => {
  const open = (markdown = "[External link](https://example.com)") => {
    const container = mount(() => <Streamdown>{markdown}</Streamdown>);
    const link = container.querySelector<HTMLButtonElement>(
      '[data-streamdown="link"]',
    )!;
    link.focus();
    link.click();
    return { container, link };
  };
  const modal = () =>
    document.querySelector<HTMLElement>(
      '[data-streamdown="link-safety-modal"]',
    );
  const press = (target: Element, key: string) =>
    target.dispatchEvent(
      new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }),
    );

  it("closes the default modal once on Escape from a focused control", async () => {
    open();
    await tick();
    const close = modal()!.querySelector<HTMLButtonElement>(
      '[data-streamdown="link-modal"] button[aria-label="Close"]',
    )!;
    close.focus();
    press(close, "Escape");
    await tick();
    expect(modal()).toBeNull();
  });

  it("does not close on other keys from inner content", async () => {
    open();
    await tick();
    press(modal()!.querySelector('[data-streamdown="link-modal"]')!, "Enter");
    await tick();
    expect(modal()).toBeTruthy();
  });

  it("moves focus to the modal's close button when opened", async () => {
    open();
    await tick();
    expect(document.activeElement).toBe(
      modal()!.querySelector(
        '[data-streamdown="link-modal"] button[aria-label="Close"]',
      ),
    );
  });

  it("returns focus to the link when closed, even if the click did not focus it", async () => {
    const { link } = open();
    await tick();
    (document.activeElement as HTMLElement).blur();
    modal()!
      .querySelector<HTMLButtonElement>(
        '[data-streamdown="link-modal"] button[aria-label="Close"]',
      )!
      .click();
    await tick();
    expect(document.activeElement).toBe(link);
  });

  it("skips controls with a negative tabIndex when wrapping Tab", async () => {
    open();
    await tick();
    const dialog = modal()!;
    const extra = document.createElement("button");
    extra.tabIndex = -1;
    extra.textContent = "Not tabbable";
    dialog.append(extra);
    const buttons = Array.from(
      dialog.querySelectorAll<HTMLButtonElement>("button"),
    ).filter((button) => button.tabIndex >= 0);
    buttons.at(-1)!.focus();
    press(buttons.at(-1)!, "Tab");
    expect(document.activeElement).toBe(buttons[0]);
  });
});

describe("2.8.0 CJK: split www autolinks at CJK punctuation (#716)", () => {
  const processMarkdown = (markdown: string) => {
    const processor = unified()
      .use(remarkParse)
      .use(cjk.remarkPluginsBefore)
      .use(remarkGfm)
      .use(cjk.remarkPluginsAfter);
    return processor.runSync(processor.parse(markdown)) as MdastRoot;
  };
  const getLinks = (tree: MdastRoot) => {
    const links: Link[] = [];
    visit(tree, "link", (node: Link) => {
      links.push(node);
    });
    return links;
  };
  const getTexts = (tree: MdastRoot) => {
    const texts: Text[] = [];
    visit(tree, "text", (node: Text) => {
      texts.push(node);
    });
    return texts;
  };

  it("splits www links at CJK punctuation", () => {
    const markdown = "访问 www.example.com。谢谢";
    const tree = processMarkdown(markdown);
    const links = getLinks(tree);
    expect(links.map((link) => link.url)).toEqual(["http://www.example.com"]);
    expect(links[0].children).toEqual([
      { type: "text", value: "www.example.com" },
    ]);
    expect(
      getTexts(tree)
        .map((text) => text.value)
        .join(""),
    ).toBe(markdown);
  });

  it("splits www links with a path at CJK punctuation", () => {
    const markdown = "参考：www.example.com/docs，然后 https://test.com";
    const tree = processMarkdown(markdown);
    expect(getLinks(tree).map((link) => link.url)).toEqual([
      "http://www.example.com/docs",
      "https://test.com",
    ]);
    expect(
      getTexts(tree)
        .map((text) => text.value)
        .join(""),
    ).toBe(markdown);
  });

  it("does not split explicit, protocol-less or angle bracket links", () => {
    expect(
      getLinks(
        processMarkdown("[example.com/a。b](http://example.com/a。b)"),
      ).map((link) => link.url),
    ).toEqual(["http://example.com/a。b"]);
    expect(
      getLinks(
        processMarkdown(
          "[www.example.com/a。b](http://www.example.com/a。b) 和 [https://example.com/a。b](https://example.com/a。b)",
        ),
      ).map((link) => link.url),
    ).toEqual(["http://www.example.com/a。b", "https://example.com/a。b"]);
    expect(
      getLinks(processMarkdown("<https://example.com/a。b>")).map(
        (link) => link.url,
      ),
    ).toEqual(["https://example.com/a。b"]);
  });

  it("renders the split www link in Streamdown", () => {
    const content = "请访问 www.example.com。谢谢";
    const container = mount(() => (
      <Streamdown
        linkSafety={{ enabled: false }}
        plugins={{ cjk: createCjkPlugin() }}
      >
        {content}
      </Streamdown>
    ));
    const link = container.querySelector('[data-streamdown="link"]');
    expect(link?.textContent).toBe("www.example.com");
    expect(link?.getAttribute("href")).toBe("http://www.example.com/");
    expect(container.textContent).toBe(content);
  });
});

describe("2.8.0 tail-bounded stream repair (#670)", () => {
  const document =
    "# Title\n\nFirst **bold** and *italic*.\n\nSecond [link](https://example.com) and `code`.\n\n- item **a**\n- item [b](/b)\n\nMath $x$ then\n\nThird **unfinished";
  it("renders every streamed prefix the same as a whole-message repair", () => {
    const [text, setText] = createSignal("");
    const incremental = mount(() => <Streamdown>{text()}</Streamdown>);
    // A custom block parser opts out of tail repair, so it repairs the whole
    // message, like 2.7.1 did.
    const whole = mount(() => (
      <Streamdown
        parseMarkdownIntoBlocksFn={(md) => parseMarkdownIntoBlocks(md)}
      >
        {text()}
      </Streamdown>
    ));
    for (let end = 1; end <= document.length; end += 3) {
      setText(document.slice(0, end));
      expect(incremental.innerHTML).toBe(whole.innerHTML);
    }
  });
  it("repairs the last block like remend does", () => {
    const container = mount(() => (
      <Streamdown>{"Para one.\n\nPara two.\n\nPara **three"}</Streamdown>
    ));
    expect(remend("Para **three")).toBe("Para **three**");
    expect(
      container.querySelectorAll('[data-streamdown="strong"]').length,
    ).toBe(1);
  });
});

describe("2.8.0 processor cache isolation (#702, #723, #751)", () => {
  // The native cache keys plugins and options by identity, which already
  // isolates closures, callbacks and RegExp/Map/Set options.
  const replaceText = (value: string) =>
    function replaceText() {
      return (tree: MdastRoot) => {
        visit(tree, "text", (node: Text) => {
          node.value = value;
        });
      };
    };
  for (const mode of ["static", "streaming"] as const) {
    it(`isolates same-name plugins in simultaneous ${mode} instances`, () => {
      const first = replaceText("left");
      const second = replaceText("right");
      expect(first.name).toBe(second.name);
      const container = mount(() => (
        <>
          <section data-testid="left">
            <Streamdown mode={mode} remarkPlugins={[first]}>
              input
            </Streamdown>
          </section>
          <section data-testid="right">
            <Streamdown mode={mode} remarkPlugins={[second]}>
              input
            </Streamdown>
          </section>
        </>
      ));
      expect(container.querySelector('[data-testid="left"]')?.textContent).toBe(
        "left",
      );
      expect(
        container.querySelector('[data-testid="right"]')?.textContent,
      ).toBe("right");
    });

    it(`isolates callback options and remark-rehype handlers in ${mode}`, () => {
      const plugin =
        (options: { format: (text: string) => string }) =>
        (tree: MdastRoot) => {
          visit(tree, "text", (node: Text) => {
            node.value = options.format(node.value);
          });
        };
      const handlers = (value: string) => ({
        handlers: { strong: () => ({ type: "text" as const, value }) },
      });
      const container = mount(() => (
        <>
          <Streamdown
            mode={mode}
            remarkPlugins={[[plugin, { format: (t: string) => `left:${t}` }]]}
          >
            input
          </Streamdown>
          <Streamdown
            mode={mode}
            remarkPlugins={[[plugin, { format: (t: string) => `right:${t}` }]]}
          >
            input
          </Streamdown>
          <Streamdown mode={mode} remarkRehypeOptions={handlers("A")}>
            **input**
          </Streamdown>
          <Streamdown mode={mode} remarkRehypeOptions={handlers("B")}>
            **input**
          </Streamdown>
        </>
      ));
      expect(container.textContent).toBe("left:inputright:inputAB");
    });

    it(`isolates sanitize schemas that differ only in a RegExp in ${mode} mode`, async () => {
      const { default: rehypeRaw } = await import("rehype-raw");
      const { default: rehypeSanitize, defaultSchema } =
        await import("rehype-sanitize");
      const schema = (className: RegExp) => ({
        ...defaultSchema,
        attributes: {
          ...defaultSchema.attributes,
          span: [["className", className]] as never,
        },
      });
      const html = '<span class="left right">text</span>';
      const container = mount(() => (
        <>
          <section data-testid="left">
            <Streamdown
              mode={mode}
              rehypePlugins={[rehypeRaw, [rehypeSanitize, schema(/^left$/)]]}
            >
              {html}
            </Streamdown>
          </section>
          <section data-testid="right">
            <Streamdown
              mode={mode}
              rehypePlugins={[rehypeRaw, [rehypeSanitize, schema(/^right$/)]]}
            >
              {html}
            </Streamdown>
          </section>
        </>
      ));
      expect(
        container.querySelector('[data-testid="left"] span')?.className,
      ).toBe("left");
      expect(
        container.querySelector('[data-testid="right"] span')?.className,
      ).toBe("right");
    });
  }
});
