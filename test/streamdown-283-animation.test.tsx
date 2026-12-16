import process from "node:process";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createSignal, type JSX } from "solid-js";
import { render } from "solid-js/web";
import { Streamdown } from "../src/streamdown";

// Streamdown 2.8.2 reference: vercel/streamdown 49c4b53 (#619),
// packages/streamdown/__tests__/animation-drain.test.tsx.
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
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

function pendingAnimation() {
  let finish: () => void = () => undefined;
  const finished = new Promise<void>((resolve) => {
    finish = resolve;
  });
  return {
    animation: {
      animationName: "sd-fadeIn",
      playState: "running",
      effect: { getComputedTiming: () => ({ endTime: 500 }) },
      finished,
    },
    finish: async () => {
      finish();
      await flush();
    },
  };
}

function message(text: string, streaming: boolean) {
  const [state, setState] = createSignal({ text, streaming });
  const container = mount(() => (
    <Streamdown animated={{ duration: 250 }} isAnimating={state().streaming}>
      {state().text}
    </Streamdown>
  ));
  return {
    container,
    root: container.firstElementChild as HTMLElement,
    spans: () => container.querySelectorAll("[data-sd-animate]"),
    update: async (next: string, nextStreaming: boolean) => {
      setState({ text: next, streaming: nextStreaming });
      await flush();
    },
  };
}
const stub = (root: HTMLElement, animations: () => unknown) =>
  Object.defineProperty(root, "getAnimations", { value: animations });

describe("2.8.2 animation drain (#619)", () => {
  it("retains pending words after streaming ends and cleans up after every animation finishes", async () => {
    const first = pendingAnimation();
    const last = pendingAnimation();
    const m = message("Alpha beta", true);
    stub(m.root, () => [first.animation, last.animation]);
    const word = m.container.querySelector("[data-sd-animate]");
    await m.update("Alpha beta gamma", false);
    expect(m.container.querySelector("[data-sd-animate]")).toBe(word);
    expect(m.spans()).toHaveLength(3);

    await first.finish();
    expect(m.spans()).toHaveLength(3);
    await last.finish();
    expect(m.spans()).toHaveLength(0);
    expect(m.container.textContent).toBe("Alpha beta gamma");
  });

  it("does not let completion of an earlier drain tear down a resumed stream", async () => {
    const previous = pendingAnimation();
    const current = pendingAnimation();
    let animations = [previous.animation];
    const m = message("Alpha", true);
    stub(m.root, () => animations);
    await m.update("Alpha", false);
    await m.update("Alpha beta", true);
    await previous.finish();
    animations = [current.animation];
    await m.update("Alpha beta gamma", false);
    expect(m.spans()).toHaveLength(3);
    await current.finish();
    expect(m.spans()).toHaveLength(0);
  });

  it("resamples animations when the final content changes during a drain", async () => {
    const previous = pendingAnimation();
    const current = pendingAnimation();
    let animations = [previous.animation];
    const m = message("Alpha", true);
    stub(m.root, () => animations);
    await m.update("Alpha", false);
    animations = [previous.animation, current.animation];
    await m.update("Alpha beta", false);
    await previous.finish();
    expect(m.spans()).toHaveLength(2);
    await current.finish();
    expect(m.spans()).toHaveLength(0);
  });

  it("does not wait for unrelated or infinite animations", async () => {
    const unrelated = pendingAnimation();
    unrelated.animation.animationName = "streamdown-blink";
    const infinite = pendingAnimation();
    infinite.animation.effect.getComputedTiming = () => ({
      endTime: Number.POSITIVE_INFINITY,
    });
    const m = message("Alpha", true);
    stub(m.root, () => [unrelated.animation, infinite.animation]);
    await m.update("Alpha", false);
    expect(m.spans()).toHaveLength(0);
  });

  it("settles the drain when a cancelled animation rejects", async () => {
    const rejections: unknown[] = [];
    const track = (reason: unknown) => rejections.push(reason);
    process.on("unhandledRejection", track);
    try {
      let cancel: (error: unknown) => void = () => undefined;
      const cancelled = {
        animationName: "sd-fadeIn",
        playState: "running",
        effect: { getComputedTiming: () => ({ endTime: 500 }) },
        finished: new Promise<void>((_resolve, reject) => {
          cancel = reject;
        }),
      };
      const m = message("Alpha", true);
      stub(m.root, () => [cancelled]);
      await m.update("Alpha", false);
      expect(m.spans()).toHaveLength(1);

      cancel(new DOMException("The animation was cancelled", "AbortError"));
      await flush();
      expect(m.spans()).toHaveLength(0);
      expect(m.container.textContent).toBe("Alpha");
      expect(rejections).toHaveLength(0);
    } finally {
      process.off("unhandledRejection", track);
    }
  });

  it("cleans up immediately when the container has no getAnimations", async () => {
    const m = message("Alpha beta", true);
    Object.defineProperty(m.root, "getAnimations", { value: undefined });
    await m.update("Alpha beta", false);
    expect(m.spans()).toHaveLength(0);
    expect(m.container.textContent).toBe("Alpha beta");
  });
});

describe("2.8.2 animation drain opt-out (#619)", () => {
  const configurable = () => {
    const [state, setState] = createSignal({
      animated: true,
      mode: "streaming" as "static" | "streaming",
      streaming: true,
    });
    const container = mount(() => (
      <Streamdown
        animated={state().animated ? { duration: 250 } : false}
        isAnimating={state().streaming}
        mode={state().mode}
      >
        {"Alpha beta"}
      </Streamdown>
    ));
    return {
      container,
      root: container.firstElementChild as HTMLElement,
      spans: () => container.querySelectorAll("[data-sd-animate]"),
      set: async (next: Partial<ReturnType<typeof state>>) => {
        setState((previous) => ({ ...previous, ...next }));
        await flush();
      },
    };
  };

  it.each([
    ["animated is turned off", { animated: false }],
    ["the mode switches to static", { mode: "static" as const }],
  ])("drops retained animations when %s mid-drain", async (_name, change) => {
    const pending = pendingAnimation();
    const m = configurable();
    stub(m.root, () => [pending.animation]);
    await m.set({ streaming: false });
    expect(m.spans()).toHaveLength(2);

    // No waiting on animation.finished: opting out wins over the drain.
    await m.set(change);
    expect(m.spans()).toHaveLength(0);
    // The abandoned drain must not resurrect the spans once it settles.
    await pending.finish();
    expect(m.spans()).toHaveLength(0);
  });
});

describe("2.8.2 animation history after clearing content (#619)", () => {
  const batch = "Alpha beta gamma delta epsilon zeta eta theta";
  const read = (container: Element) =>
    Array.from(container.querySelectorAll<HTMLElement>("[data-sd-animate]"));
  const delays = (container: Element) =>
    read(container).map((word) =>
      Number.parseFloat(word.style.getPropertyValue("--sd-delay") || "0"),
    );

  it.each([50, 1000])(
    "animates the first batch again after clearing at %i ms",
    async (elapsed) => {
      let now = 1000;
      vi.spyOn(performance, "now").mockImplementation(() => now);
      const [text, setText] = createSignal(batch);
      const container = mount(() => (
        <Streamdown animated={{ duration: 250, stagger: 40 }} isAnimating>
          {text()}
        </Streamdown>
      ));
      await flush();
      const first = delays(container);
      now += elapsed;
      // Streaming updates are coalesced per animation frame.
      const frame = () => new Promise((resolve) => setTimeout(resolve, 40));
      setText("");
      await frame();
      setText(batch);
      await frame();
      const words = read(container);
      expect(words).toHaveLength(8);
      for (const word of words)
        expect(word.style.getPropertyValue("--sd-duration")).toBe("250ms");
      expect(delays(container)).toEqual(first);
    },
  );

  it("restarts the opening batch at delay 0 with a custom backlog cap after a drain", async () => {
    let now = 1000;
    vi.spyOn(performance, "now").mockImplementation(() => now);
    const config = { duration: 250, maxBacklogMs: 60, stagger: 40 };
    const [state, setState] = createSignal({ text: batch, streaming: true });
    const container = mount(() => (
      <Streamdown animated={config} isAnimating={state().streaming}>
        {state().text}
      </Streamdown>
    ));
    await flush();
    const first = delays(container);
    expect(first).toHaveLength(8);
    expect(first[0]).toBe(0);
    expect(Math.max(...first)).toBe(60);

    const pending = pendingAnimation();
    stub(container.firstElementChild as HTMLElement, () => [pending.animation]);
    now += 1200;
    setState({ text: batch, streaming: false });
    await flush();
    expect(read(container)).toHaveLength(8);
    await pending.finish();
    expect(read(container)).toHaveLength(0);

    setState({ text: "", streaming: false });
    await flush();
    now += 100;
    setState({ text: batch, streaming: true });
    await flush();
    const replay = read(container);
    expect(replay).toHaveLength(8);
    for (const word of replay)
      expect(word.style.getPropertyValue("--sd-duration")).toBe("250ms");
    expect(delays(container)).toEqual(first);
  });
});

// Streamdown 2.8.2 reference: packages/streamdown/__tests__/
// animation-layout-whitespace.test.tsx. Solid renders whitespace in separate
// data-sd-animate-space hosts, so arriving text is compared without spaces.
const layoutPrefixes = [
  ["paragraph", "But in ourselves, that we"],
  ["tight list", "1. First\n2. But in ourselves, that we"],
  ["loose ordered list", "1. First\n\n2. But in ourselves, that we"],
  ["loose unordered list", "- First\n\n- But in ourselves, that we"],
  ["italic list item", "1. First\n\n2. *But in ourselves, that we"],
  ["nested list", "- First\n\n  - But in ourselves, that we"],
  ["quoted list", "> 1. First\n>\n> 2. But in ourselves, that we"],
];

describe.each(["word", "char"] as const)(
  "2.8.2 layout whitespace (%s) (#619)",
  (sep) => {
    it.each(layoutPrefixes)(
      "fades every arriving unit in a %s",
      async (_, prefix) => {
        const clock = vi.spyOn(performance, "now").mockReturnValue(1000);
        const [text, setText] = createSignal(prefix!);
        const container = mount(() => (
          <Streamdown
            animated={{ duration: 250, stagger: 10, sep }}
            isAnimating
          >
            {text()}
          </Streamdown>
        ));
        await flush();
        const read = () =>
          Array.from(
            container.querySelectorAll<HTMLElement>("[data-sd-animate]"),
          );
        const previous = read();
        const styles = previous.map((word) => word.getAttribute("style"));
        clock.mockReturnValue(1050);
        setText(`${prefix} are underlings.`);
        await new Promise((resolve) => setTimeout(resolve, 40));
        const updated = read();
        for (const [index, word] of previous.entries()) {
          expect(updated[index]).toBe(word);
          expect(word.getAttribute("style")).toBe(styles[index]);
        }
        const arrived = updated.slice(previous.length);
        expect(arrived.map((word) => word.textContent).join("")).toBe(
          "areunderlings.",
        );
        for (const word of arrived)
          expect(word.style.getPropertyValue("--sd-duration")).toBe("250ms");
        const delays = arrived.map((word) =>
          Number.parseFloat(word.style.getPropertyValue("--sd-delay") || "0"),
        );
        for (let index = 1; index < delays.length; index++)
          expect(delays[index]).toBeGreaterThan(delays[index - 1]!);
      },
    );
  },
);

it("2.8.2 preserves source whitespace between inline elements in the animation offsets (#619)", async () => {
  const clock = vi.spyOn(performance, "now").mockReturnValue(1000);
  const [text, setText] = createSignal("1. First\n\n2. *One* ");
  const container = mount(() => (
    <Streamdown animated={{ duration: 250, stagger: 10 }} isAnimating>
      {text()}
    </Streamdown>
  ));
  await flush();
  clock.mockReturnValue(1050);
  setText("1. First\n\n2. *One* **two** three");
  await new Promise((resolve) => setTimeout(resolve, 40));
  const words = Array.from(
    container.querySelectorAll<HTMLElement>("[data-sd-animate]"),
  );
  expect(words.slice(-2).map((word) => word.textContent)).toEqual([
    "two",
    "three",
  ]);
  for (const word of words.slice(-2))
    expect(word.style.getPropertyValue("--sd-duration")).toBe("250ms");
});

// Streamdown 2.8.2 reference: void-element-animation.test.tsx and
// animate.test.ts "code fence animation" (#619).
describe("2.8.2 fenced code animates as one unit (#619)", () => {
  const codeOf = (container: Element) =>
    container.querySelector('[data-streamdown="code-block"]');

  it("keeps the animated code wrapper when a streamed fence grows", async () => {
    const prefix = "### Code example\n\n```js\nconst x = 1";
    const [text, setText] = createSignal(prefix);
    const container = mount(() => (
      <Streamdown animated={{ duration: 500 }} isAnimating>
        {text()}
      </Streamdown>
    ));
    await flush();
    const code = codeOf(container);
    const wrapper = code?.closest("[data-sd-animate]");
    expect(wrapper).not.toBeNull();
    expect(wrapper?.getAttribute("style")).toContain("--sd-duration: 500ms");
    expect(code?.querySelector("[data-sd-animate]")).toBeNull();
    const style = wrapper?.getAttribute("style");

    setText(`${prefix}\nconst y = 2\n\`\`\``);
    await new Promise((resolve) => setTimeout(resolve, 40));
    expect(codeOf(container)).toBe(code);
    expect(code?.closest("[data-sd-animate]")).toBe(wrapper);
    expect(wrapper?.getAttribute("style")).toBe(style);
    expect(code?.textContent).toContain("const y = 2");
  });

  it("gives a replaced stream's fence a new unkeyed session, without remounting it", async () => {
    const [text, setText] = createSignal("```js\nconst first = 1;\n```");
    const container = mount(() => (
      <Streamdown animated isAnimating>
        {text()}
      </Streamdown>
    ));
    await flush();
    const wrapper = container.querySelector(
      '[data-streamdown="code-block-wrapper"]',
    );
    const code = codeOf(container);
    const first = wrapper?.getAttribute("data-sd-fence-session");
    expect(first).toBeTruthy();
    // Keyed sessions remount their host; the fence must not be keyed.
    expect(wrapper?.hasAttribute("data-sd-animation-session")).toBe(false);

    setText("```js\nconst second = 2;\n```");
    await new Promise((resolve) => setTimeout(resolve, 40));
    expect(
      container.querySelector('[data-streamdown="code-block-wrapper"]'),
    ).toBe(wrapper);
    expect(codeOf(container)).toBe(code);
    expect(wrapper?.getAttribute("data-sd-fence-session")).not.toBe(first);
  });

  it("reserves one timeline slot, so following text cascades after the fence", async () => {
    vi.spyOn(performance, "now").mockReturnValue(1000);
    const container = mount(() => (
      <Streamdown animated={{ duration: 250, stagger: 40 }} isAnimating>
        {"```js\nconst a = 1;\nconst b = 2;\n```\n\nAfter words"}
      </Streamdown>
    ));
    await flush();
    const wrapper =
      codeOf(container)?.closest<HTMLElement>("[data-sd-animate]");
    expect(wrapper?.style.getPropertyValue("--sd-delay") || "0ms").toBe("0ms");
    const words = Array.from(
      container.querySelectorAll<HTMLElement>("p [data-sd-animate]"),
    );
    expect(words.map((word) => word.textContent)).toEqual(["After", "words"]);
    const delays = words.map((word) =>
      Number.parseFloat(word.style.getPropertyValue("--sd-delay") || "0"),
    );
    expect(delays).toEqual([40, 80]);
  });

  it("keeps the wrapper animated until the fade finishes, then settles without a remount", async () => {
    const pending = pendingAnimation();
    const [streaming, setStreaming] = createSignal(true);
    const container = mount(() => (
      <Streamdown animated={{ duration: 250 }} isAnimating={streaming()}>
        {"### Code example\n\n```js\nconst x = 1\n```\n"}
      </Streamdown>
    ));
    await flush();
    const code = codeOf(container);
    const wrapper = code?.parentElement ?? null;
    expect(wrapper?.getAttribute("data-sd-animate")).not.toBeNull();
    expect(wrapper?.getAttribute("style")).toContain("--sd-duration: 250ms");
    stub(container.firstElementChild as HTMLElement, () => [pending.animation]);

    setStreaming(false);
    await flush();
    expect(codeOf(container)).toBe(code);
    expect(code?.parentElement).toBe(wrapper);
    expect(wrapper?.getAttribute("data-sd-animate")).not.toBeNull();

    await pending.finish();
    expect(container.querySelectorAll("[data-sd-animate]")).toHaveLength(0);
    expect(wrapper?.getAttribute("data-sd-animate")).toBeNull();
    expect(codeOf(container)).toBe(code);
    expect(code?.parentElement).toBe(wrapper);
  });
});

// Streamdown 2.8.2 reference: animation-lifetime.test.tsx (#619).
describe("2.8.2 animation lifetime (#619)", () => {
  const frame = () => new Promise((resolve) => setTimeout(resolve, 40));
  const read = (container: Element) =>
    Array.from(container.querySelectorAll<HTMLElement>("[data-sd-animate]"));

  it("preserves pending and active fades across fast updates, then settles them", async () => {
    let now = 1000;
    vi.spyOn(performance, "now").mockImplementation(() => now);
    const [text, setText] = createSignal("One two three");
    const container = mount(() => (
      <Streamdown animated={{ duration: 250, stagger: 100 }} isAnimating>
        {text()}
      </Streamdown>
    ));
    await flush();
    const words = read(container);
    const styles = words.map((word) => word.getAttribute("style"));
    expect(words).toHaveLength(3);

    now += 50;
    setText("One two three four");
    await frame();
    const updated = read(container);
    for (const [index, word] of words.entries()) {
      expect(updated[index]).toBe(word);
      expect(word.getAttribute("style")).toBe(styles[index]);
    }

    now += 50;
    setText("One two three four five");
    await frame();
    for (const [index, word] of words.entries())
      expect(word.getAttribute("style")).toBe(styles[index]);

    now = 1600;
    setText("One two three four five six");
    await frame();
    for (const word of words)
      expect(word.style.getPropertyValue("--sd-duration")).toBe("0ms");
    const last = read(container).at(-1);
    expect(last?.textContent?.trim()).toBe("six");
    expect(last?.style.getPropertyValue("--sd-duration")).toBe("250ms");
  });

  it("keeps a partial word's fade while tokens extend that word", async () => {
    let now = 1000;
    vi.spyOn(performance, "now").mockImplementation(() => now);
    const [text, setText] = createSignal("Hel");
    const container = mount(() => (
      <Streamdown animated={{ duration: 250 }} isAnimating>
        {text()}
      </Streamdown>
    ));
    await flush();
    const word = container.querySelector<HTMLElement>("[data-sd-animate]");
    const style = word?.getAttribute("style");
    now += 50;
    setText("Hello");
    await frame();
    expect(container.querySelector("[data-sd-animate]")).toBe(word);
    expect(word?.textContent).toBe("Hello");
    expect(word?.getAttribute("style")).toBe(style);
  });
});
