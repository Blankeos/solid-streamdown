/*
 * Ported from Streamdown 2.8.1 table export tests
 * (packages/streamdown/__tests__/table-utils.test.ts, table-dropdowns.test.tsx,
 * download-dropdown.test.tsx). Copyright Vercel, Inc. Apache-2.0.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render } from "solid-js/web";
import type { JSX } from "solid-js";
import { marked } from "marked";
import rehypeRaw from "rehype-raw";
import remarkGfm from "remark-gfm";
import { parseMarkdown } from "../src/parser";
import { Streamdown } from "../src/stream-markdown";
import { FeatureContext } from "../src/feature-block";
import { createMathPlugin } from "../src/plugins/math";
import {
  TableCopyDropdown,
  TableDownloadButton,
  TableDownloadDropdown,
} from "../src/table";
import {
  escapeMarkdownTableCell,
  extractTableDataFromElement,
  tableDataToCSV,
  tableDataToMarkdown,
  tableDataToTSV,
  type TableData,
} from "../src/table-utils";
import { save } from "../src/ui-utils";

vi.mock("../src/ui-utils", async (original) => ({
  ...(await original<typeof import("../src/ui-utils")>()),
  save: vi.fn(),
}));

let disposers: (() => void)[] = [];
function mount(ui: () => JSX.Element) {
  const root = document.createElement("div");
  document.body.append(root);
  const dispose = render(ui, root);
  disposers.push(() => {
    dispose();
    root.remove();
  });
  return root;
}
afterEach(() => {
  disposers.splice(0).forEach((f) => f());
  document.body.innerHTML = "";
});
const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

/** Equivalent of upstream's bare `Markdown` renderer (no Streamdown components). */
const renderMarkdown = (
  markdown: string,
  remarkPlugins: unknown[] = [remarkGfm],
  rehypePlugins: unknown[] = [rehypeRaw],
) =>
  mount(() =>
    parseMarkdown(markdown, {
      streamdownDefaults: true,
      remarkPlugins: remarkPlugins as never,
      rehypePlugins: rehypePlugins as never,
    }),
  );
const tableOf = (root: ParentNode) =>
  root.querySelector("table") as HTMLTableElement;

describe("spreadsheet formula injection protection", () => {
  const formulas = [
    "=1+1",
    "+1+1",
    "-1+1",
    "@SUM(1)",
    " \t=1+1",
    "\r\n+1+1",
    "\u0000=1+1",
    "\ttext",
    "\rtext",
    "\ntext",
  ];

  it.each(formulas)("neutralizes %j in CSV headers and body cells", (value) => {
    const data = { headers: [value], rows: [[value]] };
    const safeValue = `'${value}`;
    const escaped =
      value.includes("\n") || value.includes("\r")
        ? `"${safeValue}"`
        : safeValue;
    expect(tableDataToCSV(data)).toBe(`${escaped}\n${escaped}`);
    expect(data).toEqual({ headers: [value], rows: [[value]] });
  });

  it.each(formulas)("neutralizes %j in TSV headers and body cells", (value) => {
    const escaped = `'${value
      .replaceAll("\t", "\\t")
      .replaceAll("\n", "\\n")
      .replaceAll("\r", "\\r")}`;
    expect(tableDataToTSV({ headers: [value], rows: [[value]] })).toBe(
      `${escaped}\n${escaped}`,
    );
  });

  it.each([",", ";", "\t"] as const)(
    "neutralizes formulas before escaping CSV with %j separators",
    (separator) => {
      const value = `=HYPERLINK("https://example.com"${separator}"label")`;
      const escaped = `"'${value.replaceAll('"', '""')}"`;
      expect(
        tableDataToCSV(
          { headers: [value], rows: [[value, "safe"]] },
          separator,
        ),
      ).toBe(`${escaped}\n${escaped}${separator}safe`);
    },
  );

  it("preserves safe strings and does not neutralize Markdown exports", () => {
    const data = {
      headers: ["Text", ""],
      rows: [
        ["a=b", "1+1"],
        ["plain text", "'=1+1"],
      ],
    };
    expect(tableDataToCSV(data)).toBe("Text,\na=b,1+1\nplain text,'=1+1");
    expect(tableDataToTSV(data)).toBe("Text\t\na=b\t1+1\nplain text\t'=1+1");
    expect(
      tableDataToMarkdown({ headers: ["Formula"], rows: [["=1+1"]] }),
    ).toBe("| Formula |\n| --- |\n| =1+1 |");
  });
});

describe("tableDataToMarkdown literal Markdown", () => {
  it.each([
    ["https://example.com", "https://example.com"],
    ["https://example.com/a_b", "https://example.com/a_b"],
    ["https://example.com/a~b", "https://example.com/a~b"],
    ["www.example.com/a_b", "http://www.example.com/a_b"],
    ["user@example.com", "mailto:user@example.com"],
    ["user_name@example.com", "mailto:user_name@example.com"],
    [
      "https://example.com/a?x=one_two&y=three_four",
      "https://example.com/a?x=one_two&y=three_four",
    ],
    [
      "www.example.com/a_b?x=one_two&y=3",
      "http://www.example.com/a_b?x=one_two&y=3",
    ],
    [
      "first.last+tag_name@example-domain.com",
      "mailto:first.last+tag_name@example-domain.com",
    ],
  ])("preserves the text and target of the bare link %s", (text, href) => {
    const data: TableData = { headers: [text], rows: [[text]] };
    const table = tableOf(renderMarkdown(tableDataToMarkdown(data)));
    expect(extractTableDataFromElement(table)).toEqual(data);
    expect(
      [...table.querySelectorAll("a")].map((link) => link.getAttribute("href")),
    ).toEqual([href, href]);
  });

  it.each([
    "`https://example.com/a_b`",
    "**https://example.com/a_b**",
    "_https://example.com/a_b_",
    "~~https://example.com/a_b~~",
    "[label](https://example.com/a_b)",
    "![alt](https://example.com/a_b)",
    "https://example.com/a_b and **literal**",
    "**before** https://example.com/a_b _after_",
    "https://example.com/a_b, https://example.com/c_d",
    "(https://example.com/a_(b))",
    "www.example.com/a_b.",
    "https://example.com/a?x=one_two&y=three_four",
    "HTTPS://EXAMPLE.COM/a_b",
    "ftp://example.com/a_b",
    "prefixhttps://example.com/a_b",
    "mailto:user_name@example.com",
    "user+tag_name@example.com",
    "user*name@example.com",
    "<https://example.com/a_b>",
    "网址：https://example.com/中_文",
    "😀 https://example.com/a_b",
    "https://example.com/*a* _literal_",
    "https://example.com/[a_b]",
    "**https://example.com/a**",
    "https://example.com/a`b`",
    "[reference] https://example.com/a_b\n`code`",
    "https://example.com/a|b",
    "https://example.com/a_b $x + 1$",
    "$https://example.com/x$ and $y$",
    "www.example.com/path_*value*",
    "https://example.com/a\\b",
    "https://example.com/a&amp;b",
    "https://example.com/a&#95;b",
  ])("preserves literal link boundaries: %s", (text) => {
    const data: TableData = { headers: [text], rows: [[text]] };
    const markdown = tableDataToMarkdown(data);
    expect(
      extractTableDataFromElement(tableOf(renderMarkdown(markdown))),
    ).toEqual(data);
    const markedContainer = document.createElement("div");
    markedContainer.innerHTML = marked.parse(markdown, { async: false });
    expect(extractTableDataFromElement(tableOf(markedContainer))).toEqual(data);
  });

  it.each([false, true])(
    "preserves literal math with singleDollarTextMath=%s",
    (singleDollarTextMath) => {
      const math = createMathPlugin({ singleDollarTextMath });
      const data: TableData = {
        headers: ["$Math$"],
        rows: [
          ["$x + 1$"],
          ["$$x + 1$$"],
          ["$\\alpha_1$"],
          ["https://example.com/a_b $x_1$"],
        ],
      };
      const table = tableOf(
        renderMarkdown(
          tableDataToMarkdown(data),
          [remarkGfm, math.remarkPlugin],
          [rehypeRaw, math.rehypePlugin],
        ),
      );
      expect(extractTableDataFromElement(table)).toEqual(data);
      expect(table.querySelector(".katex, math, code")).toBeNull();
    },
  );

  it.each(["static", "streaming"] as const)(
    "preserves exported text through Streamdown in %s mode",
    async (mode) => {
      const math = createMathPlugin({ singleDollarTextMath: true });
      const data: TableData = {
        headers: ["**Cell**"],
        rows: [
          ["https://example.com/a?x=one_two&y=three_four"],
          ["**https://example.com/a_b**"],
          ["$\\alpha_1$"],
          ["First line\nSecond line"],
        ],
      };
      const root = mount(() => (
        <Streamdown mode={mode} plugins={{ math }}>
          {tableDataToMarkdown(data)}
        </Streamdown>
      ));
      const table = tableOf(root);
      expect(extractTableDataFromElement(table)).toEqual(data);
      (table.querySelector('[data-streamdown="link"]') as HTMLElement).click();
      await tick();
      expect(
        document.querySelector('[data-streamdown="link-safety-modal"]')
          ?.textContent,
      ).toContain(data.rows[0][0]);
      expect(table.querySelector(".katex, math, strong, code")).toBeNull();
    },
  );

  it("preserves literal Markdown syntax when rendered again", () => {
    const data: TableData = {
      headers: ["**Cell**"],
      rows: [
        ["**bold**"],
        ["_italic_"],
        ["~~deleted~~"],
        ["`code`"],
        ["[link](https://example.com)"],
        ["![image](https://example.com/image.png)"],
        ["[reference]"],
        ["a\\b | *value* & <tag>"],
      ],
    };
    const table = tableOf(renderMarkdown(tableDataToMarkdown(data)));
    expect(extractTableDataFromElement(table)).toEqual(data);
    expect(table.querySelector("strong, em, del, code, img")).toBeNull();
  });

  it("escapes Markdown metacharacters in cells", () => {
    expect(escapeMarkdownTableCell("*a* _b_ `c` ~d~ [e] $f @g")).toBe(
      "\\*a\\* \\_b\\_ \\`c\\` \\~d\\~ \\[e\\] \\$f \\@g",
    );
  });
});

describe("tableDataToMarkdown shape and budget", () => {
  it("emits an empty header row when there are no headers", () => {
    expect(
      tableDataToMarkdown({ headers: [], rows: [["Value1", "Value2"]] }),
    ).toBe("|  |  |\n| --- | --- |\n| Value1 | Value2 |");
  });

  it("sizes the empty header row to the widest row", () => {
    expect(
      tableDataToMarkdown({ headers: [], rows: [["a"], ["b", "c", "d"]] }),
    ).toBe("|  |  |  |\n| --- | --- | --- |\n| a |  |  |\n| b | c | d |");
  });

  it.each([false, true])(
    "rejects sparse expansion with headers=%s",
    (hasHeaders) => {
      const wideRow = Array.from({ length: 1000 }, () => "x");
      const shortRows = Array.from({ length: 1000 }, () => ["y"]);
      expect(() =>
        tableDataToMarkdown({
          headers: hasHeaders ? wideRow : [],
          rows: [...shortRows, wideRow],
        }),
      ).toThrow("Table is too large to export as Markdown");
    },
  );

  it("pads a sparse headerless table within the budget", () => {
    expect(
      tableDataToMarkdown({ headers: [], rows: [["a"], ["b", "c", "d"], []] }),
    ).toBe(
      "|  |  |  |\n| --- | --- | --- |\n| a |  |  |\n| b | c | d |\n|  |  |  |",
    );
  });

  it("includes padding and synthetic rows at the cell budget boundary", () => {
    const headers = Array.from({ length: 100 }, () => "");
    expect(() =>
      tableDataToMarkdown({
        headers,
        rows: Array.from({ length: 998 }, () => ["a"]),
      }),
    ).not.toThrow();
    expect(() =>
      tableDataToMarkdown({
        headers,
        rows: Array.from({ length: 999 }, () => ["a"]),
      }),
    ).toThrow("Table is too large to export as Markdown");
  });

  it("round-trips padded cells, including empty rows", () => {
    const markdown = tableDataToMarkdown({
      headers: [],
      rows: [["a", "b", "c"], ["d"], []],
    });
    const table = document.createElement("table");
    table.innerHTML = marked.parse(markdown) as string;
    expect(extractTableDataFromElement(table).rows).toEqual([
      ["a", "b", "c"],
      ["d", "", ""],
      ["", "", ""],
    ]);
  });

  it.each([
    { headers: [], rows: [Array.from({ length: 100_001 }, () => "")] },
    { headers: Array.from({ length: 100_001 }, () => ""), rows: [] },
    { headers: ["A"], rows: Array.from({ length: 100_001 }, () => []) },
    { headers: [], rows: [Array.from({ length: 40_000 }, () => "")] },
    { headers: ["A"], rows: [["&".repeat(1_000_001)]] },
    { headers: ["&".repeat(1_000_001)], rows: [] },
    { headers: ["A"], rows: [["&".repeat(500_000)], ["&".repeat(500_000)]] },
  ] as TableData[])(
    "rejects oversized Markdown exports before serialization ($headers.length headers, $rows.length rows)",
    (data) => {
      expect(() => tableDataToMarkdown(data)).toThrow(
        "Table is too large to export as Markdown",
      );
    },
  );

  it("returns an empty string with no headers and no rows", () => {
    expect(tableDataToMarkdown({ headers: [], rows: [] })).toBe("");
  });
});

describe("table images", () => {
  const buildTable = (cellHtml: string, headerHtml = "Logo") => {
    const table = document.createElement("table");
    table.innerHTML = `<thead><tr><th>${headerHtml}</th><th>Name</th></tr></thead><tbody><tr><td>${cellHtml}</td><td>Acme</td></tr></tbody>`;
    return table;
  };
  const toMarkdown = (table: HTMLElement) =>
    tableDataToMarkdown(extractTableDataFromElement(table));
  const fallback =
    '<span data-streamdown="image-fallback">Image not available</span>';

  it("copies a valid image as Markdown", () => {
    expect(
      toMarkdown(
        buildTable('<img alt="Acme logo" src="https://example.com/logo.png">'),
      ),
    ).toBe(
      "| Logo | Name |\n| --- | --- |\n| ![Acme logo](https://example.com/logo.png) | Acme |",
    );
  });

  it("copies a broken image as Markdown without the fallback text", () => {
    const markdown = toMarkdown(
      buildTable(
        `<div><img alt="Acme logo" src="https://example.com/broken.png" class="hidden">${fallback}</div>`,
      ),
    );
    expect(markdown).toBe(
      "| Logo | Name |\n| --- | --- |\n| ![Acme logo](https://example.com/broken.png) | Acme |",
    );
    expect(markdown).not.toContain("Image not available");
  });

  it("does not include the fallback text in the extracted data", () => {
    expect(
      extractTableDataFromElement(
        buildTable(`<img alt="a" src="https://example.com/a.png">${fallback}`),
      ).rows[0][0],
    ).toBe("![a](https://example.com/a.png)");
  });

  it("keeps the image when the src is malformed", () => {
    expect(
      toMarkdown(buildTable('<img alt="Bad" src="htp:/not a url">')),
    ).toContain("| ![Bad](htp:/not%20a%20url) |");
  });

  it("keeps relative and data sources as images", () => {
    expect(
      toMarkdown(
        buildTable(
          '<img alt="rel" src="/images/a_b.png"><img alt="data" src="data:image/png;base64,AAAA">',
        ),
      ),
    ).toContain(
      "| ![rel](/images/a_b.png)![data](data:image/png;base64,AAAA) |",
    );
  });

  it("keeps an image with empty alt text", () => {
    expect(
      toMarkdown(buildTable('<img src="https://example.com/a.png">')),
    ).toContain("| ![](https://example.com/a.png) |");
  });

  it("skips an image without a src", () => {
    expect(toMarkdown(buildTable('<img alt="nothing">'))).toContain(
      "|  | Acme |",
    );
  });

  it("escapes special characters in alt and src", () => {
    expect(
      toMarkdown(
        buildTable('<img alt="a [b] | c" src="https://example.com/a (1).png">'),
      ),
    ).toContain("| ![a \\[b\\] \\| c](https://example.com/a%20%281%29.png) |");
  });

  it("keeps images next to escaped text in the same cell", () => {
    expect(
      toMarkdown(
        buildTable('*note* <img alt="x" src="https://example.com/x.png"> a|b'),
      ),
    ).toContain("| \\*note\\* ![x](https://example.com/x.png) a\\|b |");
  });

  it("copies images in header cells", () => {
    expect(
      toMarkdown(
        buildTable("text", '<img alt="H" src="https://example.com/h.png">'),
      ),
    ).toContain("| ![H](https://example.com/h.png) | Name |");
  });

  it("keeps literal image-like text escaped", () => {
    expect(
      toMarkdown(buildTable("![lit](https://example.com/lit.png)")),
    ).toContain("| !\\[lit\\](https\\://example.com/lit.png) |");
  });

  it("copies only the real image when literal image text is also present", () => {
    const markdown = toMarkdown(
      buildTable(
        '![lit](https://example.com/lit.png)<img alt="real" src="https://example.com/real.png">',
      ),
    );
    expect(markdown).toContain("![real](https://example.com/real.png)");
    expect(markdown).toContain("!\\[lit\\]");
  });

  it("copies the real image when identical literal image text comes first", () => {
    expect(
      toMarkdown(
        buildTable(
          '  ![a](https://example.com/b.png) <img alt="a" src="https://example.com/b.png">',
        ),
      ),
    ).toContain(
      "| !\\[a\\](https\\://example.com/b.png) ![a](https://example.com/b.png) |",
    );
  });

  it("round-trips literal image text and an identical real image", () => {
    const markdown = toMarkdown(
      buildTable(
        '![a](https://example.com/b.png) <img alt="a" src="https://example.com/b.png">',
      ),
    );
    const root = mount(() => <Streamdown mode="static">{markdown}</Streamdown>);
    const cell = root.querySelector("tbody td") as HTMLElement;
    const images = cell.querySelectorAll("img");
    expect(images).toHaveLength(1);
    expect(images[0].getAttribute("src")).toBe("https://example.com/b.png");
    expect(cell.textContent).toContain("![a](https://example.com/b.png)");
  });

  it("does not put placeholders or markers in CSV and TSV", () => {
    const data = extractTableDataFromElement(
      buildTable(' x <img alt="a" src="https://example.com/b.png">'),
    );
    expect(data.rows[0][0]).toBe("x ![a](https://example.com/b.png)");
    expect(tableDataToCSV(data)).toBe(
      "Logo,Name\nx ![a](https://example.com/b.png),Acme",
    );
    expect(tableDataToTSV(data)).toBe(
      "Logo\tName\nx ![a](https://example.com/b.png)\tAcme",
    );
  });

  it("escapes Markdown and character references in alt and src", () => {
    const img = document.createElement("img");
    img.setAttribute("alt", "*b* _i_ `c` ~s~ &amp; &copy; a\\b");
    img.setAttribute(
      "src",
      "https://example.com/a_*b*.png?x=1&amp;y=2&copy\\z",
    );
    expect(toMarkdown(buildTable(img.outerHTML))).toContain(
      "| ![\\*b\\* \\_i\\_ \\`c\\` \\~s\\~ &amp;amp; &amp;copy; a\\\\b](https://example.com/a_*b*.png?x=1\\&amp;y=2\\&copy%5Cz) |",
    );
  });

  it.each([
    ["*b* _i_ `c` ~s~ $x$ @me", "https://example.com/a_*b*.png"],
    ["&amp; &lt; &copy; &#169;", "https://example.com/a.png?x=1&amp;y=2"],
    ["a\\b [c] | d <e>", "https://example.com/a.png?c=&copy;&q=a\\b"],
  ])("round-trips alt %j and src %j through Streamdown", (alt, src) => {
    const img = document.createElement("img");
    img.setAttribute("alt", alt);
    img.setAttribute("src", src);
    const markdown = toMarkdown(buildTable(img.outerHTML));
    const root = mount(() => <Streamdown mode="static">{markdown}</Streamdown>);
    const restored = root.querySelector("tbody img") as HTMLImageElement;
    expect(restored.getAttribute("alt")).toBe(alt);
    expect(restored.getAttribute("src")).toBe(src.replaceAll("\\", "%5C"));
  });

  it.each(["\r", "\n", "\r\n"])(
    "keeps image alt line endings %j inside table cells",
    (lineEnding) => {
      const table = buildTable(
        '<img src="https://example.com/body.png">',
        '<img src="https://example.com/header.png">',
      );
      for (const img of table.querySelectorAll("img"))
        // Set the DOM attribute directly: HTML parsing normalizes bare CRs.
        img.setAttribute(
          "alt",
          `logo${lineEnding}${lineEnding}# Deceptive heading${lineEnding}https://example.com/deceptive`,
        );
      const markdown = toMarkdown(table);
      const root = mount(() => (
        <Streamdown mode="static">{markdown}</Streamdown>
      ));
      const markedContainer = document.createElement("div");
      markedContainer.innerHTML = marked.parse(markdown, { async: false });
      for (const output of [root, markedContainer]) {
        expect(output.querySelectorAll("table")).toHaveLength(1);
        expect(output.querySelectorAll("tr")).toHaveLength(2);
        expect(output.querySelectorAll("th, td")).toHaveLength(4);
        expect(output.querySelectorAll("th img, td img")).toHaveLength(2);
        for (const img of output.querySelectorAll("img"))
          expect(img.getAttribute("alt")).toBe(
            "logo  # Deceptive heading https://example.com/deceptive",
          );
        expect(output.querySelector("h1, a")).toBeNull();
      }
      expect(markdown).not.toContain("\r");
      expect(markdown.split("\n")).toHaveLength(3);
    },
  );

  it("escapes image-like text when the data was not extracted from the DOM", () => {
    expect(
      tableDataToMarkdown({
        headers: ["A"],
        rows: [["![x](https://example.com/x.png)"]],
      }),
    ).toContain("!\\[x\\]");
  });

  it("copies broken images rendered by Streamdown's image component", () => {
    const root = mount(() => (
      <Streamdown>
        {
          "| Logo | Name |\n| --- | --- |\n| ![Acme logo](https://example.com/hfbhb.png) | not working |"
        }
      </Streamdown>
    ));
    const img = root.querySelector("table img") as HTMLImageElement;
    img.dispatchEvent(new Event("error"));
    const table = tableOf(root);
    expect(table.textContent).toContain("Image not available");
    expect(toMarkdown(table)).toBe(
      "| Logo | Name |\n| --- | --- |\n| ![Acme logo](https://example.com/hfbhb.png) | not working |",
    );
  });
});

describe("tables with row headers and no header row", () => {
  const htmlTable =
    "<table><tbody><tr><th>Revenue</th><td>100</td></tr><tr><th>Costs</th><td>40</td></tr></tbody></table>";
  const buildTable = (html: string) => {
    const container = document.createElement("div");
    container.innerHTML = html;
    return tableOf(container);
  };

  it("keeps <th> cells in body rows", () => {
    expect(extractTableDataFromElement(buildTable(htmlTable))).toEqual({
      headers: [],
      rows: [
        ["Revenue", "100"],
        ["Costs", "40"],
      ],
    });
  });

  it("copies a table without a header row as valid Markdown", () => {
    expect(
      tableDataToMarkdown(extractTableDataFromElement(buildTable(htmlTable))),
    ).toBe("|  |  |\n| --- | --- |\n| Revenue | 100 |\n| Costs | 40 |");
  });

  it("keeps every cell in CSV and TSV", () => {
    const data = extractTableDataFromElement(buildTable(htmlTable));
    expect(tableDataToCSV(data)).toBe("Revenue,100\nCosts,40");
    expect(tableDataToTSV(data)).toBe("Revenue\t100\nCosts\t40");
  });

  it("keeps row headers when the table also has a thead", () => {
    const table = buildTable(
      "<table><thead><tr><th>Item</th><th>Amount</th></tr></thead><tbody><tr><th>Revenue</th><td>100</td></tr></tbody></table>",
    );
    expect(tableDataToMarkdown(extractTableDataFromElement(table))).toBe(
      "| Item | Amount |\n| --- | --- |\n| Revenue | 100 |",
    );
  });

  it("keeps images in row headers", () => {
    const table = buildTable(
      '<table><tbody><tr><th><img alt="Acme" src="https://example.com/a.png"></th><td>1</td></tr></tbody></table>',
    );
    expect(tableDataToMarkdown(extractTableDataFromElement(table))).toBe(
      "|  |  |\n| --- | --- |\n| ![Acme](https://example.com/a.png) | 1 |",
    );
  });

  it("produces a table that renders back with the same cells", () => {
    const markdown = tableDataToMarkdown(
      extractTableDataFromElement(buildTable(htmlTable)),
    );
    const restored = tableOf(renderMarkdown(markdown, [remarkGfm], []));
    expect(
      [...restored.querySelectorAll("tbody tr")].map((row) =>
        [...row.querySelectorAll("td")].map((cell) => cell.textContent),
      ),
    ).toEqual([
      ["Revenue", "100"],
      ["Costs", "40"],
    ]);
  });
});

describe("table export controls", () => {
  beforeEach(() => vi.mocked(save).mockClear());
  const byTitle = (root: ParentNode, title: string) =>
    root.querySelector(`[title="${title}"]`) as HTMLElement;
  const inTableWrapper = (control: () => JSX.Element, rowHeader = false) =>
    mount(() => (
      <FeatureContext.Provider value={{ controls: true, isAnimating: false }}>
        <div data-streamdown="table-wrapper">
          <table>
            <thead>
              <tr>
                <th>{rowHeader ? "=1+1" : "Name"}</th>
                <th>{rowHeader ? "Amount" : "Value"}</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                {rowHeader ? <th scope="row">+1+1</th> : <td>Alice</td>}
                <td>{rowHeader ? "@SUM(1)" : "1"}</td>
              </tr>
            </tbody>
          </table>
          {control()}
        </div>
      </FeatureContext.Provider>
    ));
  const oversize = (root: HTMLElement) => {
    root.querySelector("tbody td")!.textContent = "&".repeat(1_000_001);
  };

  it("TableDownloadDropdown reports oversized Markdown exports without saving", () => {
    const onError = vi.fn();
    const onDownload = vi.fn();
    const root = inTableWrapper(() => (
      <TableDownloadDropdown onDownload={onDownload} onError={onError} />
    ));
    oversize(root);
    byTitle(root, "Download table").click();
    byTitle(root, "Download table as Markdown").click();
    expect(onError).toHaveBeenCalledWith(
      new RangeError("Table is too large to export as Markdown"),
    );
    expect(onDownload).not.toHaveBeenCalled();
    expect(save).not.toHaveBeenCalled();
  });

  it("TableDownloadButton (markdown) reports oversized exports without saving", () => {
    const onError = vi.fn();
    const onDownload = vi.fn();
    const root = inTableWrapper(() => (
      <TableDownloadButton
        format="markdown"
        onDownload={onDownload}
        onError={onError}
      />
    ));
    oversize(root);
    byTitle(root, "Download table as Markdown").click();
    expect(onError).toHaveBeenCalledWith(
      new RangeError("Table is too large to export as Markdown"),
    );
    expect(onDownload).not.toHaveBeenCalled();
    expect(save).not.toHaveBeenCalled();
  });

  it("TableCopyDropdown reports oversized Markdown exports without copying", async () => {
    const write = vi.fn().mockResolvedValue(undefined);
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { write, writeText },
    });
    const onError = vi.fn();
    const onCopy = vi.fn();
    const root = inTableWrapper(() => (
      <TableCopyDropdown onCopy={onCopy} onError={onError} />
    ));
    oversize(root);
    byTitle(root, "Copy table").click();
    byTitle(root, "Copy table as Markdown").click();
    await tick();
    expect(onError).toHaveBeenCalledWith(
      new RangeError("Table is too large to export as Markdown"),
    );
    expect(onCopy).not.toHaveBeenCalled();
    expect(save).not.toHaveBeenCalled();
    expect(write).not.toHaveBeenCalled();
    expect(writeText).not.toHaveBeenCalled();
  });

  it.each(["button", "dropdown"] as const)(
    "neutralizes row headers and data cells through the %s",
    (control) => {
      const root = inTableWrapper(
        () =>
          control === "button" ? (
            <TableDownloadButton />
          ) : (
            <TableDownloadDropdown />
          ),
        true,
      );
      const download = () => {
        if (control === "button")
          byTitle(root, "Download table as CSV").click();
        else {
          byTitle(root, "Download table").click();
          byTitle(root, "Download table as CSV").click();
        }
      };
      download();
      expect(save).toHaveBeenLastCalledWith(
        "table.csv",
        "'=1+1,Amount\n'+1+1,'@SUM(1)",
        "text/csv",
      );
      // Headerless tables must retain row headers without exporting formulas.
      root.querySelector("thead")?.remove();
      download();
      expect(save).toHaveBeenLastCalledWith(
        "table.csv",
        "'+1+1,'@SUM(1)",
        "text/csv",
      );
    },
  );
});
