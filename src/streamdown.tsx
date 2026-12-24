/*
 * Copyright Vercel, Inc.
 * Licensed under the Apache License, Version 2.0 (see LICENSE-STREAMDOWN).
 * Ported from Streamdown 2.8.4 (https://github.com/vercel/streamdown).
 */
import rehypeRaw from "rehype-raw";
import type { Pluggable } from "unified";
import { coreDefaultRehypePlugins } from "./markdown-plugins";
import { registerRawHtmlPlugin } from "./raw-html-plugins";
import { createStreamdown } from "./stream-markdown";

// Let the markdown pipeline know rehype-raw renders HTML, so it does not
// escape HTML to text when rehype-raw is in `rehypePlugins`.
registerRawHtmlPlugin(rehypeRaw);

/** Same as the core entry's defaults, plus rehype-raw (which must run before sanitize). */
export const defaultRehypePlugins: Record<string, Pluggable> = {
  raw: rehypeRaw,
  ...coreDefaultRehypePlugins,
};

export const Streamdown = createStreamdown({
  rehypePlugins: defaultRehypePlugins,
});
