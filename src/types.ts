/*
 * Copyright Vercel, Inc.
 * Licensed under the Apache License, Version 2.0 (see LICENSE-STREAMDOWN).
 * Native public contracts adapted from Streamdown 2.8.1; component types use Solid.
 */
import type { Element, Parents } from "hast";
import type {
  ControlsConfig,
  StreamdownTranslations,
  IconMap,
} from "./controls";
import type { Component, JSX } from "solid-js";
import type { PluggableList } from "unified";
import type { Options as RemarkRehypeOptions } from "remark-rehype";
import type { UrlTransform as LegacyUrlTransform } from "./safe-url";
import type { AnimateOptions } from "./animate-plugin";

export type { UrlTransform as LegacyUrlTransform } from "./safe-url";
/** Native Streamdown callback receives the complete HAST element. */
export type UrlTransform = StreamdownUrlTransform;
export type { AnimateOptions } from "./animate-plugin";

/** HAST node supplied to custom renderers. */
export interface ExtraProps {
  node?: Element | undefined;
}
export type AllowElement = (
  element: Readonly<Element>,
  index: number,
  parent: Readonly<Parents> | undefined,
) => boolean | null | undefined;
export type Components = {
  [K in keyof JSX.IntrinsicElements]?:
    | Component<JSX.IntrinsicElements[K] & ExtraProps>
    | keyof JSX.IntrinsicElements
    | undefined;
} & {
  inlineCode?:
    Component<JSX.IntrinsicElements["code"] & ExtraProps> | undefined;
  [key: string]: Component<any> | keyof JSX.IntrinsicElements | undefined;
};
export type ComponentOverrides = Components;
export type AllowedTags = Record<string, string[]>;
export type Options = {
  allowElement?: AllowElement | undefined;
  allowedElements?: readonly string[] | undefined;
  children?: string | undefined;
  components?: Components | undefined;
  disallowedElements?: readonly string[] | undefined;
  rehypePlugins?: PluggableList | undefined;
  remarkPlugins?: PluggableList | undefined;
  remarkRehypeOptions?: Readonly<RemarkRehypeOptions> | undefined;
  skipHtml?: boolean | undefined;
  unwrapDisallowed?: boolean | undefined;
  urlTransform?: StreamdownUrlTransform | undefined;
};
export type BlockProps = Options & {
  content: string;
  shouldParseIncompleteMarkdown: boolean;
  shouldNormalizeHtmlIndentation: boolean;
  index: number;
  isIncomplete: boolean;
  dir?: "ltr" | "rtl" | undefined;
  animatePlugin?: import("./animate-plugin").AnimatePlugin | null | undefined;
};
export type PortalTarget = HTMLElement | (() => HTMLElement | null) | null;
export interface LinkSafetyModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => void;
  url: string;
}
export interface LinkSafetyConfig {
  enabled: boolean;
  onLinkCheck?: ((url: string) => Promise<boolean> | boolean) | undefined;
  renderModal?: ((props: LinkSafetyModalProps) => JSX.Element) | undefined;
}

export interface MarkdownStreamOptions {
  /** Initial content before streaming begins */
  initialContent?: string | undefined;
}

export interface MarkdownStream {
  /** Append a chunk of markdown text */
  write(chunk: string): void;
  /** Signal that the stream is complete */
  end(): void;
  /** Current accumulated content (reactive signal) */
  content: () => string;
  /** Whether the stream is still active (reactive signal) */
  isStreaming: () => boolean;
  /** Reset the stream for reuse */
  reset(): void;
}

/** Rendering mode. `static` disables repair, animation, and callbacks. */
export type StreamdownMode = "streaming" | "static";

/** Opt-in word animation. `true` uses fadeIn/150ms/ease/word/40ms stagger. */
export type AnimatedProp = boolean | AnimateOptions;

export interface StreamMarkdownProps {
  /** Static markdown content */
  content?: string | undefined;
  /** Streaming markdown source */
  stream?: MarkdownStream | undefined;
  /** Custom component overrides for rendered elements */
  components?: ComponentOverrides | undefined;
  /** CSS class applied to the wrapper element */
  class?: string | undefined;
  /** Show caret animation while streaming (default: true) */
  showCaret?: boolean | undefined;
  /** Rendering mode (default: "streaming"). Static disables repair/animation/callbacks. */
  mode?: StreamdownMode | undefined;
  /** Explicit animating flag. Overrides `stream.isStreaming()` when set. */
  isAnimating?: boolean | undefined;
  /** Opt-in streaming word animation (default: false). */
  animated?: AnimatedProp | undefined;
  /**
   * Enable remend repair for incomplete markdown.
   * Native parity: `true` repairs whenever `mode` is `"streaming"` (default
   * in Streamdown is `true`); `false` disables repair; static mode never repairs
   * even when `true`. When omitted, defaults to `effectiveIsAnimating`
   * (true while animating/streaming, false after settle) so completed
   * strings stay raw by default while explicit `true` keeps a upstream-parity
   * repaired final. Consumers can pass `true` for consistent history rendering.
   */
  parseIncompleteMarkdown?: boolean | undefined;
  /** Called when animating transitions false → true (suppressed in static mode). */
  onAnimationStart?: (() => void) | undefined;
  /** Called when animating transitions true → false (suppressed in static mode). */
  onAnimationEnd?: (() => void) | undefined;
  /** Extra remark plugins, applied after GFM */
  remarkPlugins?: PluggableList | undefined;
  /** Extra rehype plugins, applied after the mdast-to-hast step */
  rehypePlugins?: PluggableList | undefined;
  /** Overrides for the mdast-to-hast conversion */
  remarkRehypeOptions?: Readonly<RemarkRehypeOptions> | undefined;
  /** Custom URL policy; defaults to rejecting unsafe schemes */
  urlTransform?: LegacyUrlTransform | undefined;
}

/** Streamdown core interface, with native Solid component overrides. */
/** `data-*` and `aria-*` attributes are set on the root element. */
export type StreamdownRootAttributes = {
  [dataAttribute: `data-${string}`]:
    string | number | bigint | boolean | null | undefined;
  [ariaAttribute: `aria-${string}`]:
    string | number | boolean | null | undefined;
};

export interface StreamdownProps extends Omit<
  StreamMarkdownProps,
  "content" | "stream" | "showCaret" | "urlTransform"
> {
  children?: string | undefined;
  BlockComponent?: Component<BlockProps> | undefined;
  parseMarkdownIntoBlocksFn?: ((markdown: string) => string[]) | undefined;
  normalizeHtmlIndentation?: boolean | undefined;
  allowedTags?: AllowedTags | undefined;
  literalTagContent?: string[] | undefined;
  disableAutolinkProtocols?: string[] | undefined;
  fallbackComponent?:
    Component<Record<string, unknown> & ExtraProps> | undefined;
  remend?: import("remend").RemendOptions | undefined;
  skipHtml?: boolean | undefined;
  linkSafety?: LinkSafetyConfig | undefined;
  portal?: PortalTarget | undefined;
  prefix?: string | undefined;
  className?: string | undefined;
  plugins?: import("./plugin-types").PluginConfig | undefined;
  shikiTheme?:
    | [import("./plugin-types").ThemeInput, import("./plugin-types").ThemeInput]
    | undefined;
  caret?: "block" | "circle" | undefined;
  dir?: "ltr" | "rtl" | "auto" | undefined;
  controls?: ControlsConfig | undefined;
  translations?: Partial<StreamdownTranslations> | undefined;
  icons?: Partial<IconMap> | undefined;
  codeBlockMaxHeight?: number | string | undefined;
  tableMaxHeight?: number | string | undefined;
  urlTransform?: StreamdownUrlTransform | undefined;
  allowedElements?: readonly string[] | undefined;
  disallowedElements?: readonly string[] | undefined;
  allowElement?: AllowElement | undefined;
  unwrapDisallowed?: boolean | undefined;
  mermaid?: MermaidOptions | undefined;
  lineNumbers?: boolean | undefined;
  /**
   * Code fence languages rendered verbatim as plain monospace text, without
   * syntax highlighting, line numbers or controls. Useful for ASCII / Unicode
   * box-drawing diagrams where column alignment matters.
   * Custom renderers and the Mermaid plugin take precedence for matching languages.
   * @default []
   */
  codeBlockRawLanguages?: string[] | undefined;
}

export type StreamdownUrlTransform = (
  url: string,
  key: string,
  node: Readonly<Element>,
) => string | null | undefined;
export interface MermaidErrorComponentProps {
  /** Original value thrown by Mermaid (e.g. a Jison error with `hash`). */
  cause?: unknown;
  chart: string;
  error: string;
  /** Whether a last valid diagram is still shown below the error. */
  hasFallback: boolean;
  retry: () => void;
}

export interface MermaidOptions {
  config?: import("./plugin-types").MermaidConfig | undefined;
  errorComponent?: Component<MermaidErrorComponentProps> | undefined;
  /**
   * Render diagrams exactly as Mermaid produces them, without applying the
   * `rehype-harden` URL restrictions from `rehypePlugins` (HTML labels stay
   * on, and images and links are not checked). Only use this when you
   * restrict requests yourself, for example with a Content Security Policy:
   * otherwise a diagram can load any image URL, which can leak data.
   * @default false
   */
  unsecureRawMermaidRender?: boolean | undefined;
}
