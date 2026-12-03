import { test, expect } from "@playwright/test";

// Streamdown 2.8.0 (#743): dialogs move focus in, keep Tab inside and return
// focus to the control that opened them.
test("link safety modal and table fullscreen manage focus with real styles", async ({
  page,
}) => {
  await page.goto("http://localhost:5198/test/browser/?ui-parity");
  await expect(
    page.getByRole("button", { name: "Update", exact: true }),
  ).toBeVisible();
  await page.waitForLoadState("networkidle");
  await page.evaluate(async () => {
    const fixture = await import("/test/browser/ui-parity.tsx");
    fixture.mountUiParity();
  });
  const link = page.getByRole("button", { name: "external", exact: true });
  await link.click();
  const modal = page.getByRole("dialog", { name: "Open external link?" });
  await expect(modal).toBeVisible();
  const close = modal.getByRole("button", { name: "Close", exact: true });
  await expect(close).toBeFocused();
  // Shift+Tab from the first control wraps to the last one inside the modal.
  await page.keyboard.press("Shift+Tab");
  await expect(
    modal.getByRole("button", { name: "Open link", exact: true }),
  ).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(close).toBeFocused();
  // Focus returns to the link even when the opening click did not focus it.
  await page.evaluate(() => (document.activeElement as HTMLElement).blur());
  await close.click();
  await expect(modal).toHaveCount(0);
  await expect(link).toBeFocused();

  const fullscreen = page
    .locator('[data-streamdown="table-wrapper"]')
    .first()
    .getByRole("button", { name: "View fullscreen" });
  await fullscreen.click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await expect(dialog.locator(":focus")).toHaveCount(1);
  await page.evaluate(() => (document.activeElement as HTMLElement).blur());
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(fullscreen).toBeFocused();
});
