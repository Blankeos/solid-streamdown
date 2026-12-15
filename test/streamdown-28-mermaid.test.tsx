import { afterEach, describe, expect, it, vi } from "vitest";
import { createSignal, type JSX } from "solid-js";
import { render } from "solid-js/web";
import type { Element } from "hast";
import mermaidLib from "mermaid";
import { FeatureBlock, FeatureContext } from "../src/feature-block";
import { BlockIncompleteContext } from "../src/block-incomplete-context";
import { PanZoom } from "../src/mermaid";
import { normalizeMermaidInlineSvg } from "../src/mermaid-utils";
import { createMermaidPlugin } from "../src/plugins/mermaid";
import { Streamdown } from "../src/stream-markdown";
import type { MermaidErrorComponentProps } from "../src/types";

// Streamdown 2.8.1 reference: vercel/streamdown tag streamdown@2.8.1 (9e8fb51).
const cleanups: (() => void)[] = [];
function mount(ui: () => JSX.Element) {
  const root = document.createElement("div");
  document.body.append(root);
  const dispose = render(ui, root);
  cleanups.push(() => {
    dispose();
    root.remove();
  });
  return root;
}
afterEach(() => {
  cleanups.splice(0).forEach((f) => f());
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
const tick = (ms = 5) => new Promise((resolve) => setTimeout(resolve, ms));
async function waitFor(check: () => void, timeout = 1000) {
  const started = Date.now();
  for (;;) {
    try {
      check();
      return;
    } catch (error) {
      if (Date.now() - started > timeout) throw error;
      await tick();
    }
  }
}
function element(code: string): Element {
  return {
    type: "element",
    tagName: "pre",
    properties: {},
    children: [
      {
        type: "element",
        tagName: "code",
        properties: { className: ["language-mermaid"] },
        children: [{ type: "text", value: code }],
      },
    ],
  };
}
const svg = (code: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 50"><text>${code}</text></svg>`;
type Render = (id: string, code: string) => Promise<{ svg: string }>;
const plugin = (render: Render) => ({
  name: "mermaid" as const,
  type: "diagram" as const,
  language: "mermaid",
  getMermaid: () => ({ initialize() {}, render }),
});
function deferredRender() {
  const pending: {
    code: string;
    resolve: (value: { svg: string }) => void;
    reject: (error: unknown) => void;
  }[] = [];
  const render = vi.fn(
    (_id: string, code: string) =>
      new Promise<{ svg: string }>((resolve, reject) =>
        pending.push({ code, resolve, reject }),
      ),
  );
  return { render, pending };
}

describe("2.8.0 Mermaid errorComponent cause (#722)", () => {
  const mountWithError = (thrown: unknown) => {
    vi.stubGlobal("IntersectionObserver", undefined);
    const received: unknown[] = [];
    const CustomError = (props: MermaidErrorComponentProps) => {
      received.push(props.cause);
      return <div data-testid="custom-error">{props.error}</div>;
    };
    const root = mount(() => (
      <FeatureContext.Provider
        value={{
          plugins: { mermaid: plugin(() => Promise.reject(thrown)) },
          mermaid: { errorComponent: CustomError },
        }}
      >
        <FeatureBlock element={() => element("invalid")} />
      </FeatureContext.Provider>
    ));
    return { root, received };
  };

  it("passes the original thrown error as cause to the custom error component", async () => {
    const original = Object.assign(new Error("Parse error"), {
      hash: { token: 1, expected: ["'SQE'"] },
    });
    const { root, received } = mountWithError(original);
    await waitFor(() =>
      expect(root.querySelector('[data-testid="custom-error"]')).toBeTruthy(),
    );
    expect(root.textContent).toContain("Parse error");
    expect(received.at(-1)).toBe(original);
  });

  it("passes non-Error thrown values as cause", async () => {
    const thrown = { hash: { line: 3 } };
    const { root, received } = mountWithError(thrown);
    await waitFor(() =>
      expect(root.querySelector('[data-testid="custom-error"]')).toBeTruthy(),
    );
    expect(received.at(-1)).toBe(thrown);
  });
});

describe("2.8.0 Mermaid partial charts while streaming (#668)", () => {
  const mountStreaming = (code: string) => {
    vi.stubGlobal("IntersectionObserver", undefined);
    const { render, pending } = deferredRender();
    const [incomplete, setIncomplete] = createSignal(true);
    const root = mount(() => (
      <FeatureContext.Provider value={{ plugins: { mermaid: plugin(render) } }}>
        <BlockIncompleteContext.Provider value={incomplete}>
          <FeatureBlock element={() => element(code)} />
        </BlockIncompleteContext.Provider>
      </FeatureContext.Provider>
    ));
    return { root, render, pending, setIncomplete };
  };

  it("does not show an error for a partial chart while the fence streams", async () => {
    const { root, render, pending } = mountStreaming("graph TD;\n    A--");
    await waitFor(() => expect(render).toHaveBeenCalledTimes(1));
    pending[0].reject(new Error("Parse error on line 2"));
    await tick(20);
    expect(root.textContent).not.toContain("Parse error");
    expect(root.textContent).not.toContain("Mermaid Error");
    expect(root.textContent).toContain("Loading diagram");
  });

  it("shows the error once the fence closes with the same chart", async () => {
    const { root, render, pending, setIncomplete } =
      mountStreaming("graph TD;\n    A--");
    await waitFor(() => expect(render).toHaveBeenCalledTimes(1));
    pending[0].reject(new Error("Parse error on line 2"));
    await tick(20);
    setIncomplete(false);
    await waitFor(() => expect(render).toHaveBeenCalledTimes(2));
    pending[1].reject(new Error("Parse error on line 2"));
    await waitFor(() =>
      expect(root.textContent).toContain("Parse error on line 2"),
    );
  });
});

describe("2.8.0 Mermaid SVG stays stable for an unchanged chart (#693)", () => {
  it("keeps the rendered SVG node and does not re-render when later content streams in", async () => {
    vi.stubGlobal("IntersectionObserver", undefined);
    const render = vi.fn(async (_id: string, code: string) => ({
      svg: svg(code),
    }));
    const chart = "```mermaid\ngraph TD; A-->B\n```\n\n";
    const [text, setText] = createSignal(`${chart}First`);
    const plugins = { mermaid: plugin(render) };
    const root = mount(() => (
      <Streamdown plugins={plugins} controls={false}>
        {text()}
      </Streamdown>
    ));
    await waitFor(() => expect(root.querySelector("svg")).toBeTruthy());
    const node = root.querySelector("svg");
    setText(`${chart}First paragraph keeps streaming`);
    await tick(20);
    expect(root.querySelector("svg")).toBe(node);
    expect(render).toHaveBeenCalledTimes(1);
  });
});

describe("2.8.1 Mermaid inline SVG size normalization (#772)", () => {
  const rootAttributes = (output: string) => {
    const doc = new DOMParser().parseFromString(output, "text/html");
    const root = doc.querySelector("svg");
    if (!root) throw new Error("Expected root <svg> element");
    return Array.from(root.attributes).map((attr) => attr.name);
  };
  const payloadBody =
    '<style>#m{font-family:x" onanimationstart="alert(1)" a=";}</style><text>Test</text></svg>';

  it.each([["$'"], ["$&"], ["$`"], ["$$"]])(
    "does not expand %s replacement patterns from the viewBox",
    (token) => {
      const input = `<svg width="100%" style="max-width: 900px;" viewBox="0 0 900${token} 500">${payloadBody}`;
      const output = normalizeMermaidInlineSvg(input);
      expect(output).toContain(`viewBox="0 0 900${token} 500"`);
      expect(output.endsWith(payloadBody)).toBe(true);
      expect(rootAttributes(output).some((name) => name.startsWith("on"))).toBe(
        false,
      );
    },
  );

  it("does not expand replacement patterns from the svg tag without a style attribute", () => {
    const input = `<svg width="100%" viewBox="0 0 900$' 500">${payloadBody}`;
    const output = normalizeMermaidInlineSvg(input);
    expect(output).toContain(`viewBox="0 0 900$' 500"`);
    expect(rootAttributes(output).some((name) => name.startsWith("on"))).toBe(
      false,
    );
  });

  it("does not expand replacement patterns from preserved style declarations", () => {
    const input = `<svg width="100%" style="max-width: 900px; font-family: a$'" viewBox="0 0 900 500">${payloadBody}`;
    const output = normalizeMermaidInlineSvg(input);
    expect(output).toContain("font-family: a$';");
    expect(output.endsWith(payloadBody)).toBe(true);
    expect(rootAttributes(output).some((name) => name.startsWith("on"))).toBe(
      false,
    );
  });
});

describe("2.8.1 Mermaid wheel with hidden zoom controls (#761)", () => {
  const mountPanZoom = () => {
    const root = mount(() => (
      <FeatureContext.Provider value={{}}>
        <PanZoom initialZoom={1} showControls={false} zoomStep={0.1}>
          <div>Content</div>
        </PanZoom>
      </FeatureContext.Provider>
    ));
    return {
      viewport: root.querySelector<HTMLElement>(".sd-panzoom-viewport")!,
      content: root.querySelector<HTMLElement>(".sd-panzoom-content")!,
    };
  };

  it("lets a plain wheel scroll the page when controls are hidden", () => {
    const { viewport, content } = mountPanZoom();
    const event = new WheelEvent("wheel", {
      deltaY: 100,
      bubbles: true,
      cancelable: true,
    });
    viewport.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(false);
    expect(content.style.transform).toContain("scale(1)");
  });

  it("still zooms on ctrl + wheel when controls are hidden", () => {
    const { viewport, content } = mountPanZoom();
    const event = new WheelEvent("wheel", {
      deltaY: 100,
      ctrlKey: true,
      bubbles: true,
      cancelable: true,
    });
    viewport.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    expect(content.style.transform).toContain("scale(0.9)");
  });
});

describe("2.8.0 Mermaid fullscreen dialog (#735, #738, #743)", () => {
  const openFullscreen = async (
    controls: Record<string, unknown> = {},
    focusTrigger = true,
  ) => {
    vi.stubGlobal("IntersectionObserver", undefined);
    const root = mount(() => (
      <FeatureContext.Provider
        value={{
          plugins: {
            mermaid: plugin(async (_id, code) => ({ svg: svg(code) })),
          },
          controls,
        }}
      >
        <FeatureBlock element={() => element("graph TD; A-->B")} />
      </FeatureContext.Provider>
    ));
    await waitFor(() => expect(root.querySelector("svg")).toBeTruthy());
    const openBtn = root.querySelector<HTMLButtonElement>(
      'button[title="View fullscreen"]',
    )!;
    if (focusTrigger) openBtn.focus();
    openBtn.click();
    await tick();
    const overlay = document.querySelector<HTMLElement>(
      '[data-streamdown="mermaid-fullscreen"]',
    )!;
    expect(overlay).toBeTruthy();
    return { root, openBtn, overlay };
  };
  const key = (target: EventTarget, init: KeyboardEventInit) =>
    target.dispatchEvent(
      new KeyboardEvent("keydown", {
        bubbles: true,
        cancelable: true,
        ...init,
      }),
    );
  const isOpen = () =>
    !!document.querySelector('[data-streamdown="mermaid-fullscreen"]');

  it("forwards controls.mermaid.copy onCopy to the fullscreen copy button", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText } });
    const onCopy = vi.fn();
    const onError = vi.fn();
    const { overlay } = await openFullscreen({
      mermaid: { copy: { onCopy, onError } },
    });
    const copy = overlay.querySelector<HTMLButtonElement>(
      'button[data-streamdown="code-block-copy-button"]',
    );
    expect(copy).toBeTruthy();
    copy!.click();
    await waitFor(() => {
      expect(writeText).toHaveBeenCalledWith("graph TD; A-->B");
      expect(onCopy).toHaveBeenCalled();
    });
    expect(onError).not.toHaveBeenCalled();
  });

  it("forwards controls.mermaid.copy onError to the fullscreen copy button", async () => {
    const failure = new Error("Clipboard write rejected");
    vi.stubGlobal("navigator", {
      ...navigator,
      clipboard: { writeText: vi.fn().mockRejectedValue(failure) },
    });
    const onCopy = vi.fn();
    const onError = vi.fn();
    const { overlay } = await openFullscreen({
      mermaid: { copy: { onCopy, onError } },
    });
    overlay
      .querySelector<HTMLButtonElement>(
        'button[data-streamdown="code-block-copy-button"]',
      )!
      .click();
    await waitFor(() => expect(onError).toHaveBeenCalledWith(failure));
    expect(onCopy).not.toHaveBeenCalled();
  });

  it("moves focus into the dialog, onto the close button", async () => {
    const { overlay } = await openFullscreen();
    expect(document.activeElement).toBe(
      overlay.querySelector('button[title="Exit fullscreen"]'),
    );
  });

  it("keeps Tab and Shift+Tab inside the dialog and leaves middle controls to the browser", async () => {
    const { overlay } = await openFullscreen();
    const buttons = Array.from(
      overlay.querySelectorAll<HTMLButtonElement>("button:not([disabled])"),
    );
    expect(buttons.length).toBeGreaterThan(2);
    const first = buttons[0];
    const last = buttons.at(-1)!;
    last.focus();
    key(last, { key: "Tab" });
    expect(document.activeElement).toBe(first);
    key(first, { key: "Tab", shiftKey: true });
    expect(document.activeElement).toBe(last);
    const middle = buttons[1];
    middle.focus();
    expect(key(middle, { key: "Tab" })).toBe(true);
    expect(document.activeElement).toBe(middle);
    middle.blur();
    key(document.body, { key: "Tab" });
    expect(document.activeElement).toBe(first);
  });

  it("closes on Escape from a focused toolbar control and returns focus to the fullscreen button", async () => {
    const { openBtn, overlay } = await openFullscreen();
    const copy = overlay.querySelector<HTMLButtonElement>(
      'button[data-streamdown="code-block-copy-button"]',
    )!;
    copy.focus();
    key(copy, { key: "Enter" });
    expect(isOpen()).toBe(true);
    key(copy, { key: "Escape" });
    await tick();
    expect(isOpen()).toBe(false);
    expect(document.activeElement).toBe(openBtn);
  });

  it("returns focus to the fullscreen button after a backdrop click", async () => {
    const { openBtn, overlay } = await openFullscreen();
    overlay.click();
    await tick();
    expect(isOpen()).toBe(false);
    expect(document.activeElement).toBe(openBtn);
  });

  it("returns focus to the fullscreen button when it was not focused before opening", async () => {
    const { openBtn, overlay } = await openFullscreen({}, false);
    overlay
      .querySelector<HTMLButtonElement>('button[title="Exit fullscreen"]')!
      .click();
    await tick();
    expect(isOpen()).toBe(false);
    expect(document.activeElement).toBe(openBtn);
  });
});

describe("2.8.0 @streamdown/mermaid native defaults (#730)", () => {
  // 1.0.6 (#826): config reaches Mermaid's singleton only when a view renders.
  const spy = () => {
    vi.spyOn(mermaidLib, "render").mockResolvedValue({
      svg: "<svg />",
      diagramType: "flowchart",
    });
    return vi.spyOn(mermaidLib, "initialize").mockImplementation(() => undefined);
  };
  const graph = "graph TD; A-->B";

  it("preserves the plugin's theme and font defaults by default", async () => {
    const initialize = spy();
    const view = createMermaidPlugin().getMermaid();
    view.initialize({});
    await view.render("native-defaults", graph);
    expect(initialize).toHaveBeenCalledWith(
      expect.objectContaining({
        theme: "default",
        fontFamily: "monospace",
        startOnLoad: false,
        securityLevel: "strict",
        suppressErrorRendering: true,
      }),
    );
  });

  it("omits theme and font when native defaults are enabled", async () => {
    const initialize = spy();
    const view = createMermaidPlugin({ useMermaidDefaults: true }).getMermaid();
    view.initialize({});
    await view.render("native-defaults", graph);
    const config = initialize.mock.calls.at(-1)?.[0];
    expect(config).not.toHaveProperty("theme");
    expect(config).not.toHaveProperty("fontFamily");
    expect(config).toMatchObject({
      startOnLoad: false,
      securityLevel: "strict",
      suppressErrorRendering: true,
    });
  });

  it("allows explicit theme and font overrides in native mode", async () => {
    const initialize = spy();
    const view = createMermaidPlugin({
      useMermaidDefaults: true,
      config: { theme: "dark", fontFamily: "Inter" },
    }).getMermaid();
    view.initialize({});
    await view.render("native-defaults", graph);
    expect(initialize).toHaveBeenCalledWith(
      expect.objectContaining({ theme: "dark", fontFamily: "Inter" }),
    );
  });

  it("allows getMermaid config to override native defaults", async () => {
    const initialize = spy();
    await createMermaidPlugin({ useMermaidDefaults: true })
      .getMermaid({ theme: "dark", fontFamily: "Inter" })
      .render("native-overrides", graph);
    expect(initialize).toHaveBeenCalledWith(
      expect.objectContaining({
        theme: "dark",
        fontFamily: "Inter",
        startOnLoad: false,
        securityLevel: "strict",
        suppressErrorRendering: true,
      }),
    );
  });
});
