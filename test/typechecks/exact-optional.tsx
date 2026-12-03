/**
 * Type-level regression test for `exactOptionalPropertyTypes` support
 * (Streamdown 2.8.0). Checked with `tsconfig.exact-optional.json` against the
 * built declarations. It is never executed.
 */
import type { MermaidConfig } from "mermaid";
import { Streamdown, type ThemeInput } from "@blankeos/solid-streamdown";
import { createCodePlugin } from "@blankeos/solid-streamdown/code";
import { createMathPlugin } from "@blankeos/solid-streamdown/math";
import { createMermaidPlugin } from "@blankeos/solid-streamdown/mermaid";

interface MessageProps {
  caret?: "block" | "circle";
  className?: string;
  codeBlockMaxHeight?: number | string;
  codeBlockRawLanguages?: string[];
  dir?: "auto" | "ltr" | "rtl";
  isAnimating?: boolean;
  lineNumbers?: boolean;
  mode?: "static" | "streaming";
  parseIncompleteMarkdown?: boolean;
  prefix?: string;
  tableMaxHeight?: number | string;
  text: string;
}

// Forwarding possibly-`undefined` optional props must type-check.
export const Message = (props: MessageProps) => (
  <Streamdown
    caret={props.caret}
    className={props.className}
    codeBlockMaxHeight={props.codeBlockMaxHeight}
    codeBlockRawLanguages={props.codeBlockRawLanguages}
    controls={{
      code: { copy: undefined, download: undefined },
      table: { copy: undefined, csvSeparator: undefined },
    }}
    dir={props.dir}
    isAnimating={props.isAnimating}
    lineNumbers={props.lineNumbers}
    linkSafety={{ enabled: true, onLinkCheck: undefined }}
    mermaid={{ config: undefined, errorComponent: undefined }}
    mode={props.mode}
    parseIncompleteMarkdown={props.parseIncompleteMarkdown}
    plugins={{ cjk: undefined, code: undefined, math: undefined }}
    prefix={props.prefix}
    remend={{ bold: undefined, handlers: undefined }}
    shikiTheme={undefined}
    tableMaxHeight={props.tableMaxHeight}
  >
    {props.text}
  </Streamdown>
);

interface PluginOptions {
  config?: MermaidConfig;
  errorColor?: string;
  singleDollarTextMath?: boolean;
  themes?: [ThemeInput, ThemeInput];
  useMermaidDefaults?: boolean;
}

export const createPlugins = (options: PluginOptions) => ({
  code: createCodePlugin({ themes: options.themes }),
  math: createMathPlugin({
    errorColor: options.errorColor,
    singleDollarTextMath: options.singleDollarTextMath,
  }),
  mermaid: createMermaidPlugin({
    config: options.config,
    useMermaidDefaults: options.useMermaidDefaults,
  }),
});

export const highlight = (isIncomplete?: boolean) => {
  const plugin = createCodePlugin({ themes: undefined });
  return plugin.highlight({
    code: "",
    isIncomplete,
    language: "ts",
    themes: plugin.getThemes(),
  });
};
