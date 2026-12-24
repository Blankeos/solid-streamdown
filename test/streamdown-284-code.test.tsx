// Streamdown 2.8.4 reference: vercel/streamdown tag streamdown@2.8.4 (3cb4202),
// @streamdown/code 2.0.2. Ports __tests__/code-block-stale-highlight.test.tsx
// (537b583, #831) and the custom theme cases of streamdown-code
// __tests__/index.test.ts (2974a7f, #832).
import type { BundledLanguage, ThemeRegistrationAny } from "shiki";
import { afterEach, describe, expect, it, vi } from "vitest";
import { batch, createSignal, type JSX } from "solid-js";
import { render } from "solid-js/web";
import { CodeBlock } from "../src/code-block";
import { FeatureContext } from "../src/streamdown-context";
import type {
  CodeHighlighterPlugin,
  HighlightResult,
} from "../src/plugin-types";
import {
  code as codePlugin,
  type HighlightOptions,
  type HighlightResult as ShikiResult,
} from "../src/plugins/code";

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
afterEach(() => cleanups.splice(0).forEach((cleanup) => cleanup()));

const resultFor = (content: string, color: string): HighlightResult =>
  ({
    bg: "transparent",
    fg: "inherit",
    tokens: content.split("\n").map((line) => [{ content: line, color }]),
  }) as HighlightResult;

describe("2.8.4 highlighted code body (#831)", () => {
  const setup = (initial: string, incomplete = true, animating = true) => {
    const callbacks = new Map<string, (result: HighlightResult) => void>();
    const highlight = vi.fn(
      (
        options: { code: string; isIncomplete?: boolean },
        callback?: (result: HighlightResult) => void,
      ): HighlightResult | null => {
        if (callback) callbacks.set(options.code, callback);
        return null;
      },
    );
    const plugin = {
      name: "shiki",
      type: "code-highlighter",
      highlight,
      supportsLanguage: () => true,
      getSupportedLanguages: () => [],
      getThemes: () => ["github-light", "github-dark"],
    } as unknown as CodeHighlighterPlugin;
    const [code, setCode] = createSignal(initial);
    const [isIncomplete, setIncomplete] = createSignal(incomplete);
    const [isAnimating, setAnimating] = createSignal(animating);
    const container = mount(() => (
      <FeatureContext.Provider
        value={{
          plugins: { code: plugin },
          shikiTheme: ["github-light", "github-dark"],
          get isAnimating() {
            return isAnimating();
          },
        }}
      >
        <CodeBlock
          code={code()}
          isIncomplete={isIncomplete()}
          language="javascript"
        />
      </FeatureContext.Provider>
    ));
    const rows = () =>
      Array.from(container.querySelectorAll("code > span"), (row) => row);
    const text = () => container.querySelector("code")?.textContent;
    return {
      callbacks,
      highlight,
      container,
      rows,
      text,
      setCode,
      setIncomplete,
      setAnimating,
    };
  };
  const flush = () => new Promise<void>((resolve) => queueMicrotask(resolve));

  it("shows new text while the first highlight is pending", () => {
    const { setCode, text } = setup("const");
    setCode("const a = 1;");
    expect(text()).toBe("const a = 1;");
  });

  it("preserves highlighted tokens as more code streams in", async () => {
    const { callbacks, container, rows, setCode, setIncomplete, text } =
      setup("const a");
    callbacks.get("const a")?.(resultFor("const a", "#00ff00"));
    const first = container.querySelector("code span span") as HTMLElement;

    setCode("const a = 1;\nreturn a;");
    await flush();
    expect(rows().map((row) => row.textContent)).toEqual([
      "const a = 1;",
      "return a;",
    ]);
    expect(container.querySelector("code span span")).toBe(first);
    expect(first.style.getPropertyValue("--sdm-c")).toBe("#00ff00");

    batch(() => {
      setCode("return b;");
      setIncomplete(false);
    });
    await flush();
    expect(text()).toBe("return b;");
  });

  it.each([true, false])("keeps new rows as isAnimating becomes %s", (on) => {
    const { callbacks, highlight, rows, setCode, setAnimating } = setup(
      "const a",
      true,
      !on,
    );
    callbacks.get("const a")?.(resultFor("const a", "#00ff00"));

    const next = "const a\nconst b";
    batch(() => {
      setCode(next);
      setAnimating(on);
    });
    expect(rows()).toHaveLength(2);
    expect(rows().map((row) => row.textContent)).toEqual([
      "const a",
      "const b",
    ]);
    expect(highlight).toHaveBeenCalledTimes(2);

    callbacks.get(next)?.(resultFor(next, "#00ff00"));
    const token = rows()[1]!.firstElementChild as HTMLElement;
    expect(token.style.getPropertyValue("--sdm-c")).toBe("#00ff00");
  });

  it("does not insert an unstyled suffix when highlighting resolves immediately", async () => {
    const { highlight, rows, setCode } = setup("const", true);
    highlight.mockImplementation(({ code }, callback) => {
      queueMicrotask(() => callback?.(resultFor(code, "#00ff00")));
      return null;
    });
    setCode("const ");
    await flush();
    await flush();
    const row = rows()[0]!;
    const changes = vi.fn();
    const observer = new MutationObserver(changes);
    observer.observe(row, { childList: true });
    setCode("const a");
    await flush();
    await flush();
    await new Promise((resolve) => setTimeout(resolve));
    observer.disconnect();
    expect(row.textContent).toBe("const a");
    expect(changes).not.toHaveBeenCalled();
  });

  it("passes isIncomplete and ignores results for code it moved past", () => {
    const { callbacks, container, highlight, setCode, setIncomplete } =
      setup("const a");
    batch(() => {
      setCode("const a = 1;");
      setIncomplete(false);
    });
    expect(
      highlight.mock.calls.map(([options]) => options.isIncomplete),
    ).toEqual([true, false]);
    const token = () =>
      container.querySelector(
        '[data-streamdown="code-block-body"] code > span > span',
      ) as HTMLElement;
    callbacks.get("const a = 1;")?.(resultFor("const a = 1;", "#00ff00"));
    // The older request finishing last must not overwrite the newer result
    callbacks.get("const a")?.(resultFor("const a", "#ff0000"));
    expect(token().textContent).toBe("const a = 1;");
    expect(token().style.getPropertyValue("--sdm-c")).toBe("#00ff00");
  });
});

describe("2.8.4 custom code themes (#832)", () => {
  it.each([undefined, "paper"])(
    "registers both themes with name %s",
    async (name) => {
      const light = {
        name,
        type: "light",
        colors: { "editor.foreground": "#112233" },
      } as ThemeRegistrationAny;
      const dark = {
        name,
        type: "dark",
        colors: { "editor.foreground": "#eeccaa" },
      } as ThemeRegistrationAny;
      const callback = vi.fn();
      codePlugin.highlight(
        {
          code: "example",
          language: "javascript" as BundledLanguage,
          themes: [light, dark],
        },
        callback,
      );
      await vi.waitFor(() => expect(callback).toHaveBeenCalled(), {
        timeout: 10_000,
      });
      const result = callback.mock.calls[0]![0] as ShikiResult;
      expect(result.fg).toContain("#112233");
      expect(result.fg).toContain("#eeccaa");
      expect(light.name).toBe(name);
      expect(dark.name).toBe(name);
    },
    15_000,
  );

  it("keeps cached and streaming tokens separate for same-named themes", async () => {
    const theme = (color: string): ThemeRegistrationAny =>
      ({
        name: "paper",
        type: "light",
        tokenColors: [{ scope: "string", settings: { foreground: color } }],
      }) as ThemeRegistrationAny;
    const first = theme("#117733");
    const second = theme("#991155");
    const source = '"one"\n';
    const request = (
      light: ThemeRegistrationAny,
      streaming = false,
    ): HighlightOptions => ({
      code: streaming ? `${source}"two"` : source,
      isIncomplete: streaming,
      language: "javascript" as BundledLanguage,
      themes: [light, "github-dark"],
    });
    const highlight = (options: HighlightOptions) =>
      new Promise<ShikiResult>((resolve) => {
        const hit = codePlugin.highlight(options, resolve);
        if (hit) resolve(hit);
      });

    const original = await highlight(request(first));
    const changed = await highlight(request(second));
    expect(changed.tokens[0]![0]!.htmlStyle).toMatchObject({
      color: "#991155",
    });
    const extended = await highlight(request(first, true));
    expect(extended.tokens[0]![0]!.htmlStyle).toMatchObject({
      color: "#117733",
    });
    expect(extended.tokens[1]![0]!.htmlStyle).toMatchObject({
      color: "#117733",
    });
    expect(codePlugin.highlight(request(first))).toBe(original);
    expect(first.tokenColors).toHaveLength(1);
  }, 15_000);
});
