import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Component, JSX } from "solid-js";
import { render } from "solid-js/web";
import rehypeRaw from "rehype-raw";

// Streamdown 2.8.3 reference: vercel/streamdown 9c2445d (#814),
// packages/streamdown/__tests__/{core,index}-entry.test.tsx.
// Each package entry is bundled on its own, so the core entry never loads the
// raw HTML defaults. Fresh module graphs reproduce that here.
const html = "Hello <kbd>Ctrl</kbd> world";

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
const tick = (ms = 5) => new Promise((resolve) => setTimeout(resolve, ms));
beforeEach(() => vi.resetModules());
afterEach(() => cleanups.splice(0).forEach((f) => f()));

type Entry = {
  Streamdown: Component<Record<string, unknown>>;
  defaultRehypePlugins: Record<string, unknown>;
  registerRawHtmlPlugin: (plugin: unknown) => void;
};
// Solid's web runtime must stay shared with this file's render().
const load = async (path: "../src/core" | "../src/index") =>
  (await import(/* @vite-ignore */ path)) as unknown as Entry;

describe("2.8.3 core entry (#814)", () => {
  it("does not expose an internal component factory", async () => {
    const core = await load("../src/core");
    expect("createStreamdown" in core).toBe(false);
    expect("coreDefaultRehypePlugins" in core).toBe(false);
  });

  it("does not include rehype-raw in its defaults", async () => {
    const { defaultRehypePlugins } = await load("../src/core");
    expect(Object.keys(defaultRehypePlugins)).not.toContain("raw");
    expect(Object.values(defaultRehypePlugins)).not.toContain(rehypeRaw);
  });

  it("escapes raw HTML to text by default", async () => {
    const { Streamdown } = await load("../src/core");
    const container = mount(() => (
      <Streamdown mode="static">{html}</Streamdown>
    ));
    await tick();
    expect(container.querySelector("kbd")).toBeNull();
    expect(container.textContent).toContain("<kbd>Ctrl</kbd>");
  });

  it("escapes raw HTML while streaming too", async () => {
    const { Streamdown } = await load("../src/core");
    const container = mount(() => <Streamdown>{html}</Streamdown>);
    await tick();
    expect(container.querySelector("kbd")).toBeNull();
    expect(container.textContent).toContain("<kbd>Ctrl</kbd>");
  });

  it("keeps escaping when unregistered rehype-raw is passed, renders once registered", async () => {
    const { Streamdown, defaultRehypePlugins, registerRawHtmlPlugin } =
      await load("../src/core");
    const plugins = [rehypeRaw, ...Object.values(defaultRehypePlugins)];
    const before = mount(() => (
      <Streamdown mode="static" rehypePlugins={plugins}>
        {html}
      </Streamdown>
    ));
    await tick();
    expect(before.querySelector("kbd")).toBeNull();

    registerRawHtmlPlugin(rehypeRaw);
    const after = mount(() => (
      <Streamdown
        mode="static"
        rehypePlugins={[rehypeRaw, ...Object.values(defaultRehypePlugins)]}
      >
        {html}
      </Streamdown>
    ));
    await tick();
    expect(after.querySelector("kbd")?.textContent).toBe("Ctrl");
  });
});

describe("2.8.3 main entry keeps raw HTML (#814)", () => {
  it("does not expose the internal component factory", async () => {
    const main = await load("../src/index");
    expect("createStreamdown" in main).toBe(false);
  });

  it("is a different component from the core one, even when both load", async () => {
    const main = await load("../src/index");
    const core = await load("../src/core");
    expect(main.Streamdown).not.toBe(core.Streamdown);
    const container = mount(() => (
      <core.Streamdown mode="static">{html}</core.Streamdown>
    ));
    await tick();
    expect(container.querySelector("kbd")).toBeNull();
  });

  it("prepends rehype-raw to the core defaults", async () => {
    const core = await load("../src/core");
    vi.resetModules();
    const { defaultRehypePlugins } = await load("../src/index");
    expect(Object.keys(defaultRehypePlugins)).toEqual([
      "raw",
      ...Object.keys(core.defaultRehypePlugins),
    ]);
    expect(defaultRehypePlugins.raw).toBe(rehypeRaw);
  });

  it("renders raw HTML by default", async () => {
    const { Streamdown } = await load("../src/index");
    const container = mount(() => (
      <Streamdown mode="static">{html}</Streamdown>
    ));
    await tick();
    expect(container.querySelector("kbd")?.textContent).toBe("Ctrl");
  });

  it("still applies allowedTags with the default plugins", async () => {
    const { Streamdown } = await load("../src/index");
    const container = mount(() => (
      <Streamdown allowedTags={{ mention: ["user_id"] }} mode="static">
        {'Hi <mention user_id="1">@far</mention>'}
      </Streamdown>
    ));
    await tick();
    expect(container.querySelector("mention")?.getAttribute("user_id")).toBe(
      "1",
    );
  });
});
