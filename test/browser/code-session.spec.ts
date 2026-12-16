import { test, expect } from "@playwright/test";

// A replaced (non-append) stream starts a new animation session. A code fence
// at the same position must fade in again, without remounting the code block
// (its highlighter is async).
test("a replaced stream restarts the code fence fade without remounting the block", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("http://localhost:5198/test/browser/");
  await page.waitForLoadState("networkidle");
  await page.evaluate(async () => {
    const fixture = await import("/test/browser/code-session.tsx");
    fixture.mountCodeSession();
  });
  const result = await page.evaluate(async () => {
    const root = document.querySelector(".code-session")!;
    const frame = () =>
      new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    const wait = (ms: number) =>
      new Promise((resolve) => setTimeout(resolve, ms));
    const wrapper = () =>
      root.querySelector<HTMLElement>(
        '[data-streamdown="code-block-wrapper"]',
      )!;
    await wait(900);
    const block = root.querySelector('[data-streamdown="code-block"]');
    const settled = Number(getComputedStyle(wrapper()).opacity);
    (
      Array.from(document.querySelectorAll("button")).find(
        (button) => button.textContent === "Replace",
      ) as HTMLButtonElement
    ).click();
    await frame();
    await frame();
    await wait(65);
    const animation = wrapper().getAnimations()[0];
    return {
      settled,
      opacity: Number(getComputedStyle(wrapper()).opacity),
      currentTime: Number(animation?.currentTime ?? Number.NaN),
      sameBlock: root.querySelector('[data-streamdown="code-block"]') === block,
      text: root.querySelector('[data-streamdown="code-block"]')?.textContent,
    };
  });
  expect(errors).toEqual([]);
  expect(result.settled).toBe(1);
  expect(result.text).toContain("second");
  // The fade restarted: well inside its 450ms duration, not finished.
  expect(result.opacity).toBeGreaterThan(0);
  expect(result.opacity).toBeLessThan(1);
  expect(result.currentTime).toBeLessThan(450);
  expect(result.sameBlock).toBe(true);
});
