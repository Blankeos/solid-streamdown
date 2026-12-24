import { afterEach, describe, expect, it, vi } from "vitest";
import { createSignal, type JSX } from "solid-js";
import { render } from "solid-js/web";
import type { Root } from "hast";
import type { PluggableList, Plugin } from "unified";
import { visit } from "unist-util-visit";
import { Streamdown } from "../src/streamdown";
import { Block } from "../src/block";
import type { BlockProps } from "../src/block";
import { useIsCodeFenceIncomplete } from "../src/block-incomplete-context";
import { cjk } from "../src/plugins/cjk";

// Streamdown 2.8.4 reference: vercel/streamdown tag streamdown@2.8.4 (3cb4202).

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
});
const tick = (ms = 5) => new Promise((resolve) => setTimeout(resolve, ms));

describe("2.8.4 code fences stay incomplete until their real closing fence (#851)", () => {
  const streamLines = async (lines: string[], eol = "\n") => {
    // Solid components run once: read the latest context accessor per step.
    let incomplete: (() => boolean) | undefined;
    const Capture = (props: { children?: JSX.Element }) => {
      incomplete = useIsCodeFenceIncomplete();
      return <code>{props.children}</code>;
    };
    const [text, setText] = createSignal("");
    mount(() => (
      <Streamdown components={{ code: Capture }} isAnimating>
        {text()}
      </Streamdown>
    ));
    const seen: (boolean | null)[] = [];
    for (let index = 0; index < lines.length; index += 1) {
      setText(lines.slice(0, index + 1).join(eol));
      await tick(20);
      seen.push(incomplete?.() ?? null);
    }
    return seen;
  };

  it.each(["```", "~~~"])(
    "stays true until the closing %s fence arrives",
    async (fence) => {
      expect(
        await streamLines([
          `${fence}md\n# Title`,
          `${fence}js`,
          "const a = 1;",
          fence,
        ]),
      ).toEqual([true, true, true, false]);
    },
  );

  it("stays true until the closing fence in a CRLF footnote document", async () => {
    expect(
      await streamLines(
        [
          "Text[^1]\r\n\r\n[^1]: Note\r\n\r\n```md\r\n# Title",
          "```js",
          "const a = 1;",
          "```\r\n",
        ],
        "\r\n",
      ),
    ).toEqual([true, true, true, false]);
  });

  it("is false for triple backtick inline code", async () => {
    let captured: boolean | null = null;
    const Capture = (props: { children?: JSX.Element }) => {
      const incomplete = useIsCodeFenceIncomplete();
      captured = incomplete();
      return <code>{props.children}</code>;
    };
    mount(() => (
      <Streamdown components={{ inlineCode: Capture }} isAnimating>
        {"```foo``` text"}
      </Streamdown>
    ));
    await tick();
    expect(captured).toBe(false);
  });
});

describe('2.8.4 streaming direction with dir="auto" (#810)', () => {
  const streamDirections = async (tokens: string[]) => {
    const [text, setText] = createSignal("");
    const container = mount(() => (
      <Streamdown dir="auto" isAnimating>
        {text()}
      </Streamdown>
    ));
    let value = "";
    const directions: (string | null | undefined)[] = [];
    for (const token of tokens) {
      value += token;
      setText(value);
      await tick(20);
      directions.push(container.querySelector("[dir]")?.getAttribute("dir"));
    }
    return directions;
  };

  it("keeps one direction while a mixed sentence streams", async () => {
    const tokens = [
      "ما",
      " از",
      " React",
      " و",
      " Type",
      "Script",
      " استفاده",
      " می‌کنیم",
    ];
    expect(await streamDirections(tokens)).toEqual(tokens.map(() => "rtl"));
  });

  it("keeps rtl while an RTL sentence starting with inline HTML streams", async () => {
    const tokens = [
      "<b>",
      "ما",
      " از",
      " React",
      " استفاده",
      " می‌کنیم",
      "</b>",
    ];
    const directions = await streamDirections(tokens);
    expect(directions.slice(1)).toEqual(tokens.slice(1).map(() => "rtl"));
  });

  it.each([
    '<span title="before > many Latin attribute letters">مرحبا</span>',
    "<span title='a < b > many Latin attribute letters'>مرحبا</span>",
  ])("ignores quoted angle brackets in %s", async (text) => {
    const [animating, setAnimating] = createSignal(true);
    const container = mount(() => (
      <Streamdown dir="auto" isAnimating={animating()}>
        {text}
      </Streamdown>
    ));
    await tick();
    const paragraph = () => container.querySelector("p");
    expect(paragraph()?.textContent).toBe("مرحبا");
    expect(paragraph()?.getAttribute("dir")).toBe("rtl");
    setAnimating(false);
    await tick();
    expect(paragraph()?.getAttribute("dir")).toBe("rtl");
  });

  it("counts letters once a block is finished", async () => {
    const sentence = "React و Vue دو کتابخانه‌ی محبوب هستند";
    const [animating, setAnimating] = createSignal(true);
    const container = mount(() => (
      <Streamdown dir="auto" isAnimating={animating()}>
        {`${sentence}\n\n${sentence}`}
      </Streamdown>
    ));
    await tick();
    const directions = () =>
      Array.from(container.querySelectorAll("p"), (p) => p.getAttribute("dir"));
    expect(directions()).toEqual(["rtl", "ltr"]);
    setAnimating(false);
    await tick();
    expect(directions()).toEqual(["rtl", "rtl"]);
  });
});

describe("2.8.4 pending inline markers (#633, 91c047d)", () => {
  it("hides pending bold markers while streaming and flushes literal markers on completion", async () => {
    const [text, setText] = createSignal("my name is **");
    const [animating, setAnimating] = createSignal(true);
    const container = mount(() => (
      <Streamdown
        isAnimating={animating()}
        remend={{ pendingInlineMarkers: true }}
      >
        {text()}
      </Streamdown>
    ));
    await tick(20);
    expect(container.textContent).toBe("my name is");
    setText("my name is **Ada");
    await tick(20);
    expect(
      container.querySelector('[data-streamdown="strong"]')?.textContent,
    ).toBe("Ada");
    setText("my name is **");
    setAnimating(false);
    await tick(20);
    expect(container.textContent).toBe("my name is **");
  });

  it("does not reinterpret an empty nested list marker as literal text", async () => {
    const container = mount(() => <Streamdown>{"- item\n - "}</Streamdown>);
    await tick();
    expect(container.textContent).not.toContain("-");
    expect(container.querySelectorAll("li")).toHaveLength(2);
  });

  it("keeps bold around an autolink followed by CJK punctuation", async () => {
    const container = mount(() => (
      <Streamdown
        linkSafety={{ enabled: false }}
        mode="streaming"
        plugins={{ cjk }}
      >
        {"日本語版は **https://example.com/**、英語版は別ページです。"}
      </Streamdown>
    ));
    await tick();
    const link = container.querySelector(
      '[data-streamdown="strong"] > [data-streamdown="link"]',
    );
    expect(link?.getAttribute("href")).toBe("https://example.com/");
    expect(container.textContent).toBe(
      "日本語版は https://example.com/、英語版は別ページです。",
    );
  });

  it("keeps URLs past CJK punctuation intact while streaming without the plugin", async () => {
    const content = "見て https://example.com/a、_next";
    const container = mount(() => (
      <Streamdown linkSafety={{ enabled: false }} mode="streaming">
        {content}
      </Streamdown>
    ));
    await tick();
    const link = container.querySelector('[data-streamdown="link"]');
    expect(link?.textContent).toBe("https://example.com/a、_next");
    expect(container.textContent).toBe(content);
  });

  it("combines pending markers with the CJK autolink boundary", async () => {
    const content = "日本語版は **https://example.com/**、英語版は **";
    const [animating, setAnimating] = createSignal(true);
    const container = mount(() => (
      <Streamdown
        isAnimating={animating()}
        linkSafety={{ enabled: false }}
        mode="streaming"
        plugins={{ cjk }}
        remend={{ pendingInlineMarkers: true }}
      >
        {content}
      </Streamdown>
    ));
    await tick(20);
    const link = () =>
      container.querySelector(
        '[data-streamdown="strong"] > [data-streamdown="link"]',
      );
    expect(link()?.getAttribute("href")).toBe("https://example.com/");
    expect(container.textContent).toBe(
      "日本語版は https://example.com/、英語版は",
    );
    setAnimating(false);
    await tick(20);
    expect(link()?.getAttribute("href")).toBe("https://example.com/");
    expect(container.textContent).toBe(
      "日本語版は https://example.com/、英語版は **",
    );
  });
});

describe("2.8.4 late reference definitions (#834)", () => {
  const code = "~~~ts\nconst answer = 42;\n~~~";
  const table = "| Item |\n| --- |\n| Apple |";
  const prefix = ["\nRead [more][doc].", code, table, "Some text.", code].join(
    "\n\n",
  );
  const footnote = "\n\nFirst[^a], second[^b].\n\n[^a]: One.\n\n[^b]: Two.";
  const link = "\n\n[doc]: https://example.com/docs";

  it.each([
    ["footnote", footnote],
    ["link", link],
  ])("keeps earlier code and table nodes for a late %s", async (_, suffix) => {
    const [text, setText] = createSignal(prefix);
    const container = mount(() => (
      <Streamdown linkSafety={{ enabled: false }}>{text()}</Streamdown>
    ));
    await tick(20);
    const codeBlocks = () =>
      container.querySelectorAll('[data-streamdown="code-block"]');
    const tableBox = () => container.querySelector("table")?.parentElement;
    const before = codeBlocks();
    const box = tableBox();
    expect(before).toHaveLength(2);
    expect(box).toBeTruthy();
    if (box) box.scrollTop = 120;

    setText(prefix + suffix);
    await tick(20);

    if (suffix === footnote) {
      const refs = container.querySelectorAll("sup");
      expect(Array.from(refs, (el) => el.textContent)).toEqual(["1", "2"]);
      expect(
        container.querySelector("[data-footnotes]")?.textContent,
      ).toContain("Two.");
    } else {
      expect(container.querySelector("a")?.getAttribute("href")).toBe(
        "https://example.com/docs",
      );
    }
    expect(codeBlocks()[0]).toBe(before[0]);
    expect(codeBlocks()[1]).toBe(before[1]);
    expect(tableBox()).toBe(box);
    expect(tableBox()?.scrollTop).toBe(120);
  });

  it("skips unchanged content when a root attribute changes", async () => {
    const transform = vi.fn(() => undefined);
    const plugins = [() => transform];
    const [className, setClassName] = createSignal("before");
    mount(() => (
      <Streamdown className={className()} rehypePlugins={plugins}>
        {prefix + link}
      </Streamdown>
    ));
    await tick();
    expect(transform).toHaveBeenCalled();
    transform.mockClear();
    setClassName("after");
    await tick();
    expect(transform).not.toHaveBeenCalled();
  });

  it("lets a custom BlockComponent edit a definition after its reference", async () => {
    const Forward = (props: BlockProps) => (
      <Block {...props} content={props.content.replace("/docs", "/guide")} />
    );
    const container = mount(() => (
      <Streamdown BlockComponent={Forward} linkSafety={{ enabled: false }}>
        {prefix + link}
      </Streamdown>
    ));
    await tick();
    expect(container.querySelector("a")?.getAttribute("href")).toBe(
      "https://example.com/guide",
    );
  });
});

declare module "unified" {
  interface Settings {
    presetText?: string;
  }
}

describe("2.8.4 processor preset isolation (#824)", () => {
  const createPlugin =
    (value: string): Plugin<[{ suffix?: string }?], Root> =>
    (options) =>
    (tree) => {
      visit(tree, "text", (node) => {
        node.value = value + (options?.suffix ?? "");
      });
    };

  for (const stage of ["remarkPlugins", "rehypePlugins"] as const) {
    for (const mode of ["static", "streaming"] as const) {
      for (const nested of [false, true]) {
        it(`isolates ${stage} presets in ${mode} mode, nested=${nested}`, async () => {
          const plugins = (value: string): PluggableList => {
            const preset = { plugins: [createPlugin(value)] };
            return [nested ? { plugins: [preset] } : preset];
          };
          const container = mount(() => (
            <>
              <section data-testid="left">
                <Streamdown mode={mode} {...{ [stage]: plugins("left") }}>
                  input
                </Streamdown>
              </section>
              <section data-testid="right">
                <Streamdown mode={mode} {...{ [stage]: plugins("right") }}>
                  input
                </Streamdown>
              </section>
            </>
          ));
          await tick();
          expect(
            container.querySelector('[data-testid="left"]')?.textContent,
          ).toBe("left");
          expect(
            container.querySelector('[data-testid="right"]')?.textContent,
          ).toBe("right");
        });
      }
    }

    it(`applies changed options inside a ${stage} preset`, async () => {
      const plugin = createPlugin("text");
      const plugins = (suffix: string): PluggableList => [
        { plugins: [[plugin, { suffix }]] },
      ];
      const [suffix, setSuffix] = createSignal("1");
      const container = mount(() => (
        <Streamdown {...{ [stage]: plugins(suffix()) }}>input</Streamdown>
      ));
      await tick();
      expect(container.textContent).toBe("text1");
      setSuffix("2");
      await tick();
      expect(container.textContent).toBe("text2");
    });

    it(`keeps settings distinct inside ${stage} presets`, async () => {
      const plugin: Plugin<[], Root> = function replaceWithSetting() {
        const value = String(this.data("settings")?.presetText);
        return (tree) => {
          visit(tree, "text", (node) => {
            node.value = value;
          });
        };
      };
      const plugins = (presetText: string): PluggableList => [
        { plugins: [plugin], settings: { presetText } },
      ];
      const [text, setText] = createSignal("first");
      const container = mount(() => (
        <Streamdown {...{ [stage]: plugins(text()) }}>input</Streamdown>
      ));
      await tick();
      expect(container.textContent).toBe("first");
      setText("second");
      await tick();
      expect(container.textContent).toBe("second");
    });
  }
});
