import { createEffect, onCleanup } from "solid-js";
import { isServer } from "solid-js/web";

/** Follow streaming output only while the reader remains near the bottom. */
export function pinnedScroll(active: () => boolean, enabled: () => boolean) {
  return (element: HTMLElement) => {
    if (isServer) return;
    let pinned = true;
    let frame: number | undefined;
    // The last rows and the end of the stream can arrive in one update: allow
    // the content changes of that update to pin once more.
    let ending = false;
    let endTimer: ReturnType<typeof setTimeout> | undefined;
    let wasActive = false;
    const scroll = () => {
      pinned =
        element.scrollHeight - element.scrollTop - element.clientHeight < 8;
    };
    const update = () => {
      if (frame !== undefined || !(active() || ending) || !enabled() || !pinned)
        return;
      // A pending pin survives the stream ending, so the final content still
      // lands at the bottom.
      frame = requestAnimationFrame(() => {
        frame = undefined;
        if (enabled() && pinned) {
          const bottom = Math.max(
            0,
            element.scrollHeight - element.clientHeight,
          );
          if (element.scrollTop !== bottom) element.scrollTop = bottom;
        }
      });
    };
    element.addEventListener("scroll", scroll, { passive: true });
    const mutation = new MutationObserver(update);
    mutation.observe(element, {
      subtree: true,
      childList: true,
      characterData: true,
    });
    const resize =
      typeof ResizeObserver === "undefined"
        ? undefined
        : new ResizeObserver(update);
    resize?.observe(element);
    createEffect(() => {
      const isActive = active();
      enabled();
      // A new streaming session re-engages the pin; a reader who scrolled up
      // just before the stream ended keeps their position until then.
      if (isActive && !wasActive) pinned = true;
      if (!isActive && wasActive) {
        ending = true;
        clearTimeout(endTimer);
        // Mutation records of the final update are delivered as microtasks.
        endTimer = setTimeout(() => {
          ending = false;
        }, 0);
      }
      wasActive = isActive;
      if (isActive) update();
    });
    onCleanup(() => {
      if (frame !== undefined) cancelAnimationFrame(frame);
      clearTimeout(endTimer);
      mutation.disconnect();
      resize?.disconnect();
      element.removeEventListener("scroll", scroll);
    });
  };
}
