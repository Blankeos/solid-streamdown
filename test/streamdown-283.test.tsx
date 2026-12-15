import { afterEach, describe, expect, it, vi } from "vitest";
import { type JSX } from "solid-js";
import { render } from "solid-js/web";
import { Streamdown } from "../src/stream-markdown";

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
