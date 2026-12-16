/*
 * Shared public surface of the main and core entries. The main entry adds
 * rehype-raw to the default rehype plugins (see raw-html.ts); the core entry
 * renders raw HTML as text unless a registered raw plugin is passed.
 */
export { Block } from "./block";
export { useIsCodeFenceIncomplete } from "./block-incomplete-context";
export { detectTextDirection } from "./detect-direction";
export { normalizeHtmlIndentation } from "./preprocess";
export { defaultUrlTransform } from "./safe-url";
export { defaultRemarkPlugins } from "./markdown-plugins";
export { registerRawHtmlPlugin } from "./raw-html-plugins";
export { StreamMarkdown } from "./stream-markdown";
export { defaultComponents } from "./public-components";
export type { DefaultComponents } from "./public-components";
export {
  CodeBlock,
  CodeBlockContainer,
  CodeBlockHeader,
  CodeBlockSkeleton,
  CodeBlockCopyButton,
  CodeBlockDownloadButton,
} from "./code-block";
export type {
  CodeBlockCopyButtonProps,
  CodeBlockDownloadButtonProps,
} from "./code-block";
export {
  TableCopyDropdown,
  TableDownloadButton,
  TableDownloadDropdown,
} from "./table";
export type {
  TableCopyDropdownProps,
  TableDownloadButtonProps,
  TableDownloadDropdownProps,
} from "./table";
export {
  escapeMarkdownTableCell,
  extractTableDataFromElement,
  tableDataToCSV,
  tableDataToMarkdown,
  tableDataToTSV,
} from "./table-utils";
export type { TableData } from "./table-utils";
export { createMarkdownStream } from "./create-markdown-stream";
export { animate, createAnimatePlugin } from "./animate-plugin";
export type { AnimateOptions, AnimatePlugin } from "./animate-plugin";
export {
  IncompleteMarkdownParser,
  parseIncompleteMarkdown,
} from "./utils/parse-incomplete-markdown";
export { parseMarkdownIntoBlocks } from "./utils/parse-blocks";
export type {
  AnimatedProp,
  ComponentOverrides,
  MarkdownStream,
  MarkdownStreamOptions,
  StreamdownMode,
  StreamMarkdownProps,
  StreamdownProps,
  StreamdownRootAttributes,
  Components,
  ExtraProps,
  AllowElement,
  UrlTransform,
  LegacyUrlTransform,
  Options,
  AllowedTags,
  BlockProps,
  MermaidOptions,
  LinkSafetyConfig,
  LinkSafetyModalProps,
  PortalTarget,
} from "./types";
export type * from "./plugin-types";

export { defaultTranslations, defaultIcons } from "./controls";
export type {
  ControlsConfig,
  CopyControlConfig,
  DownloadControlConfig,
  CSVSeparator,
  StreamdownTranslations,
  IconMap,
  IconComponent,
} from "./controls";
export type {
  StreamdownUrlTransform,
  MermaidErrorComponentProps,
} from "./types";

export { StreamdownContext } from "./streamdown-context";
export type { StreamdownContextType } from "./streamdown-context";
