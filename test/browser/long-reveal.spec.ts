import { test, expect } from "@playwright/test";

test("long guide keeps aged characters visible during structural Markdown rewrites", async ({
  page,
}) => {
  test.setTimeout(120000);
  await page.goto("http://localhost:5198/test/browser/?reveal&long");
  const result = await page.evaluate(async () => {
    // Age is accumulated per rendered frame, with each frame's contribution
    // capped. Wall-clock age is not a valid bound for a CSS animation: when
    // the main thread stalls (loaded machines, CI runners) no frames render,
    // an element created before the stall only starts its animation after it,
    // and a fully elapsed 850ms can correspond to ~0ms of animation progress.
    const ages = new Map<string, number>();
    let previousFrame = performance.now();
    const failures: unknown[] = [];
    let aged = 0,
      moving = 0;
    (document.querySelector("button") as HTMLButtonElement).click();
    const status = document.querySelector("[data-appending]")!;
    while (status.getAttribute("data-appending") === "true") {
      await new Promise<void>((resolve) =>
        requestAnimationFrame(() => resolve()),
      );
      const counts = new Map<string, number>();
      const now = performance.now();
      const frameDelta = Math.min(now - previousFrame, 50);
      previousFrame = now;
      for (const node of document.querySelectorAll(
        ".reveal span[data-sd-animate]",
      )) {
        const text = node.textContent!.trim();
        const count = counts.get(text) ?? 0;
        counts.set(text, count + 1);
        const identity = node.getAttribute("data-sd-key");
        const source = identity?.match(/^source:(\d+)(?::(\d+))?$/);
        // Observe the absolute source character, independently of how the
        // current parser partitions it into text nodes after a rewrite.
        const origin = source
          ? `source:${Number(source[1]) + Number(source[2] ?? 0)}`
          : (identity ?? `${text}:${count}`);
        const key = `${origin}:${text}`;
        const age = (ages.get(key) ?? -frameDelta) + frameDelta;
        ages.set(key, age);
        const opacity = Number(getComputedStyle(node).opacity);
        if (opacity > 0 && opacity < 1) moving++;
        if (age >= 850) {
          aged++;
          if (opacity !== 1 && failures.length < 20)
            failures.push({
              text,
              key,
              age,
              opacity,
              parent: node.parentElement!.tagName,
              identity: node.getAttribute("data-sd-key"),
              offset: node.getAttribute("data-sd-offset"),
              style: node.getAttribute("style"),
              time: node.getAnimations()[0]?.currentTime,
              playState: node.getAnimations()[0]?.playState,
              connected: node.isConnected,
              rect: node.getBoundingClientRect().y,
            });
        }
      }
    }
    // Let in-flight reveals run to completion (bounded) instead of sleeping a
    // fixed time: animations only advance on rendered frames. Resample until
    // nothing finite is running: a structural rewrite can cancel an animation
    // (rejecting `finished`) and start new ones after an earlier snapshot.
    const reveal = document.querySelector(".reveal")!;
    const deadline = performance.now() + 30000;
    for (;;) {
      const running = reveal
        .getAnimations({ subtree: true })
        .filter(
          (animation) =>
            animation.playState === "running" &&
            Number.isFinite(animation.effect?.getComputedTiming().endTime),
        );
      const remaining = deadline - performance.now();
      if (running.length === 0 || remaining <= 0) break;
      await Promise.race([
        Promise.allSettled(running.map((animation) => animation.finished)),
        new Promise((resolve) => setTimeout(resolve, remaining)),
      ]);
    }
    return {
      failures,
      aged,
      moving,
      count: ages.size,
      invisible: [
        ...document.querySelectorAll(".reveal [data-sd-animate]"),
      ].filter((n) => getComputedStyle(n).opacity !== "1").length,
    };
  });
  expect(result.moving).toBeGreaterThan(100);
  expect(result.aged).toBeGreaterThan(1000);
  expect(result.count).toBeGreaterThan(1000);
  expect(result.failures).toEqual([]);
  expect(result.invisible).toBe(0);
  await expect(page.locator(".reveal table")).toHaveCount(1);
  await expect(page.locator(".reveal pre")).toHaveCount(2);
});

// Strict monotonic variant: once a character node has reached opacity 1 it is
// settled and must never drop below 1 again (no CSS animation restart, e.g.
// from re-inserting or moving its DOM during a structural rewrite).
for (const [name, query] of [
  ["long guide", "?reveal&long"],
  ["minimal table", "?reveal&table"],
] as const) {
  test(`${name}: a settled character never regresses below opacity 1`, async ({
    page,
  }) => {
    test.setTimeout(120000);
    await page.goto(`http://localhost:5198/test/browser/${query}`);
    const result = await page.evaluate(async () => {
      const settled = new WeakMap<Element, string>();
      const violations: unknown[] = [];
      let observed = 0;
      let settledCount = 0;
      let inTable = 0;
      (document.querySelector("button") as HTMLButtonElement).click();
      const status = document.querySelector("[data-appending]")!;
      while (status.getAttribute("data-appending") === "true") {
        await new Promise<void>((resolve) =>
          requestAnimationFrame(() => resolve()),
        );
        for (const node of document.querySelectorAll(
          ".reveal span[data-sd-animate]",
        )) {
          observed++;
          const opacity = Number(getComputedStyle(node).opacity);
          if (node.closest("table")) inTable++;
          if (opacity === 1) {
            if (!settled.has(node)) settledCount++;
            settled.set(
              node,
              `${node.getAttribute("data-sd-key")}:${node.textContent}`,
            );
          } else if (
            // Same DOM node still showing the same source character: a slot
            // reused for a different character legitimately fades in anew.
            settled.get(node) ===
              `${node.getAttribute("data-sd-key")}:${node.textContent}` &&
            violations.length < 20
          ) {
            violations.push({
              text: node.textContent,
              opacity,
              inTable: !!node.closest("table"),
              key: node.getAttribute("data-sd-key"),
              settledAs: settled.get(node),
              parent: node.parentElement?.outerHTML.slice(0, 300),
              delay: (
                node.getAnimations()[0]?.effect as KeyframeEffect | undefined
              )?.getComputedTiming().delay,
              time: node.getAnimations()[0]?.currentTime,
            });
          }
        }
      }
      return { violations, observed, settledCount, inTable };
    });
    expect(result.settledCount).toBeGreaterThan(50);
    expect(result.inTable).toBeGreaterThan(0);
    expect(result.violations).toEqual([]);
  });
}
