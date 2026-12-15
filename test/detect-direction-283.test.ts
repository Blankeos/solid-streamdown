import { describe, expect, it } from "vitest";
import {
  detectTextDirection,
  stripFencedCode,
} from "../src/detect-direction";

// Streamdown 2.8.3 reference: vercel/streamdown 46bb046 (#815).
describe("2.8.3 stripFencedCode (#815)", () => {
  // The regex this replaced (CodeQL js/polynomial-redos). Kept as the
  // reference behavior.
  const legacyStrip = (text: string) =>
    text.replace(/(```|~~~)[\s\S]*?\1/g, "");

  it("removes closed fences of either marker", () => {
    expect(stripFencedCode("a```x```b~~~y~~~c")).toBe("abc");
  });

  it("keeps an unclosed fence and everything after it", () => {
    expect(stripFencedCode("a```js\nconst x = 1;")).toBe(
      "a```js\nconst x = 1;",
    );
  });

  it("only closes a fence with the same marker", () => {
    expect(stripFencedCode("a```x~~~y```b")).toBe("ab");
    expect(stripFencedCode("a~~~x```y~~~b")).toBe("ab");
  });

  it("still strips a later fence after an unclosed one of the other kind", () => {
    expect(stripFencedCode("```open ~~~x~~~ tail")).toBe("```open  tail");
  });

  it("matches the previous regex on random inputs", () => {
    const alphabet = ["`", "~", "a", "\n", "``", "~~"];
    let seed = 1;
    const random = () => {
      seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648;
      return seed / 2_147_483_648;
    };
    for (let run = 0; run < 5000; run += 1) {
      let text = "";
      const length = Math.floor(random() * 40);
      for (let i = 0; i < length; i += 1) {
        text += alphabet[Math.floor(random() * alphabet.length)];
      }
      expect(stripFencedCode(text)).toBe(legacyStrip(text));
    }
  });

  it("handles long runs of fence markers quickly", () => {
    const inputs = [
      "```".repeat(100_000),
      `\`\`\`${"~~~".repeat(100_000)}`,
      `\`\`\`${"a``".repeat(100_000)}`,
      `~~~${"``~".repeat(100_000)}`,
    ];
    const start = performance.now();
    for (const input of inputs) {
      stripFencedCode(input);
      detectTextDirection(input);
    }
    expect(performance.now() - start).toBeLessThan(1000);
  });
});
