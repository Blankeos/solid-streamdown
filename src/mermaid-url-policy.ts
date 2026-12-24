import { createMemo, type Accessor } from "solid-js";
import type { PluggableList } from "unified";
import {
  getUrlPolicy,
  getUrlPolicyKey,
  type UrlPolicy,
} from "./mermaid-harden";
import type { StreamdownUrlTransform } from "./types";

/**
 * Diagrams are rendered by plugins, outside the rehype pipeline, so they get
 * the pipeline's URL restrictions through context. Equal by value (plus
 * callback identity) so inline `rehypePlugins` arrays don't re-render every
 * diagram on each update.
 */
export const createUrlPolicy = (
  rehypePlugins: Accessor<PluggableList | undefined>,
  urlTransform: Accessor<StreamdownUrlTransform | undefined>,
  skip: Accessor<boolean | undefined>,
): Accessor<UrlPolicy | undefined> =>
  createMemo(
    () => (skip() ? undefined : getUrlPolicy(rehypePlugins(), urlTransform())),
    undefined,
    {
      equals: (previous, next) =>
        getUrlPolicyKey(previous) === getUrlPolicyKey(next) &&
        previous?.urlTransform === next?.urlTransform,
    },
  );
