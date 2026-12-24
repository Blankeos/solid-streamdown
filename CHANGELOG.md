# @blankeos/solid-streamdown

## 1.4.0

### Minor Changes

- [#10](https://github.com/Blankeos/solid-streamdown/pull/10) [`f2bd6ab`](https://github.com/Blankeos/solid-streamdown/commit/f2bd6ab95ae60e60b38ee5b15431461c88d904d9) Thanks [@Blankeos](https://github.com/Blankeos)! - Synced with Streamdown 2.8.4.

  - feat: Mermaid 12. Diagrams default to the `elk` layout and `neo` look; set `layout: "dagre"` and `look: "classic"` for the old style. Needs Node 22.12+.
  - feat: diagrams follow your `rehype-harden` URL rules and `urlTransform`. No more images loading from anywhere without a click. Opt out with `mermaid={{ unsecureRawMermaidRender: true }}`.
  - feat: break a diagram and you see the error above the last good one, with Retry. `errorComponent` gets `hasFallback`.
  - feat: `remend={{ pendingInlineMarkers: true }}` holds a lone `*` or `_` until you know what it is.
  - fix: with `dir="auto"`, mixed RTL/LTR text stops flipping sides while it streams.
  - fix: streamed code shows up right away while highlighting catches up, and keeps its colors.
  - fix: a highlighter that fails to load gets another try. Custom themes with the same name stop sharing a cache.
  - fix: a late footnote or link definition no longer resets your code and table scroll.
  - fix: the last code and table rows stay in view when streaming ends. Scroll up and it stays where you put it.
  - fix: code blocks stay "incomplete" until their real closing fence. Triple-backtick inline code isn't a code block.
  - fix: emoji and accented letters fade in as one piece in word mode too.
  - fix: CJK bold, italic and strike work around a bare URL before `、`. No more runaway bold while streaming.
  - fix: table copy keeps nested tables in their cell and exports each formula once.
  - fix: image download won't save an expired link's error page. It opens the image instead.

## 1.3.0

### Minor Changes

- [#7](https://github.com/Blankeos/solid-streamdown/pull/7) [`d725721`](https://github.com/Blankeos/solid-streamdown/commit/d7257211f041d16ded9243c65f5d1a8823795d3e) Thanks [@Blankeos](https://github.com/Blankeos)! - Synced with Streamdown 2.8.3.

  - feat: `@blankeos/solid-streamdown/core` skips `rehype-raw`. Same API, smaller bundle. Need HTML? Register `rehype-raw` and pass it in.
  - feat: `createCjkPlugin({ singleTilde: false })` keeps `~text~` as text. `~~text~~` still strikes through.
  - feat: code blocks fade in as one piece. Growing code keeps its fade, and text after it stays in step.
  - fix: Mermaid keeps each diagram's settings to itself. A loose diagram can't make your other diagrams loose.
  - fix: math uses KaTeX 0.19. That patches a KaTeX security advisory. Load the KaTeX 0.18+ stylesheet.
  - fix: words still fading when streaming stops get to finish. No more last-word pop.
  - fix: characters keep their fade through big rewrites. Works with rehype-harden 1.1.10 and up.
  - fix: images show their loading box while the link streams in. Works with custom `img` renderers too.
  - fix: `**see [docs](https://exa` stays bold while the link streams. Links like `Pi_(constant)` wait for their real `)`.
  - fix: change any prop and it applies, even when the Markdown didn't change.
  - fix: `dir` goes on the real blocks, not an extra wrapper. Spacing and the caret look the same with or without it.
  - fix: table copy and download keep link addresses. Links come out as `[text](href)`.
  - fix: text direction detection stays fast on huge code fences.

## 1.2.0

### Minor Changes

- [#5](https://github.com/Blankeos/solid-streamdown/pull/5) [`f50e2fd`](https://github.com/Blankeos/solid-streamdown/commit/f50e2fd5b3673d9f07ed055f200f80ade1e5f8ae) Thanks [@Blankeos](https://github.com/Blankeos)! - Synced with Streamdown 2.8.1.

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

## 1.1.1

### Patch Changes

- [#3](https://github.com/Blankeos/solid-streamdown/pull/3) [`7a95a8d`](https://github.com/Blankeos/solid-streamdown/commit/7a95a8d452305c793fc2a90fb9790a0eace1328c) Thanks [@Blankeos](https://github.com/Blankeos)! - Smoother long animated streams: appending to a long paragraph no longer re-subscribes or re-compares every already revealed character. Element children render through a flat per-slot node list, so the host's insert tracks one list instead of one accessor per child, and fully revealed spans are reused between passes and shared by reference. In Chrome, a 6.4k-character paragraph streamed in 20-character chunks with per-character fade-in finishes in about 6 s instead of 11-12 s, with no frames over 50 ms (previously 37-83).

- [#2](https://github.com/Blankeos/solid-streamdown/pull/2) [`179ce4f`](https://github.com/Blankeos/solid-streamdown/commit/179ce4f57e9cf816ff1794e2bac942e7b7fd3f83) Thanks [@Blankeos](https://github.com/Blankeos)! - Fix settled characters (notably in tables) flashing back to partial opacity during streamed rewrites: whitespace-only text between root blocks is no longer rendered, so Solid's top-level child reconciliation no longer removes and re-inserts unchanged blocks (which restarted their CSS animations).
