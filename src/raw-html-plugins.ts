/*
 * Copyright Vercel, Inc.
 * Licensed under the Apache License, Version 2.0 (see LICENSE-STREAMDOWN).
 * Ported from Streamdown 2.8.3 (https://github.com/vercel/streamdown).
 */
import type { PluggableList } from "unified";

// Plugins that turn raw HTML nodes into elements (e.g. rehype-raw). Kept as a
// registry instead of importing rehype-raw directly so the core entry does not
// pull rehype-raw (and parse5) into the bundle. The main entry registers
// rehype-raw on load.
const rawHtmlPlugins = new Set<unknown>();

/**
 * Mark a rehype plugin as one that renders raw HTML (like `rehype-raw`).
 * When a registered plugin is in `rehypePlugins`, Streamdown stops escaping
 * HTML to text. The main entry registers `rehype-raw` automatically; call
 * this when using the `core` entry with your own `rehype-raw` import.
 */
export const registerRawHtmlPlugin = (plugin: unknown): void => {
  rawHtmlPlugins.add(plugin);
};

export const hasRawHtmlPlugin = (plugins: PluggableList): boolean =>
  plugins.some((plugin) =>
    rawHtmlPlugins.has(Array.isArray(plugin) ? plugin[0] : plugin),
  );
