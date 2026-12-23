import { afterEach, describe, expect, it, vi } from "vitest";
import { type JSX } from "solid-js";
import { render } from "solid-js/web";

// Streamdown 2.8.4 reference: vercel/streamdown 4ca8fae (#856),
// packages/streamdown/__tests__/image.test.tsx.
vi.mock("../src/ui-utils", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../src/ui-utils")>()),
  save: vi.fn(),
}));

const { Streamdown } = await import("../src/streamdown");
const { save } = await import("../src/ui-utils");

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
afterEach(() => {
  cleanups.splice(0).forEach((f) => f());
  vi.restoreAllMocks();
  vi.mocked(save).mockReset();
});

const waitFor = async (check: () => void, timeout = 1000) => {
  const start = Date.now();
  for (;;) {
    try {
      check();
      return;
    } catch (error) {
      if (Date.now() - start > timeout) throw error;
      await new Promise((resolve) => setTimeout(resolve, 5));
    }
  }
};

const clickDownload = (container: HTMLElement) => {
  const img = container.querySelector('img[data-streamdown="image"]');
  expect(img).toBeTruthy();
  img!.dispatchEvent(new Event("load"));
  const button = container.querySelector<HTMLButtonElement>(
    'button[title="Download image"]',
  );
  expect(button).toBeTruthy();
  button!.click();
};

describe("2.8.4 image download (#856)", () => {
  it("opens the image instead of saving the error page when the server responds with an error", async () => {
    const open = vi.spyOn(window, "open").mockImplementation(() => null);
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response("<Error>Request has expired</Error>", {
        status: 403,
        headers: { "Content-Type": "application/xml" },
      }),
    );
    const container = mount(() => (
      <Streamdown mode="static">
        {"![Test](https://example.com/image.png)"}
      </Streamdown>
    ));

    clickDownload(container);

    await waitFor(() =>
      expect(open).toHaveBeenCalledWith(
        "https://example.com/image.png",
        "_blank",
        "noopener,noreferrer",
      ),
    );
    expect(save).not.toHaveBeenCalled();
  });

  it("still saves the image when the response is ok", async () => {
    const open = vi.spyOn(window, "open").mockImplementation(() => null);
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(new Blob(["image data"], { type: "image/png" }), {
        status: 200,
        headers: { "Content-Type": "image/png" },
      }),
    );
    const container = mount(() => (
      <Streamdown mode="static">
        {"![Test](https://example.com/image.png)"}
      </Streamdown>
    ));

    clickDownload(container);

    await waitFor(() => expect(save).toHaveBeenCalled());
    expect(vi.mocked(save).mock.calls[0]?.[0]).toBe("image.png");
    expect(open).not.toHaveBeenCalled();
  });
});
