import { afterEach, describe, expect, it, vi } from "vitest";
import { createRoot, createSignal } from "solid-js";
import type { Element, Root, RootContent } from "hast";
import { parseMarkdownTree } from "../src/parser";
import {
  createAnimatePlugin,
  createAnimateTimeline,
} from "../src/animate-plugin";
import {
  detectStreamingTextDirection,
  detectTextDirection,
} from "../src/detect-direction";
import { hasIncompleteCodeFence } from "../src/incomplete-code-utils";
import { pinnedScroll } from "../src/pinned-scroll";

// Streamdown 2.8.4 reference: vercel/streamdown tag streamdown@2.8.4 (3cb4202).

const visibleSpans = (root: Root): Element[] => {
  const found: Element[] = [];
  const walk = (nodes: RootContent[] | Element["children"]) => {
    for (const node of nodes) {
      if (node.type !== "element") continue;
      if (node.properties?.["data-sd-animate"] != null) found.push(node);
      walk(node.children);
    }
  };
  walk(root.children);
  return found;
};

const textOf = (node: Element): string =>
  node.children
    .map((child) =>
      child.type === "text"
        ? child.value
        : child.type === "element"
          ? textOf(child)
          : "",
    )
    .join("");

const styleOf = (el: Element): string =>
  typeof el.properties?.style === "string" ? el.properties.style : "";

const animate = (markdown: string, plugin = createAnimatePlugin()) => {
  const tree = parseMarkdownTree(markdown);
  plugin.rehypePlugin()(tree);
  return { tree, texts: visibleSpans(tree).map(textOf) };
};

describe("2.8.4 hasIncompleteCodeFence (#851)", () => {
  it.each(["```", "~~~"])(
    "does not close a %s fence on a line with an info string",
    (fence) => {
      const open = `${fence}md\n# Title\n${fence}js\nconst a = 1;\n`;
      expect(hasIncompleteCodeFence(open)).toBe(true);
      expect(hasIncompleteCodeFence(`${open}${fence}\n`)).toBe(false);
    },
  );

  it.each(["```", "~~~"])(
    "only allows spaces and tabs after a closing %s fence",
    (fence) => {
      const open = `${fence}\ncode\n${fence}`;
      expect(hasIncompleteCodeFence(`${open}  `)).toBe(false);
      expect(hasIncompleteCodeFence(`${open} \t\n`)).toBe(false);
      expect(hasIncompleteCodeFence(`${open} text`)).toBe(true);
      expect(hasIncompleteCodeFence(`${open} `)).toBe(true);
    },
  );

  it("does not open a backtick fence when the info string has backticks", () => {
    expect(hasIncompleteCodeFence("```foo``` text")).toBe(false);
    expect(hasIncompleteCodeFence("```foo``` text\n\n```js\ncode")).toBe(true);
    expect(hasIncompleteCodeFence("```foo``` text\n\n```js\ncode\n```")).toBe(
      false,
    );
  });

  it("opens a tilde fence when the info string has backticks", () => {
    expect(hasIncompleteCodeFence("~~~ `foo` ~~~\ncode")).toBe(true);
    expect(hasIncompleteCodeFence("~~~ `foo` ~~~\ncode\n~~~")).toBe(false);
  });

  it.each([
    ["CRLF", "\r\n"],
    ["CR", "\r"],
  ])("handles fences with %s line endings", (_name, eol) => {
    const open = ["```md", "# Title", "```js", "const a = 1;", ""].join(eol);
    expect(hasIncompleteCodeFence(open)).toBe(true);
    expect(hasIncompleteCodeFence(`${open}\`\`\``)).toBe(false);
    expect(hasIncompleteCodeFence(`${open}\`\`\`${eol}`)).toBe(false);
  });
});

describe("2.8.4 detectTextDirection markup stripping (#810)", () => {
  it("ignores HTML tags and their attributes", () => {
    expect(
      detectTextDirection('<span class="very-long-class-name">مرحبا</span>'),
    ).toBe("rtl");
  });

  it("ignores nested HTML around Markdown syntax", () => {
    expect(detectTextDirection('<span class="x">**مرحبا**</span>')).toBe("rtl");
    expect(detectTextDirection("> <b>مرحبا</b>")).toBe("rtl");
    expect(detectTextDirection("<div>\n- مرحبا\n</div>")).toBe("rtl");
  });
});

describe("2.8.4 detectStreamingTextDirection (#810)", () => {
  it("returns ltr for English and rtl for Arabic", () => {
    expect(detectStreamingTextDirection("Hello world")).toBe("ltr");
    expect(detectStreamingTextDirection("مرحبا بالعالم")).toBe("rtl");
  });

  it("uses the first strong character over the majority of the text", () => {
    expect(
      detectStreamingTextDirection("ما از React و TypeScript استفاده می‌کنیم"),
    ).toBe("rtl");
    expect(
      detectStreamingTextDirection("React و Vue دو کتابخانه محبوب هستند"),
    ).toBe("ltr");
  });

  it("skips leading markup before the first strong character", () => {
    expect(detectStreamingTextDirection("<b>مرحبا</b>")).toBe("rtl");
    expect(
      detectStreamingTextDirection('<span class="highlight">مرحبا</span>'),
    ).toBe("rtl");
    expect(detectStreamingTextDirection("<br/>مرحبا")).toBe("rtl");
    expect(
      detectStreamingTextDirection('<mention user_id="123">مرحبا</mention>'),
    ).toBe("rtl");
  });

  it("skips HTML comments and placeholders", () => {
    expect(detectStreamingTextDirection("<!-- note -->مرحبا")).toBe("rtl");
    expect(detectStreamingTextDirection("<!---->مرحبا")).toBe("rtl");
    expect(detectStreamingTextDirection("<!-- a --><!-- b -->مرحبا")).toBe(
      "rtl",
    );
  });

  it("keeps the text of an unclosed comment", () => {
    expect(detectStreamingTextDirection("<!-- a -->مرحبا <!-- b")).toBe("rtl");
    expect(detectStreamingTextDirection("<!-- note مرحبا")).toBe("ltr");
  });

  it("handles long runs of unclosed comments quickly", () => {
    const start = performance.now();
    detectStreamingTextDirection("<!--".repeat(100_000));
    expect(performance.now() - start).toBeLessThan(1000);
  });

  it("skips markup nested in Markdown syntax", () => {
    expect(detectStreamingTextDirection("> <b>مرحبا</b>")).toBe("rtl");
    expect(
      detectStreamingTextDirection('<span class="x">**مرحبا**</span>'),
    ).toBe("rtl");
    expect(detectStreamingTextDirection("<div>\n- مرحبا\n</div>")).toBe("rtl");
  });

  it("keeps non-tag angle brackets", () => {
    expect(detectStreamingTextDirection("a < b > c")).toBe("ltr");
    expect(detectStreamingTextDirection("x < 5")).toBe("ltr");
    expect(detectStreamingTextDirection("if a < b > c then مرحبا")).toBe("ltr");
  });

  it("ignores code when picking the first strong character", () => {
    expect(detectStreamingTextDirection("`const x = 1;` مرحبا")).toBe("rtl");
    expect(
      detectStreamingTextDirection("```html\n<b>hello</b>\n```\n\nمرحبا"),
    ).toBe("rtl");
  });

  it("returns ltr for an empty string", () => {
    expect(detectStreamingTextDirection("")).toBe("ltr");
  });
});

describe("2.8.4 animate graphemes (#829)", () => {
  it("keeps combining marks with CJK characters next to Latin text", () => {
    expect(animate("がReact葛\u{E0100}字").texts).toEqual([
      "が",
      "React",
      "葛\u{E0100}",
      "字",
    ]);
  });

  it("keeps emoji sequences together in word mode", () => {
    expect(animate("👩🏽‍💻🇸🇬 é!").texts).toEqual(["👩🏽‍💻🇸🇬", "é!"]);
  });

  it("uses one animation slot per grapheme in char mode", () => {
    const plugin = createAnimatePlugin({ sep: "char", stagger: 20 });
    const text = "👩🏽‍💻 🇸🇬é!";
    const { tree, texts } = animate(text, plugin);
    expect(texts).toEqual(["👩🏽‍💻", "🇸🇬", "é", "!"]);
    expect(
      visibleSpans(tree).map((span) =>
        Number(styleOf(span).match(/--sd-delay:(-?\d+)ms/)?.[1] ?? 0),
      ),
    ).toEqual([0, 20, 40, 60]);
    expect(plugin.getLastRenderCharCount()).toBe(text.length);
  });

  it("keeps both edges of a long plain run attached to adjacent marks", () => {
    const plugin = createAnimatePlugin({ sep: "char" });
    expect(animate("؀A12345678é!", plugin).texts).toEqual([
      "؀A",
      ..."12345678",
      "é",
      "!",
    ]);
  });

  it("does not replay a settled character when a later chunk extends it", () => {
    let now = 0;
    const timeline = createAnimateTimeline({ now: () => now });
    const plugin = createAnimatePlugin({ sep: "char", timeline });
    timeline.beginPass(now);
    animate("👩", plugin);
    plugin.commit();
    timeline.commitPass();

    now = 500;
    timeline.beginPass(now);
    const { tree, texts } = animate("👩🏽‍💻!", plugin);
    const spans = visibleSpans(tree);
    expect(texts).toEqual(["👩🏽‍💻", "!"]);
    expect(styleOf(spans[0])).toContain("--sd-duration:0ms");
    expect(styleOf(spans[1])).not.toContain("--sd-duration:0ms");
    expect(timeline.mark()).toBe(540);
  });
});

describe("2.8.4 pinned scroll at stream end (#830, #845)", () => {
  let frames: FrameRequestCallback[] = [];
  const flushFrame = async () => {
    // Let mutation observers deliver first.
    await Promise.resolve();
    await new Promise((resolve) => setTimeout(resolve, 0));
    const pending = frames;
    frames = [];
    for (const frame of pending) frame(0);
  };
  afterEach(() => {
    frames = [];
    vi.unstubAllGlobals();
  });

  const setup = () => {
    vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => {
      frames.push(cb);
      return frames.length;
    });
    vi.stubGlobal("cancelAnimationFrame", () => {});
    const element = document.createElement("div");
    document.body.append(element);
    let lines = 1;
    Object.defineProperty(element, "scrollHeight", {
      get: () => lines * 100,
    });
    Object.defineProperty(element, "clientHeight", { get: () => 100 });
    const pins: number[] = [];
    let top = 0;
    Object.defineProperty(element, "scrollTop", {
      get: () => top,
      set: (value: number) => {
        top = value;
        pins.push(value);
      },
    });
    const [active, setActive] = createSignal(true);
    const dispose = createRoot((dispose) => {
      pinnedScroll(active, () => true)(element);
      return dispose;
    });
    const update = (next: number, isActive = true) => {
      lines = next;
      setActive(isActive);
      element.textContent = String(next);
    };
    const scrollUp = () => {
      top = 0;
      element.dispatchEvent(new Event("scroll"));
    };
    return {
      pins,
      update,
      scrollUp,
      cleanup: () => {
        dispose();
        element.remove();
      },
    };
  };

  it("includes new rows delivered as the stream ends", async () => {
    const { pins, update, cleanup } = setup();
    update(2);
    await flushFrame();
    pins.length = 0;

    update(3, false);
    await flushFrame();
    expect(pins).toEqual([200]);

    update(4, false);
    await flushFrame();
    expect(pins).toEqual([200]);
    cleanup();
  });

  it("keeps a pin that is pending when the stream ends", async () => {
    const { pins, update, cleanup } = setup();
    update(2);
    update(3, false);
    await flushFrame();
    expect(pins).toEqual([200]);
    cleanup();
  });

  it("respects a scroll up on the last frame until a new stream starts", async () => {
    const { pins, update, scrollUp, cleanup } = setup();
    update(2);
    await flushFrame();
    pins.length = 0;

    update(3);
    scrollUp();
    pins.length = 0;
    update(3, false);
    await flushFrame();
    expect(pins).toEqual([]);

    update(4);
    await flushFrame();
    expect(pins).toEqual([300]);
    cleanup();
  });
});
