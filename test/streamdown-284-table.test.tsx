import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { type Component, type JSX } from "solid-js";
import { render } from "solid-js/web";
import { Streamdown as CoreStreamdown } from "../src/core";
import { createMathPlugin } from "../src/plugins/math";
import { Streamdown } from "../src/streamdown";
import {
  extractTableDataFromElement,
  tableDataToCSV,
  tableDataToMarkdown,
  tableDataToTSV,
} from "../src/table-utils";

// Streamdown 2.8.4 reference: vercel/streamdown 6a675eb (#846) and 1722241
// (#853), packages/streamdown/__tests__/table-utils.test.ts.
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

describe("2.8.4 table exports", () => {
  let tableElement: HTMLTableElement;
  beforeEach(() => {
    tableElement = document.createElement("table");
  });

  it("keeps exports scoped to the selected table when tables are nested (#846)", () => {
    const nested =
      "<table><thead><tr><th>USD </th></tr></thead><tbody><tr><td>10</td></tr></tbody></table>";
    tableElement.innerHTML = `
      <thead><tr><th>Item</th><th>Price</th></tr></thead>
      <tbody><tr><th scope="row">Notebook</th><td>${nested}</td></tr></tbody>
    `;

    const result = extractTableDataFromElement(tableElement);

    expect(result.headers).toEqual(["Item", "Price"]);
    expect(result.rows).toEqual([["Notebook", "USD 10"]]);
    expect(tableDataToCSV(result)).toBe("Item,Price\nNotebook,USD 10");

    const inner = tableElement.querySelector("table") as HTMLTableElement;
    expect(extractTableDataFromElement(inner)).toEqual({
      headers: ["USD"],
      rows: [["10"]],
    });
  });

  it("exports each rendered KaTeX expression once as TeX (#853)", () => {
    const container = mount(() => (
      <Streamdown plugins={{ math: createMathPlugin() }}>
        {
          "| Name | $$x^2$$ |\n| --- | --- |\n| Range | From $$\\frac{a}{b}$$ to $$x_1$$ |"
        }
      </Streamdown>
    ));
    const table = container.querySelector("table") as HTMLTableElement;
    expect(table.querySelectorAll(".katex")).toHaveLength(3);

    const data = extractTableDataFromElement(table);
    expect(data).toEqual({
      headers: ["Name", "x^2"],
      rows: [["Range", "From \\frac{a}{b} to x_1"]],
    });
    expect(tableDataToCSV(data)).toBe(
      "Name,x^2\nRange,From \\frac{a}{b} to x_1",
    );
    expect(tableDataToTSV(data)).toBe(
      "Name\tx^2\nRange\tFrom \\frac{a}{b} to x_1",
    );
    expect(tableDataToMarkdown(data)).toBe(
      "| Name | $$x^2$$ |\n| --- | --- |\n| Range | From $$\\frac{a}{b}$$ to $$x_1$$ |",
    );
  });

  describe("KaTeX Markdown export (#853)", () => {
    const renderWith = (
      Comp: Component<any>,
      markdown: string,
      singleDollarTextMath = false,
    ): HTMLElement =>
      mount(() => (
        <Comp
          mode="static"
          plugins={{ math: createMathPlugin({ singleDollarTextMath }) }}
        >
          {markdown}
        </Comp>
      ));
    const renderStreamdown = (markdown: string, singleDollarTextMath = false) =>
      renderWith(Streamdown, markdown, singleDollarTextMath);

    const getTable = (container: HTMLElement): HTMLTableElement =>
      container.querySelector("table") as HTMLTableElement;

    const getAnnotations = (element: Element): (string | null)[] =>
      Array.from(
        element.querySelectorAll('annotation[encoding="application/x-tex"]'),
        (annotation) => annotation.textContent,
      );

    // A KaTeX wrapper as rendered, with the given TeX annotation
    const createKatex = (tex: string): HTMLElement => {
      const katex = document.createElement("span");
      katex.className = "katex";
      const mathml = document.createElement("span");
      mathml.className = "katex-mathml";
      const annotation = document.createElement("annotation");
      annotation.setAttribute("encoding", "application/x-tex");
      annotation.textContent = tex;
      mathml.append(annotation);
      const html = document.createElement("span");
      html.className = "katex-html";
      html.textContent = "rendered";
      katex.append(mathml, html);
      return katex;
    };

    const createTable = (cells: Node[][]): HTMLTableElement => {
      const table = document.createElement("table");
      const body = table.createTBody();
      const row = body.insertRow();
      for (const nodes of cells) {
        row.insertCell().append(...nodes);
      }
      return table;
    };

    it.each([false, true])(
      "round-trips rendered math through Streamdown with singleDollarTextMath=%s",
      (singleDollarTextMath) => {
        const source = [
          "| Name | $$x^2$$ |",
          "| --- | --- |",
          "| Range | From $$\\frac{a}{b}$$ to $$x_1$$ |",
          "| Price | \\$$$ x + \\$ $$\\$ |",
          "| Text | $$$\\text{\\$$x$}$$$ and $$\\text{$y$}$$ |",
        ].join("\n");
        const table = getTable(renderStreamdown(source, singleDollarTextMath));
        expect(table.querySelectorAll(".katex")).toHaveLength(6);

        const data = extractTableDataFromElement(table);
        expect(data).toEqual({
          headers: ["Name", "x^2"],
          rows: [
            ["Range", "From \\frac{a}{b} to x_1"],
            ["Price", "$x + \\$$"],
            ["Text", "\\text{\\$$x$} and \\text{$y$}"],
          ],
        });
        expect(tableDataToCSV(data)).toBe(
          [
            "Name,x^2",
            "Range,From \\frac{a}{b} to x_1",
            "Price,$x + \\$$",
            "Text,\\text{\\$$x$} and \\text{$y$}",
          ].join("\n"),
        );

        const markdown = tableDataToMarkdown(data);
        expect(markdown).toBe(source);

        const restored = getTable(
          renderStreamdown(markdown, singleDollarTextMath),
        );
        expect(getAnnotations(restored)).toEqual(getAnnotations(table));
        expect(extractTableDataFromElement(restored)).toEqual(data);
      },
    );

    it.each([false, true])(
      "writes pipes in math so they survive the table with singleDollarTextMath=%s",
      (singleDollarTextMath) => {
        // A table cannot hold these, so render them outside of one
        const paragraph = renderStreamdown(
          "$$|x|$$ and $$\\|y\\|$$ and $$\\left|z\\right|$$",
          singleDollarTextMath,
        ).querySelector("p") as HTMLParagraphElement;
        const table = createTable([
          [...paragraph.childNodes].map((node) => node.cloneNode(true)),
        ]);

        const data = extractTableDataFromElement(table);
        expect(data.rows).toEqual([["|x| and \\|y\\| and \\left|z\\right|"]]);
        expect(tableDataToCSV(data)).toBe(
          "|x| and \\|y\\| and \\left|z\\right|",
        );

        const markdown = tableDataToMarkdown(data);
        expect(markdown).toBe(
          "|  |\n| --- |\n| $$\\vert x\\vert$$ and $$\\Vert y\\Vert$$ and $$\\left\\vert z\\right\\vert$$ |",
        );

        const restored = getTable(
          renderStreamdown(markdown, singleDollarTextMath),
        );
        expect(restored.querySelectorAll("td")).toHaveLength(1);
        expect(
          Array.from(
            restored.querySelectorAll(".katex-html"),
            (html) => html.textContent,
          ),
        ).toEqual(
          Array.from(
            table.querySelectorAll(".katex-html"),
            (html) => html.textContent,
          ),
        );
      },
    );

    it.each([
      ["$x", "$$ $x $$"],
      ["x$", "$$ x$ $$"],
      ["a $$ b", "$$$a $$ b$$$"],
      ["a $$ $$$ b", "$$$$a $$ $$$ b$$$$"],
      ["a\nb\r\nc", "$$a b c$$"],
      ["  x  ", "$$x$$"],
      ["|a|1", "$$\\vert a\\vert1$$"],
      ["\\\\|x", "$$\\\\\\vert x$$"],
      ["\\\\\\|x", "$$\\\\\\Vert x$$"],
    ])("writes the TeX %j as %j", (tex, expected) => {
      const table = createTable([[createKatex(tex)]]);
      const data = extractTableDataFromElement(table);
      expect(data.rows).toEqual([[tex.trim()]]);

      const markdown = tableDataToMarkdown(data);
      expect(markdown).toBe(`|  |\n| --- |\n| ${expected} |`);

      // Math is parsed back with exactly this TeX (KaTeX may still reject it)
      const restored = getTable(renderStreamdown(markdown));
      expect(restored.querySelectorAll("td")).toHaveLength(1);
      expect(restored.querySelector(".katex, .katex-error")).not.toBeNull();
      const body = expected.replace(/^\$+ ?| ?\$+$/g, "");
      const restoredTex =
        getAnnotations(restored)[0] ??
        restored.querySelector(".katex-error")?.textContent;
      expect(restoredTex).toBe(body);
    });

    it.each([
      ["no pipe", "", ""],
      ["a pipe at the end", "|", "\\vert"],
    ])(
      "exports a long backslash run with %s in linear time",
      (_, suffix, written) => {
        const run = "\\".repeat(50_000);
        const tex = `x${run}${suffix}`;
        const table = createTable([[createKatex(tex)]]);

        const startTime = performance.now();
        const data = extractTableDataFromElement(table);
        expect(data.rows).toEqual([[tex]]);
        expect(tableDataToCSV(data)).toBe(tex);
        expect(tableDataToTSV(data)).toBe(tex);
        // An even run leaves the pipe unescaped, so it is written as \vert
        expect(tableDataToMarkdown(data)).toBe(
          `|  |\n| --- |\n| $$x${run}${written}$$ |`,
        );
        expect(performance.now() - startTime).toBeLessThan(1000);
      },
    );

    it("writes escaped and adjacent pipes in one pass", () => {
      const table = createTable([
        [createKatex("||a \\|b \\\\|c \\\\\\|d |1|")],
      ]);

      expect(tableDataToMarkdown(extractTableDataFromElement(table))).toBe(
        "|  |\n| --- |\n| $$\\vert\\vert a \\Vert b \\\\\\vert c \\\\\\Vert d \\vert1\\vert$$ |",
      );
    });

    it("keeps adjacent formulas separate when formatting is removed", () => {
      const table = getTable(
        renderStreamdown("| A |\n| --- |\n| **$$x$$**$$y$$ |"),
      );
      expect(getAnnotations(table)).toEqual(["x", "y"]);

      const markdown = tableDataToMarkdown(extractTableDataFromElement(table));
      const restored = getTable(renderStreamdown(markdown));
      expect(getAnnotations(restored)).toEqual(["x", "y"]);
      expect(extractTableDataFromElement(restored)).toEqual(
        extractTableDataFromElement(table),
      );
    });

    it("keeps adjacent formulas free of separator text in the core entry", () => {
      const draw = (source: string) =>
        getTable(renderWith(CoreStreamdown, source));
      const table = draw("| A |\n| --- |\n| **$$x$$**$$y$$ |");
      const restored = draw(
        tableDataToMarkdown(extractTableDataFromElement(table)),
      );
      expect(getAnnotations(restored)).toEqual(["x", "y"]);
      expect(extractTableDataFromElement(restored)).toEqual(
        extractTableDataFromElement(table),
      );
    });

    it.each([
      ["Streamdown", Streamdown],
      ["solid-streamdown/core", CoreStreamdown],
    ] as const)(
      "keeps three or more adjacent formulas separate with %s",
      (_, Comp) => {
        const draw = (source: string) => getTable(renderWith(Comp, source));
        const table = draw("| A |\n| --- |\n| **$$x$$**$$y$$**$$z$$**$$w$$ |");
        expect(getAnnotations(table)).toEqual(["x", "y", "z", "w"]);

        const data = extractTableDataFromElement(table);
        expect(data.rows).toEqual([["xyzw"]]);
        const markdown = tableDataToMarkdown(data);
        expect(markdown).toBe(
          "| A |\n| --- |\n| $$x$$**$$y$$**$$z$$**$$w$$** |",
        );

        const restored = draw(markdown);
        expect(getAnnotations(restored)).toEqual(["x", "y", "z", "w"]);
        expect(extractTableDataFromElement(restored)).toEqual(data);
      },
    );

    it("keeps math inside a link", () => {
      const link = document.createElement("a");
      link.setAttribute("href", "https://example.com/docs");
      link.append("Energy ", createKatex("E = mc^2"));
      const table = createTable([[link]]);

      const data = extractTableDataFromElement(table);
      expect(data.rows).toEqual([
        ["[Energy $$E = mc^2$$](https://example.com/docs)"],
      ]);
      const markdown = tableDataToMarkdown(data);
      expect(markdown).toBe(
        "|  |\n| --- |\n| [Energy $$E = mc^2$$](https://example.com/docs) |",
      );

      const restored = getTable(renderStreamdown(markdown));
      expect(getAnnotations(restored)).toEqual(["E = mc^2"]);
      expect(extractTableDataFromElement(restored).rows).toEqual(data.rows);
    });

    it("falls back to the rendered text when the annotation is blank", () => {
      const table = createTable([[createKatex("  ")]]);

      const data = extractTableDataFromElement(table);
      expect(data.rows).toEqual([["rendered"]]);
      expect(tableDataToMarkdown(data)).toBe("|  |\n| --- |\n| rendered |");
    });

    it("escapes literal math text next to a formula", () => {
      const table = createTable([
        ["Cost $5 ", createKatex("x"), " and $$y$$"].map((part) =>
          typeof part === "string" ? document.createTextNode(part) : part,
        ),
      ]);

      const data = extractTableDataFromElement(table);
      expect(data.rows).toEqual([["Cost $5 x and $$y$$"]]);
      expect(tableDataToMarkdown(data)).toBe(
        "|  |\n| --- |\n| Cost \\$5 $$x$$ and \\$\\$y\\$\\$ |",
      );
    });
  });

  it("keeps cell text when a KaTeX wrapper has no TeX annotation", () => {
    tableElement.innerHTML =
      '<tbody><tr><td><span class="katex">plain <em>text</em></span></td></tr></tbody>';

    expect(extractTableDataFromElement(tableElement).rows).toEqual([
      ["plain text"],
    ]);
  });
});
