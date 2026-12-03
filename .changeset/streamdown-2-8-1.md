---
"@blankeos/solid-streamdown": minor
---

Synced with Streamdown 2.8.1.

- feat: `codeBlockRawLanguages` shows ASCII diagrams as typed. Box-drawing art keeps its grid. No highlighting, line numbers or buttons in the way.
- feat: `createMermaidPlugin({ useMermaidDefaults: true })` uses Mermaid's own theme and fonts. Your diagrams look like the Mermaid docs.
- feat: Mermaid errors pass the original error as `cause`. Read parser details without parsing again.
- fix: Mermaid shows a loader, not an error, while a chart streams. The error shows once the fence closes.
- fix: the Mermaid fullscreen view has copy and download. Copy uses your `onCopy` and `onError`.
- fix: with `panZoom: false`, a plain mouse wheel scrolls the page past a diagram. Ctrl + wheel still zooms.
- fix: table copy and download keep images, row headers and headerless tables. Literal Markdown stays literal.
- fix: CSV and TSV exports neutralize spreadsheet formulas. Huge Markdown exports report through `onError` instead of freezing the page.
- fix: raw HTML ids get the `user-content-` prefix again, so they can't clobber `window`. Only `#` links to those ids are rewritten, so hash routes keep working.
- fix: dialogs move focus in, keep Tab inside and give focus back to the button or link that opened them.
- fix: custom tags keep fenced code whole. Self-closing and inline tags stay put.
- fix: RTL layouts mirror lists, quotes, table headers and menus. A physical `className` like `pl-8` still wins.
- fix: direction detection counts only letters. Arabic digits and vowel marks no longer flip English text to RTL.
- fix: CJK `www.` links stop at CJK punctuation.
- fix: code downloads match `Python` to `.py`. Odd names like `constructor` get `.txt`.
- fix: optional props accept `undefined` under `exactOptionalPropertyTypes`.
- perf: while streaming, only the end of the message is repaired. Uses `remend` 1.5.1.
