/*
 * Copyright Vercel, Inc.
 * Licensed under the Apache License, Version 2.0 (see LICENSE-STREAMDOWN).
 * Ported from Streamdown 2.8.3 (https://github.com/vercel/streamdown).
 */
import type { Element, Root } from "hast";

export interface RootDirectionOptions {
  dir: "ltr" | "rtl";
}

// A paragraph holding only an image renders as the image (a <div> cannot sit
// inside <p>), so the paragraph's direction moves to the image.
const soleImage = (node: Element): Element | undefined => {
  if (node.tagName !== "p") return undefined;
  let image: Element | undefined;
  for (const child of node.children) {
    if (child.type === "text" && child.value.trim() === "") continue;
    if (image || child.type !== "element" || child.tagName !== "img")
      return undefined;
    image = child;
  }
  return image;
};

/**
 * Assign a direction to every top-level element of a block instead of wrapping
 * the block in an extra element. A wrapper (even with `display: contents`)
 * becomes the direct child of the Streamdown root, which breaks the
 * `space-y-4`, first/last-child and caret selectors that target the root's
 * direct children.
 */
export function rehypeRootDirection(options: RootDirectionOptions) {
  return (tree: Root) => {
    for (const node of tree.children) {
      if (node.type !== "element") {
        continue;
      }
      node.properties ??= {};
      if (typeof node.properties.dir !== "string") {
        node.properties.dir = options.dir;
      }
      const image = soleImage(node);
      if (image && typeof image.properties.dir !== "string") {
        image.properties.dir = node.properties.dir;
      }
    }
  };
}
