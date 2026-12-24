import { createContext, type Context } from "solid-js";
import type { UrlPolicy } from "./mermaid-harden";
import type { StreamdownProps } from "./types";

/** The upstream public context contract, with native Solid component fields. */
export interface StreamdownContextType {
  codeBlockMaxHeight: number | string;
  /** Code fence languages rendered verbatim without highlighting. */
  codeBlockRawLanguages?: string[] | undefined;
  controls: NonNullable<StreamdownProps["controls"]>;
  isAnimating: boolean;
  lineNumbers: boolean;
  linkSafety?: StreamdownProps["linkSafety"] | undefined;
  mermaid?: StreamdownProps["mermaid"] | undefined;
  mode: "static" | "streaming";
  portal?: StreamdownProps["portal"] | undefined;
  shikiTheme: NonNullable<StreamdownProps["shikiTheme"]>;
  tableMaxHeight: number | string;
  /**
   * URL restrictions from `rehypePlugins` (`rehype-harden`), which diagrams
   * rendered by plugins must follow as well. `undefined` when nothing
   * restricts URLs or `mermaid.unsecureRawMermaidRender` is set.
   */
  urlPolicy?: UrlPolicy | undefined;
}
export const defaultStreamdownContext: StreamdownContextType = {
  codeBlockMaxHeight: 400,
  controls: true,
  isAnimating: false,
  lineNumbers: true,
  linkSafety: { enabled: true },
  mermaid: undefined,
  mode: "streaming",
  portal: undefined,
  shikiTheme: ["github-light", "github-dark"],
  tableMaxHeight: 300,
  urlPolicy: undefined,
};
// Internal providers also carry plugin/icon/prefix options. Public defaults remain
// the exact upstream shape, rather than leaking implementation fields.
export const FeatureContext = createContext<
  Partial<StreamdownContextType> & Omit<StreamdownProps, "urlTransform">
>(defaultStreamdownContext);
export const StreamdownContext =
  FeatureContext as Context<StreamdownContextType>;
