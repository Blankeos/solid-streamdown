import rehypeRaw from "rehype-raw";
import {
  Streamdown,
  defaultRehypePlugins,
  registerRawHtmlPlugin,
  type StreamdownProps,
} from "@blankeos/solid-streamdown/core";
import { cjk, createCjkPlugin } from "@blankeos/solid-streamdown/cjk";

registerRawHtmlPlugin(rehypeRaw);
const props: StreamdownProps = {
  rehypePlugins: [rehypeRaw, ...Object.values(defaultRehypePlugins)],
  plugins: { cjk: createCjkPlugin({ singleTilde: false }) },
};
export const CoreApp = () => (
  <>
    <Streamdown {...props}>{"Hello <kbd>Ctrl</kbd>"}</Streamdown>
    <Streamdown plugins={{ cjk }}>{"~a~"}</Streamdown>
  </>
);
// @ts-expect-error the factory is internal to each entry
import type { createStreamdown } from "@blankeos/solid-streamdown/core";
