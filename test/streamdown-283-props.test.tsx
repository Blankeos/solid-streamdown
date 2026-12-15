import { afterEach, describe, expect, it, vi } from "vitest";
import { createSignal, useContext, type JSX } from "solid-js";
import { render } from "solid-js/web";
import type { Pluggable } from "unified";
import { Block } from "../src/block";
import { Streamdown } from "../src/stream-markdown";
import { StreamdownContext } from "../src/streamdown-context";
import type { BlockProps, StreamdownProps } from "../src/types";

// Streamdown 2.8.2/2.8.3 reference: vercel/streamdown 167e32f (#758) and
// 6058d2a (#820), packages/streamdown/__tests__/props-rerender.test.tsx.
// React needed memo fixes; Solid props are reactive, so these lock in that
// every option still applies when the Markdown does not change.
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
const tick = (ms = 5) => new Promise((resolve) => setTimeout(resolve, ms));

type Props = Partial<StreamdownProps>;
function setup(initial: Props, children: string) {
  const [props, setProps] = createSignal<Props>(initial);
  const container = mount(() => (
    <Streamdown {...props()}>{children}</Streamdown>
  ));
  return {
    container,
    update: async (next: Props) => {
      setProps((previous) => ({ ...previous, ...next }));
      await tick();
    },
  };
}

const ContextProbe = (props: { children?: JSX.Element }) => {
  const ctx = useContext(StreamdownContext);
  return (
    <p
      data-controls={JSON.stringify(ctx.controls)}
      data-mermaid={JSON.stringify(ctx.mermaid?.config)}
      data-portal={ctx.portal ? "set" : "unset"}
    >
      {props.children}
    </p>
  );
};
const components = { p: ContextProbe };

const uppercase = () => (tree: { children: unknown[] }) => {
  const visit = (node: any) => {
    if (node.type === "text") node.value = node.value.toUpperCase();
    for (const child of node.children ?? []) visit(child);
  };
  visit(tree);
};

describe("2.8.2 prop changes with unchanged Markdown (#758)", () => {
  for (const mode of ["static", "streaming"] as const) {
    describe(`${mode} mode`, () => {
      it("applies a changed mermaid option", async () => {
        const { container, update } = setup(
          { components, mode, mermaid: { config: { theme: "default" } } },
          "hello",
        );
        await tick();
        const p = () => container.querySelector("p");
        expect(p()?.getAttribute("data-mermaid")).toBe('{"theme":"default"}');
        await update({ mermaid: { config: { theme: "dark" } } });
        expect(p()?.getAttribute("data-mermaid")).toBe('{"theme":"dark"}');
      });

      it("applies changed controls", async () => {
        const { container, update } = setup(
          { components, mode, controls: true },
          "hello",
        );
        await tick();
        const p = () => container.querySelector("p");
        expect(p()?.getAttribute("data-controls")).toBe("true");
        await update({ controls: false });
        expect(p()?.getAttribute("data-controls")).toBe("false");
      });

      it("applies a changed portal", async () => {
        const { container, update } = setup({ components, mode }, "hello");
        await tick();
        const p = () => container.querySelector("p");
        expect(p()?.getAttribute("data-portal")).toBe("unset");
        await update({ portal: document.body });
        expect(p()?.getAttribute("data-portal")).toBe("set");
      });

      it("applies changed remarkPlugins", async () => {
        const { container, update } = setup(
          { mode, remarkPlugins: [] },
          "hello",
        );
        await tick();
        expect(container.textContent).toBe("hello");
        await update({ remarkPlugins: [uppercase as Pluggable] });
        expect(container.textContent).toBe("HELLO");
      });

      it("applies changed rehypePlugins", async () => {
        const { container, update } = setup(
          { mode, rehypePlugins: [] },
          "hello",
        );
        await tick();
        expect(container.textContent).toBe("hello");
        await update({ rehypePlugins: [uppercase as Pluggable] });
        expect(container.textContent).toBe("HELLO");
      });

      it("applies changed allowedTags", async () => {
        const { container, update } = setup(
          { mode },
          '<mention user_id="1">hi</mention>',
        );
        await tick();
        expect(container.querySelector("mention")).toBeNull();
        await update({ allowedTags: { mention: ["user_id"] } });
        expect(
          container.querySelector("mention")?.getAttribute("user_id"),
        ).toBe("1");
      });

      it("applies changed icons", async () => {
        const Custom = (props: JSX.SvgSVGAttributes<SVGSVGElement>) => (
          <svg data-custom="yes" {...props} />
        );
        const { container, update } = setup(
          { mode },
          "```js\nconst a = 1;\n```",
        );
        await tick(30);
        expect(container.querySelector("[data-custom]")).toBeNull();
        await update({ icons: { CopyIcon: Custom } });
        expect(container.querySelector("[data-custom]")).not.toBeNull();
      });

      it("applies changed react-markdown style options together", async () => {
        const md = "Hello *world* and [a link](https://example.com/a)";
        const { container, update } = setup(
          { mode, linkSafety: { enabled: false } },
          md,
        );
        await tick();
        expect(container.querySelector("a")?.getAttribute("href")).toBe(
          "https://example.com/a",
        );
        expect(container.querySelector("em")).not.toBeNull();
        await update({
          disallowedElements: ["em"],
          urlTransform: (url: string) =>
            url.replace("example.com", "rewritten.test"),
        });
        expect(container.querySelector("a")?.getAttribute("href")).toContain(
          "rewritten.test",
        );
        expect(container.querySelector("em")).toBeNull();
      });
    });
  }
});

describe("2.8.3 react-markdown option changes with unchanged Markdown (#820)", () => {
  const md = "Hello *world* and [a link](https://example.com/a)";
  const rewrite = (url: string) => url.replace("example.com", "rewritten.test");

  for (const mode of ["static", "streaming"] as const) {
    describe(`${mode} mode`, () => {
      const start = async (initial: Props = {}) => {
        const result = setup(
          { mode, linkSafety: { enabled: false }, ...initial },
          md,
        );
        await tick();
        return result;
      };

      it("applies a changed urlTransform", async () => {
        const { container, update } = await start();
        await update({ urlTransform: rewrite });
        expect(container.querySelector("a")?.getAttribute("href")).toContain(
          "rewritten.test",
        );
      });

      it("applies changed disallowedElements", async () => {
        const { container, update } = await start();
        await update({ disallowedElements: ["em"] });
        expect(container.querySelector("em")).toBeNull();
      });

      it("applies changed allowedElements", async () => {
        const { container, update } = await start();
        await update({ allowedElements: ["p", "a"] });
        expect(container.querySelector("em")).toBeNull();
        expect(container.querySelector("a")).not.toBeNull();
      });

      it("applies a changed allowElement", async () => {
        const { container, update } = await start();
        await update({
          allowElement: (element) => element.tagName !== "em",
        });
        expect(container.querySelector("em")).toBeNull();
      });

      it("applies a changed unwrapDisallowed", async () => {
        const { container, update } = await start({
          disallowedElements: ["em"],
        });
        expect(container.textContent).not.toContain("world");
        await update({ unwrapDisallowed: true });
        expect(container.querySelector("em")).toBeNull();
        expect(container.textContent).toContain("world");
      });

      it("applies changed remarkRehypeOptions", async () => {
        const { container, update } = setup(
          { mode },
          "Note[^1]\n\n[^1]: the note",
        );
        await tick();
        expect(container.querySelector("h2")?.textContent).toBe("Footnotes");
        await update({ remarkRehypeOptions: { footnoteLabel: "Notes" } });
        expect(container.querySelector("h2")?.textContent).toBe("Notes");
      });
    });
  }
});

describe("2.8.2 streaming-only prop changes (#758)", () => {
  it("applies a changed caret while animating", async () => {
    const { container, update } = setup(
      { isAnimating: true, mode: "streaming" },
      "hello",
    );
    await tick();
    const root = () => container.firstElementChild as HTMLElement;
    expect(root().classList.contains("streamdown-caret")).toBe(false);
    await update({ caret: "block" });
    expect(root().classList.contains("streamdown-caret")).toBe(true);
  });

  it("applies a changed parseIncompleteMarkdown", async () => {
    const { container, update } = setup(
      { mode: "streaming", parseIncompleteMarkdown: false },
      "**bold",
    );
    await tick();
    const strong = () => container.querySelector("[data-streamdown='strong']");
    expect(strong()).toBeNull();
    await update({ parseIncompleteMarkdown: true });
    expect(strong()).not.toBeNull();
  });

  it("applies changed remend options", async () => {
    const { container, update } = setup(
      { mode: "streaming", remend: { bold: false } },
      "**bold",
    );
    await tick();
    const strong = () => container.querySelector("[data-streamdown='strong']");
    expect(strong()).toBeNull();
    await update({ remend: { bold: true } });
    expect(strong()).not.toBeNull();
  });

  it("applies a changed parseMarkdownIntoBlocksFn", async () => {
    const Counter = (props: BlockProps) => (
      <div data-block-index={props.index}>
        <Block {...props} />
      </div>
    );
    const { container, update } = setup(
      {
        BlockComponent: Counter,
        mode: "streaming",
        parseMarkdownIntoBlocksFn: (md: string) => [md],
      },
      "a\n\nb",
    );
    await tick();
    expect(container.querySelectorAll("[data-block-index]").length).toBe(1);
    await update({
      parseMarkdownIntoBlocksFn: (md: string) => md.split("\n\n"),
    });
    expect(container.querySelectorAll("[data-block-index]").length).toBe(2);
  });

  it("applies a changed BlockComponent", async () => {
    const Custom = (props: BlockProps) => (
      <div data-custom-block="yes">
        <Block {...props} />
      </div>
    );
    const { container, update } = setup({ mode: "streaming" }, "hello");
    await tick();
    expect(container.querySelector("[data-custom-block]")).toBeNull();
    await update({ BlockComponent: Custom });
    expect(container.querySelector("[data-custom-block]")).not.toBeNull();
  });
});

describe("2.8.2 structurally equal options (#758)", () => {
  it("does not re-render blocks when equal inline option literals are replaced", async () => {
    const renderSpy = vi.fn();
    const Probe = (props: { children?: JSX.Element }) => {
      renderSpy();
      return <p>{props.children}</p>;
    };
    const literals = (): Props => ({
      allowedTags: { mention: ["user_id"] },
      components: { p: Probe },
      controls: { code: { copy: true } },
      mermaid: { config: { theme: "default" } },
      remarkPlugins: [] as Pluggable[],
    });
    const { update } = setup(literals(), "hello");
    await tick();
    const calls = renderSpy.mock.calls.length;
    await update(literals());
    expect(renderSpy.mock.calls.length).toBe(calls);
  });
});
