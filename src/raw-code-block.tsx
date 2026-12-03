/*
 * Copyright Vercel, Inc.
 * Licensed under the Apache License, Version 2.0 (see LICENSE-STREAMDOWN).
 * Ported from Streamdown 2.8.1 (https://github.com/vercel/streamdown).
 */
import type { JSX } from "solid-js";
import { useCn } from "./ui-utils";

/**
 * Monospace stack chosen for uniform, box-drawing-safe character advances.
 * Standard web monospace fonts frequently give `┌─┐│└┘` characters a
 * different advance width than plain ASCII, which breaks column alignment in
 * ASCII / box-drawing diagrams.
 */
const RAW_FONT_FAMILY =
  'ui-monospace, "SF Mono", "Cascadia Mono", "DejaVu Sans Mono", "Liberation Mono", Menlo, Consolas, monospace';

const RAW_STYLE: JSX.CSSProperties = {
  "font-family": RAW_FONT_FAMILY,
  "font-feature-settings": '"liga" 0, "calt" 0',
  "font-variant-ligatures": "none",
  "overflow-x": "auto",
  "tab-size": 2,
  "white-space": "pre",
};

export interface RawCodeBlockProps {
  code: string;
  isIncomplete: boolean;
  language: string;
}

/**
 * Renders a fenced code block verbatim, without syntax highlighting, line
 * numbers or controls. Used for languages listed in `codeBlockRawLanguages`
 * (e.g. ASCII / Unicode box-drawing diagrams).
 */
export function RawCodeBlock(props: RawCodeBlockProps) {
  const cn = useCn();
  return (
    <pre
      class={cn(
        "my-4 overflow-x-auto rounded-xl border bg-sidebar p-4 text-sm",
      )}
      data-incomplete={props.isIncomplete}
      data-language={props.language}
      data-streamdown="raw-code-block"
      style={RAW_STYLE}
    >
      {props.code}
    </pre>
  );
}
