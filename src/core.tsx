/**
 * `@blankeos/solid-streamdown/core`: Streamdown without rehype-raw (and its
 * hast-util-raw/parse5 dependencies). Raw HTML renders as text unless you pass
 * a plugin registered with `registerRawHtmlPlugin`.
 */
import { coreDefaultRehypePlugins } from "./markdown-plugins";
import { createStreamdown } from "./stream-markdown";

export * from "./core-exports";
export { coreDefaultRehypePlugins as defaultRehypePlugins };

export const Streamdown = createStreamdown({
  rehypePlugins: coreDefaultRehypePlugins,
});
