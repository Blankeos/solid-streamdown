/*
 * Copyright Vercel, Inc.
 * Licensed under the Apache License, Version 2.0 (see LICENSE-STREAMDOWN).
 * Ported from Streamdown 2.8.1 (https://github.com/vercel/streamdown).
 */
import { decodeNamedCharacterReference } from "decode-named-character-reference";
import rehypeSanitize, { defaultSchema } from "rehype-sanitize";
import remarkGfm from "remark-gfm";
import type { Pluggable, PluggableList } from "unified";
import { rehypeHarden } from "./rehype/harden";
import { remarkCodeMeta } from "./remark/code-meta";

export const CLOBBER_PREFIX = "user-content-";

interface HastNode {
  children?: HastNode[];
  properties?: { id?: unknown; href?: unknown };
  type?: string;
}

export interface UndoubleClobberPrefixOptions {
  /**
   * Raw HTML ids declared elsewhere in the document. Streaming renders each
   * block separately, so a link can point at an id that lives in another block.
   */
  ids?: ReadonlySet<string>;
}

const RAW_HTML_ID_PATTERN = /\sid\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/gi;
const CHARACTER_REFERENCE_PATTERN =
  /&(?:#(\d+)|#x([\da-f]+)|([a-z][\da-z]*));/gi;

/** Decode HTML character references (`&amp;`, `&#233;`, `&#xe9;`) in an attribute value. */
function decodeCharacterReferences(value: string): string {
  return value.replace(
    CHARACTER_REFERENCE_PATTERN,
    (reference, decimal, hex, name) => {
      if (name) {
        return decodeNamedCharacterReference(name) || reference;
      }
      const codePoint = Number.parseInt(decimal ?? hex, decimal ? 10 : 16);
      return codePoint > 0 && codePoint <= 0x10_ff_ff
        ? String.fromCodePoint(codePoint)
        : reference;
    },
  );
}

/** Decode a percent-encoded URL fragment, falling back to the raw value. */
function decodeFragment(fragment: string): string {
  try {
    return decodeURIComponent(fragment);
  } catch {
    return fragment;
  }
}

/** Collect the ids declared by raw HTML attributes in a markdown document. */
export function collectRawHtmlIds(markdown: string): ReadonlySet<string> {
  const ids = new Set<string>();
  if (!markdown.includes("id")) {
    return ids;
  }
  for (const match of markdown.matchAll(RAW_HTML_ID_PATTERN)) {
    const id = match[1] ?? match[2] ?? match[3];
    if (id) {
      ids.add(decodeCharacterReferences(id));
    }
  }
  return ids;
}

/**
 * Normalize sanitized ids and keep fragment links aligned with their targets.
 * Only links whose target was clobbered are rewritten; every other `#` link
 * (hash routes, anchors to ids the host app owns) is left as written.
 */
export function rehypeUndoubleClobberPrefix(
  options?: UndoubleClobberPrefixOptions,
) {
  const doubled = `${CLOBBER_PREFIX}${CLOBBER_PREFIX}`;
  const visit = (node: HastNode, targets: Set<string>) => {
    const properties = node.type === "element" ? node.properties : undefined;
    if (typeof properties?.id === "string") {
      const id = properties.id.startsWith(doubled)
        ? properties.id.slice(CLOBBER_PREFIX.length)
        : properties.id;
      properties.id = id;
      if (id.startsWith(CLOBBER_PREFIX)) {
        targets.add(id.slice(CLOBBER_PREFIX.length));
      }
    }
    if (Array.isArray(node.children)) {
      for (const child of node.children) {
        visit(child, targets);
      }
    }
  };
  const rewrite = (node: HastNode, targets: Set<string>) => {
    // Fragment targets are sanitized too. Rewrite only when the target id was
    // clobbered (in this tree, or in another streaming block). Links that are
    // already prefixed, such as footnote refs, are left alone.
    if (
      node.type === "element" &&
      typeof node.properties?.href === "string" &&
      node.properties.href.startsWith("#") &&
      node.properties.href.length > 1 &&
      !node.properties.href.startsWith(`#${CLOBBER_PREFIX}`) &&
      // Hrefs are percent-encoded (non-ASCII ids), while ids are not.
      (targets.has(decodeFragment(node.properties.href.slice(1))) ||
        options?.ids?.has(decodeFragment(node.properties.href.slice(1))))
    ) {
      node.properties.href = `#${CLOBBER_PREFIX}${node.properties.href.slice(1)}`;
    }
    if (Array.isArray(node.children)) {
      for (const child of node.children) {
        rewrite(child, targets);
      }
    }
  };
  return (tree: HastNode) => {
    // Keep tree-local additions separate: never copy or mutate the shared IDs.
    const targets = new Set<string>();
    visit(tree, targets);
    rewrite(tree, targets);
  };
}

export const defaultSanitizeSchema: typeof defaultSchema = {
  ...defaultSchema,
  // Keep the default `user-content-` clobberPrefix so raw HTML ids (from
  // rehype-raw) cannot clobber `window`. remark-rehype already prefixes
  // footnote ids; `rehypeUndoubleClobberPrefix` strips the doubled prefix.
  protocols: {
    ...defaultSchema.protocols,
    href: [...(defaultSchema.protocols?.href ?? []), "tel", "streamdown"],
    src: [...(defaultSchema.protocols?.src ?? []), "streamdown"],
  },
  attributes: {
    ...defaultSchema.attributes,
    code: [...(defaultSchema.attributes?.code ?? []), "metastring"],
  },
};
/**
 * Default rehype plugins without raw HTML, as in Streamdown's `core` entry.
 * The main entry prepends rehype-raw (see `raw-html.ts`).
 */
export const coreDefaultRehypePlugins: Record<string, Pluggable> = {
  sanitize: [rehypeSanitize, defaultSanitizeSchema],
  undoubleClobberPrefix: rehypeUndoubleClobberPrefix,
  harden: [
    rehypeHarden,
    {
      allowedImagePrefixes: ["*"],
      allowedLinkPrefixes: ["*"],
      allowedProtocols: ["*"],
      defaultOrigin: undefined,
      allowDataImages: true,
    },
  ],
};

export const coreDefaultRehypePluginsArray = Object.values(
  coreDefaultRehypePlugins,
);
export const defaultRemarkPlugins: Record<string, Pluggable> = {
  gfm: [remarkGfm, {}],
  codeMeta: remarkCodeMeta,
};
export const defaultRemarkPluginsArray = Object.values(defaultRemarkPlugins);

/**
 * Custom plugin lists replace defaults, just as in Streamdown. These are trusted
 * application configuration: an empty/custom list opts out of sanitization and
 * hardening. allowedTags augments only the default schema, never a custom list.
 * Attribute names follow HAST's canonical property names (e.g. dataId).
 */
export function resolveRehypePlugins(
  plugins: PluggableList | undefined,
  allowedTags?: Record<string, string[]>,
  undoubleClobberPrefix?: Pluggable,
  defaults: PluggableList = coreDefaultRehypePluginsArray,
): PluggableList {
  const resolved = resolveDefaultRehypePlugins(plugins, allowedTags, defaults);
  // Raw HTML ids are clobbered per block; the document-wide variant shares
  // them so links in one streaming block still reach targets in another.
  if (
    !undoubleClobberPrefix ||
    undoubleClobberPrefix === coreDefaultRehypePlugins.undoubleClobberPrefix
  )
    return resolved;
  return resolved.map((plugin) =>
    plugin === coreDefaultRehypePlugins.undoubleClobberPrefix
      ? undoubleClobberPrefix
      : plugin,
  );
}

function resolveDefaultRehypePlugins(
  plugins: PluggableList | undefined,
  allowedTags: Record<string, string[]> | undefined,
  defaults: PluggableList,
): PluggableList {
  if (
    (plugins === undefined || plugins === defaults) &&
    allowedTags &&
    Object.keys(allowedTags).length
  ) {
    // Extend sanitization with allowedTags. Only works with the default
    // plugins: a custom sanitize plugin carries its own allowed tags.
    const extendedSchema = {
      ...defaultSanitizeSchema,
      tagNames: [
        ...(defaultSanitizeSchema.tagNames ?? []),
        ...Object.keys(allowedTags),
      ],
      attributes: { ...defaultSanitizeSchema.attributes, ...allowedTags },
    };
    return defaults.map((plugin) =>
      plugin === coreDefaultRehypePlugins.sanitize
        ? ([rehypeSanitize, extendedSchema] as Pluggable)
        : plugin,
    );
  }
  return plugins ?? defaults;
}

/**
 * Document-wide fragment-link plugin for a prepared document. Captures the id
 * lookup in a plugin closure instead of plugin options, so processor cache keys
 * never serialize every id for every block. Returns the shared default plugin
 * when the document declares no raw HTML ids.
 */
export function createUndoubleClobberPrefixPlugin(
  ids: ReadonlySet<string>,
): Pluggable {
  if (ids.size === 0) return coreDefaultRehypePlugins.undoubleClobberPrefix;
  return () => rehypeUndoubleClobberPrefix({ ids });
}
