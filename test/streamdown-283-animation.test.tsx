import process from "node:process";
import { afterEach, describe, expect, it } from "vitest";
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
afterEach(() => cleanups.splice(0).forEach((f) => f()));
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
