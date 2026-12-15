/*
 * Copyright Vercel, Inc.
 * Licensed under the Apache License, Version 2.0 (see LICENSE-STREAMDOWN).
 * Ported from Streamdown 2.8.3 (https://github.com/vercel/streamdown).
 */
import type { Data, Nodes, Root } from "hast";
import type { Position } from "unist";
import { type HardenOptions, harden } from "rehype-harden";
import { INCOMPLETE_IMAGE_PLACEHOLDER } from "remend";
import type { Plugin } from "unified";
import { visit } from "unist-util-visit";

// rehype-harden 1.1.10+ rebuilds every node as a fresh object without
// `position` or `data`. Solid Streamdown keys animated characters by source
// offset and carries plugin data, so both are restored onto the hardened
// nodes that still match the originals (same index, type, tag and text).
interface Shadow {
  type: string;
  tagName?: string | undefined;
  value?: string | undefined;
  position?: Position | undefined;
  data?: Data | undefined;
  children?: Shadow[] | undefined;
}

const snapshot = (node: Nodes): Shadow => ({
  type: node.type,
  tagName: node.type === "element" ? node.tagName : undefined,
  value: "value" in node ? node.value : undefined,
  position: node.position,
  data: node.data,
  children: "children" in node ? node.children.map(snapshot) : undefined,
});

const restore = (node: Nodes, shadow: Shadow | undefined): void => {
  if (
    !shadow ||
    node.type !== shadow.type ||
    (node.type === "element" && node.tagName !== shadow.tagName) ||
    ("value" in node && node.value !== shadow.value)
  )
    return;
  if (shadow.position && !node.position) node.position = shadow.position;
  if (shadow.data && !node.data) node.data = shadow.data;
  if (!("children" in node) || !shadow.children) return;
  node.children.forEach((child, index) =>
    restore(child, shadow.children![index]),
  );
};

const hardenKeepingSource = (
  transform: (tree: Root) => Root,
  tree: Root,
): Root => {
  const shadow = snapshot(tree);
  const result = transform(tree);
  restore(result, shadow);
  return result;
};

// Remend's unfinished image is UI state, not a URL to load. Carry only the
// label through hardening, then give img renderers the documented constant.
export const rehypeHarden: Plugin<[HardenOptions?], Root> = (options) => {
  const hardenTree = harden(options) as (tree: Root) => Root;
  const transform = (tree: Root) => hardenKeepingSource(hardenTree, tree);
  return (tree, file) => {
    if (!String(file.value).includes(INCOMPLETE_IMAGE_PLACEHOLDER)) {
      return transform(tree);
    }

    visit(tree, "element", (node) => {
      if (
        node.tagName === "img" &&
        node.properties.src === INCOMPLETE_IMAGE_PLACEHOLDER
      ) {
        node.tagName = "span";
        node.properties = {
          alt: node.properties.alt,
          dataStreamdownIncompleteImage: true,
        };
        node.children = [];
      }
    });

    const result = transform(tree);
    visit(result, "element", (node) => {
      if (
        node.tagName === "span" &&
        node.properties.dataStreamdownIncompleteImage === true
      ) {
        node.tagName = "img";
        node.properties = {
          alt: node.properties.alt,
          src: INCOMPLETE_IMAGE_PLACEHOLDER,
        };
        node.children = [];
      }
    });
    return result;
  };
};
