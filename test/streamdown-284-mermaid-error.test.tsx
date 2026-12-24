import { afterEach, describe, expect, it, vi } from "vitest";
import { createSignal, type JSX } from "solid-js";
import { render } from "solid-js/web";
import type { Element } from "hast";
import { FeatureBlock, FeatureContext } from "../src/feature-block";
import type { MermaidErrorComponentProps } from "../src/types";

// Streamdown 2.8.4 reference: vercel/streamdown tag streamdown@2.8.4 (3cb4202),
// __tests__/mermaid-component.test.tsx (#859).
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
});
async function waitFor(check: () => void, timeout = 1000) {
  const started = Date.now();
  for (;;) {
    try {
      check();
      return;
    } catch (error) {
      if (Date.now() - started > timeout) throw error;
      await new Promise((resolve) => setTimeout(resolve, 5));
    }
  }
}
const element = (code: string): Element => ({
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
});
const validSvg =
  '<svg data-testid="valid-svg" viewBox="0 0 100 50"><text>Valid</text></svg>';
const plugin = (
  render: (id: string, code: string) => Promise<{ svg: string }>,
) => ({
  name: "mermaid" as const,
  type: "diagram" as const,
  language: "mermaid",
  getMermaid: () => ({ initialize() {}, render }),
});

describe("2.8.4 Mermaid error with a last valid diagram (#859)", () => {
  const setup = (mermaid?: MermaidOptionsLike) => {
    vi.stubGlobal("IntersectionObserver", undefined);
    const render = vi.fn().mockResolvedValueOnce({ svg: validSvg });
    const [chart, setChart] = createSignal("graph TD; A-->B");
    const root = mount(() => (
      <FeatureContext.Provider
        value={{ plugins: { mermaid: plugin(render) }, mermaid, controls: false }}
      >
        <FeatureBlock element={() => element(chart())} />
      </FeatureContext.Provider>
    ));
    return { root, render, setChart };
  };
  type MermaidOptionsLike = {
    errorComponent?: (props: MermaidErrorComponentProps) => JSX.Element;
  };

  it("shows an error when a previously valid chart becomes invalid", async () => {
    const { root, render, setChart } = setup();
    await waitFor(() =>
      expect(root.querySelector('[data-testid="valid-svg"]')).toBeTruthy(),
    );
    render.mockRejectedValueOnce(new Error("Parse error on line 2"));
    setChart("new invalid chart");
    await waitFor(() =>
      expect(root.textContent).toContain("Parse error on line 2"),
    );
    // The last valid diagram stays visible below the error
    expect(root.querySelector('[data-testid="valid-svg"]')).toBeTruthy();

    // The default inline banner retries the current chart
    render.mockResolvedValueOnce({ svg: validSvg });
    const retry = [...root.querySelectorAll("button")].find(
      (button) => button.textContent === "Retry",
    );
    expect(retry).toBeTruthy();
    retry!.click();
    await waitFor(() =>
      expect(root.textContent).not.toContain("Parse error on line 2"),
    );
    expect(render).toHaveBeenLastCalledWith(
      expect.any(String),
      "new invalid chart",
    );
  });

  it("renders the custom error component alongside the last valid SVG", async () => {
    let receivedCause: unknown;
    const CustomError = (props: MermaidErrorComponentProps) => {
      receivedCause = props.cause;
      return (
        <div data-testid="custom-error">
          Custom Error: {props.error} (hasFallback: {String(props.hasFallback)})
          <button onClick={props.retry} type="button">
            Retry
          </button>
        </div>
      );
    };
    const { root, render, setChart } = setup({ errorComponent: CustomError });
    await waitFor(() =>
      expect(root.querySelector('[data-testid="valid-svg"]')).toBeTruthy(),
    );
    const thrown = new Error("Parse error on line 2");
    render.mockRejectedValueOnce(thrown);
    setChart("new invalid chart");
    await waitFor(() => {
      const customError = root.querySelector('[data-testid="custom-error"]');
      expect(customError).toBeTruthy();
      expect(customError?.textContent).toContain("Parse error on line 2");
      expect(customError?.textContent).toContain("hasFallback: true");
      expect(customError?.querySelector("button")).toBeTruthy();
    });
    // The last valid diagram stays visible alongside the custom error
    expect(root.querySelector('[data-testid="valid-svg"]')).toBeTruthy();
    expect(receivedCause).toBe(thrown);
  });

  it("passes hasFallback false when there is no diagram to keep", async () => {
    vi.stubGlobal("IntersectionObserver", undefined);
    const received: boolean[] = [];
    const CustomError = (props: MermaidErrorComponentProps) => {
      received.push(props.hasFallback);
      return <div data-testid="custom-error">{props.error}</div>;
    };
    const root = mount(() => (
      <FeatureContext.Provider
        value={{
          plugins: {
            mermaid: plugin(() => Promise.reject(new Error("Bad chart"))),
          },
          mermaid: { errorComponent: CustomError },
        }}
      >
        <FeatureBlock element={() => element("bad")} />
      </FeatureContext.Provider>
    ));
    await waitFor(() =>
      expect(root.querySelector('[data-testid="custom-error"]')).toBeTruthy(),
    );
    expect(received).toEqual([false]);
    expect(root.querySelector("svg")).toBeNull();
  });
});
