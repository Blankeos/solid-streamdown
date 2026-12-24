# React Streamdown 2.8.4 acceptance checklist

Exact target: `streamdown@2.8.4`, `vercel/streamdown` reference commit `3cb4202`
(plugin packages `@streamdown/cjk@1.0.8`, `@streamdown/code@2.0.2`,
`@streamdown/math@1.1.0`, `@streamdown/mermaid@2.0.0`, `remend@1.5.3`).
Goal: 1:1 functional API/behavior compatibility with native Solid component and
JSX types, reactive props and owner-based lifecycle. The full functional surface
is implemented. This checklist distinguishes implementation evidence from final
verification and is not a declaration of exhaustive performance/security parity.

## 2.8.4 update (2.8.3 -> 2.8.4, reference `18addc5` -> `3cb4202`)

Ported natively with failing tests first (`test/streamdown-284*.test.ts(x)`,
`test/mermaid-test-utils.ts`, `test/browser/scheduling-parity.spec.ts`):

- Mermaid 2.0.0 (#819): Mermaid 12 (`^12.2.0`). Mermaid 12 defaults to the `elk`
  layout and `neo` look; set `layout: "dagre"` and `look: "classic"` for the old
  style. It needs Node 22.12+.
- Mermaid URL hardening (#840, #857): when a `rehype-harden` entry restricts URLs
  or `urlTransform` is given, the provider passes a `urlPolicy` through context.
  HTML labels are turned off, disallowed images and CSS are stripped from the
  source in linear time (50,000-character limit), and the SVG is checked before
  it is shown or downloaded. `mermaid.unsecureRawMermaidRender` opts out. The
  policy memo compares by value, so inline `rehypePlugins` arrays don't re-render
  diagrams. The fork's DOMPurify pass still runs afterwards. The legacy
  `StreamMarkdown` keeps its old behavior and gets no diagram URL policy.
- Mermaid errors (#859): a broken edit shows its error above the last valid
  diagram, with Retry; `errorComponent` receives `hasFallback`.
- Code 2.0.2 (#852, #832, #831): a failed highlighter load is retried, custom
  themes with missing or shared names get distinct cache keys, and streamed code
  stays visible (existing token colors kept) while highlighting catches up.
- CJK 1.0.8 and remend 1.5.3 (#822, #836, 91c047d, #823, #749): linear autolink
  splitting, emphasis kept out of later autolink destinations, and bold/italic/
  strike around a bare URL before CJK punctuation. With `plugins.cjk` the
  provider turns on remend's `cjkAutolinkBoundary` unless it is set.
- Pending inline markers (#633): `remend.pendingInlineMarkers` holds ambiguous
  emphasis openers only while streaming; whitespace after empty list markers is kept.
- Incomplete code fences (#851): a block stays incomplete until its real closing
  fence; triple-backtick inline code doesn't open a block.
- Direction (#810): with `dir="auto"`, the block still streaming takes its
  direction from its first strong letter, then from the letter count once it
  finishes. Detection ignores HTML tags, attributes and comments.
- Pinned scroll (#830, #845): a pin pending when streaming ends still fires, rows
  arriving with the final update stay in view, and a reader who scrolled up keeps
  their position until a new stream starts (matching upstream, which re-pins on
  restart; the earlier browser spec had asserted the opposite).
- Late references (#834): with the default `Block`, a late link definition or
  footnote no longer collapses the message into one block. Each block renders its
  slice of one document-wide tree, so earlier code blocks and tables keep their
  DOM and scroll position. A custom `BlockComponent`, a custom block splitter,
  `normalizeHtmlIndentation` or CR line endings keep the old single-block path.
- Animation (#829): word mode splits by grapheme too, so emoji and combining
  marks stay together.
- Tables (#846, #853): exports stay inside the selected table (nested tables
  aren't duplicated), and KaTeX formulas are exported once (`$$...$$` in
  Markdown, plain TeX in CSV/TSV).
- Image download (#856): a failed response opens the image in a new tab instead
  of saving the server's error page.

Already satisfied natively and pinned by tests: plugin preset cache isolation
(#824; the native cache keys plugins by identity) and settled characters not
replaying when a later chunk extends them. Not applicable: the React-only
`@types/react` peer (#838), the Strict Mode scroll case (#830), website, CI and
dependency bumps.

## 2.8.3 update (2.8.1 -> 2.8.3, reference `9e8fb51` -> `18addc5`)

Ported natively with failing tests first (`test/streamdown-283*.test.ts(x)`,
`test/detect-direction-283.test.ts`, `test/stream-repair.test.ts`,
`test/browser/reveal.spec.ts`, `test/browser/ssr-smoke.mjs`,
`test/typechecks/core.tsx`):

- Mermaid 1.0.6 (#826): each view keeps its own config, and initialization is
  serialized with rendering across plugin instances, so a permissive
  `securityLevel` cannot leak into default-configured diagrams.
- Math 1.1.0 (#801): `rehype-katex`, `remark-math` and the micromark math syntax
  are inlined (`src/plugins/math-katex/`), so KaTeX moves to `^0.19.1`
  (GHSA-238p-pmpm-9mq7).
- remend 1.5.2 (#805, #790): emphasis closes around a streaming link; links with
  balanced, escaped or `<...>` destinations stay open until their real `)`.
  The tail-bounded repair corpus covers both.
- rehype-harden `^1.1.11` (#825) with the incomplete-image placeholder carried
  through hardening for the default and custom `img` renderers. rehype-harden
  1.1.10+ also drops `position` and `data` from every node; the native wrapper
  restores both onto matching hardened nodes, because reveal identity is keyed
  by source offset (characters otherwise restart on structural rewrites).
- `detectTextDirection` strips fenced code with a linear scan (#815).
- CJK `singleTilde` (#812), applied to directly registered `remarkGfm` entries.
- Table exports keep link addresses (#786), including links behind link safety
  (`data-href`).
- Option changes with unchanged Markdown (#758, #820) are pinned for every
  listed prop in static and streaming modes. The tests exposed a native crash
  when an option turned a rendered element into text (disallowed or unwrapped):
  `HastNode` now hands its hosts the last element until its `<Show>` disposes them.
- `dir` (#799): no `display: contents` wrapper. An explicit `dir` lives on the
  root; `dir="auto"` puts the detected direction on each block's top-level
  elements (forwarded to standalone images), and table/image wrappers carry it.
- Core entry (#814): `@blankeos/solid-streamdown/core` omits `rehype-raw`
  (checked against the built bundles) and escapes raw HTML unless a plugin
  registered with `registerRawHtmlPlugin` is passed. Each entry builds its
  `Streamdown` with an internal `createStreamdown` factory: the entries share
  build chunks, so defaults must not be module state.
- Animation (#619): after streaming stops, the reveal drains until the root's
  finite `sd-*` animations settle (resumed streams, new final content,
  `animated={false}` and `mode="static"` take over), and fenced code fades as
  one timeline unit inside an always-rendered wrapper `<div>` (no remount on
  settle; the `pre` unit carries an unkeyed `data-sd-fence-session`, and the
  wrapper rewinds its fade when a replaced stream starts a new session).

Already satisfied natively and pinned by tests: one timestamp per render pass
(`beginPass(now)`), in-flight fades kept across fast updates and partial words,
replay after clearing content, layout whitespace in list transitions, and
list-marker/checkbox/image/rule timing. Deliberate deviation: reduced motion
keeps the existing native `animation: none` (stricter than upstream's
opacity-only fallback, #803); `docs/animation.mdx` shows the override.

## 2.8.1 update (2.7.1 -> 2.8.1, reference `4e8cf96` -> `9e8fb51`)

Ported natively with failing tests first (`test/streamdown-28.test.tsx`,
`test/streamdown-28-table.test.tsx`, `test/streamdown-28-mermaid.test.tsx`,
`test/preprocess-custom-tags.test.ts`, `test/stream-repair.test.ts`,
`test/browser/dialog-focus.spec.ts`, `test/typechecks/exact-optional.tsx`):

- `codeBlockRawLanguages` (#614) renders matching fences verbatim
  (`data-streamdown="raw-code-block"`); custom renderers and the Mermaid plugin win.
- Sanitized ids (#695, #768, #777): the default `user-content-` clobber prefix is
  restored, doubled footnote prefixes are stripped, and `#` links are rewritten
  only when their target id was clobbered. Raw HTML ids are collected once per
  document and shared across streaming blocks through a stable plugin closure.
- Custom tags (#684, #708, #744): fenced code inside tags keeps blank lines;
  self-closing and inline tags are not padded or paired; linear newline scans.
  Tag preparation now sees the whole document (it skips fences itself) instead
  of the fork's prose-only pass.
- Tail-bounded stream repair (#670) via `src/stream-repair.ts` with remend 1.5.1,
  plus incremental footnote/link-definition checks in `parse-blocks`.
- Table exports (#726, #756, #773, #775, #776): literal Markdown, images as
  `![alt](src)`, body-row `<th>`, headerless tables, alt-text line endings,
  CSV/TSV formula neutralization and preflighted Markdown export limits that
  report through the controls' `onError`.
- Mermaid (#668, #693, #722, #730, #735, #761, #772): `cause` on error
  components, loader instead of error while a fence streams, stable SVG for an
  unchanged chart, `useMermaidDefaults`, fullscreen copy/download with copy
  callbacks, plain wheel scrolls the page when pan/zoom controls are hidden, and
  function replacements in SVG size normalization.
- Dialog focus (#743): the shared overlay returns focus to its trigger (table
  and Mermaid fullscreen buttons, the safety link), skips `tabIndex=-1`
  controls when wrapping Tab, and the link modal no longer renders a hidden
  overlay close button that swallowed initial focus in real browsers.
- Logical RTL classes and the logical/physical `cn` conflict map (#654); text
  direction counts only letters (#721); CJK `www.` autolinks split at CJK
  punctuation (#716); case-insensitive code download extensions (#712);
  `| undefined` on optional public and plugin option types (#704, #707).

Already satisfied natively and pinned by tests: callback/plugin/RegExp/Map/Set
processor isolation (#702, #723, #751; the native cache keys plugins and options
by identity, so a new option wrapper builds a new processor instead of
upstream's value-serialized reuse), custom components refreshing without
Markdown changes (#750), Escape closing overlays from focused controls (#738)
and closing the link modal once (#727). Not applicable: the `rehypeAnimate`
name workaround (#705; the native cache never used plugin names), and website,
CI, contributor-guide and skill-reference changes.

## 2.7.1 update (2.7.0 -> 2.7.1, reference `08da224` -> `4e8cf96`)

Ported natively with failing tests first (`test/streamdown-271.test.tsx`):
CJK per-character split in `sep: "word"` mode, link reference definitions keep
the document in one block (including definitions nested in blockquotes/lists),
`data-*`/`aria-*` props on the root element (reactive), Mermaid `mermaidAriaLabel`
and `errorMermaid` translations, and the remote-image security guidance
(`docs/security.mdx`). Already satisfied natively and pinned by tests:
`HighlightResult`/`HighlightToken` exports (`export type * from plugin-types`,
checked in `test/typechecks/chat.tsx`) and `mode="static"` rendering and parsing
once on mount (no hydration flag re-render in Solid).

## Verified checks

Verified against the 2.8.4 port checkout:

| Verification                                              | Result                                                                                                                       |
| --------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `bun run test:run`                                        | 867 tests passed across 39 files (plus 1 opt-in benchmark skipped)                                                           |
| `bun run typecheck`, `bun run check:fix`, `bun run build` | Passed                                                                                                                       |
| `bun run test:types`                                      | Built-package consumer types passed, including the `exactOptionalPropertyTypes` check and the `/core` entry                  |
| `bun run test:browser`                                    | 37 of 37 Chromium tests passed                                                                                               |
| `bun run test:hydration`                                  | 1 separate Chromium hydration test passed                                                                                    |
| `bun run test:ssr`                                        | Node SSR without browser globals passed, including the built core entry (raw HTML escaped, no `rehype-raw`/`parse5` imports) |
| Gittydocs 0.0.9 build                                     | Passed: 30 static routes pre-rendered                                                                                        |

The 2.8.1 Gittydocs 0.0.7 build produced 30 static routes, 30 Markdown exports
and `/llms.txt`; the configuration export retains all 42 `StreamdownProps`
fields across four manual type tables, including `codeBlockRawLanguages`.
Earlier docs-only browser checks (synchronized package-manager tabs, keyboard
selection and persistence, prop disclosures, mobile layout) were not rerun for
this update.

The `npm pack` isolation check below is from the 2.7.1 port and was not rerun.
An isolated `npm pack` installation also verified the root exports, all four
plugin subpaths and Node SSR, without relying on this checkout’s node_modules.

The AI SDK example is also checked against `ai-sdk-solid@0.2.0` and AI SDK 5.
Its browser fixture streams through the real adapter and verifies text updates,
status transitions, settled output and retained paragraph/animation objects.
The README chat snippet has a built-package consumer typecheck.

The browser checks cover long-message structural rewrites, repeated-prefix reveal
sessions, provider updates, clipboard/export bytes, live fullscreen table state,
Mermaid deferral/fit/navigation, native SVG and light/dark theme styles. Hydration
uses built Node and browser entrypoints and checks retained SSR nodes, async
highlighting and portal disposal without browser errors.

### Native whitespace maintenance evidence

Trailing whitespace now renders in a separate inline `data-sd-animate-space`
host with the preceding glyph's delay, duration and easing, without allocating
new timeline slots. Visible `data-sd-animate` spans contain no trailing
whitespace, and custom transform glyph hosts remain intact. Both hosts inherit
the parent's `white-space` semantics; the whitespace host uses a timed opacity
reveal so an ancestor link's underline does not paint over it before reveal.
This is an intentional native correctness deviation from pinned React 2.8.1's
glued whitespace DOM, not a Solid framework limitation.

`browser/whitespace.spec.ts` compares animated and unanimated native layout in
char/word modes at wide/narrow widths: soft newlines, repeated/edge whitespace,
NBSP, inline code, inherited `pre-wrap`, and live-to-settled output. It also
covers reduced motion, actual CSS `Animation` retention on plain-text append,
inline fade kerning controls, and real screenshot pixels proving that link
whitespace underline ink is absent before reveal and present afterward. The
12 whitespace tests are included in the verified browser total above.

## Implemented source and fixture map

Checked items are implemented and mapped to passing fixtures. These checks
verify concrete contracts; they do not establish exhaustive equivalence for every
possible extension or performance characteristic.

| Implemented surface                                                                               | Source evidence (`src/`)                                                                                                    | Fixture evidence (`test/`)                                                                                                                                                                                         |
| ------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| [x] Core defaults, static/streaming modes, remend, normalization, callbacks and legacy defaults   | `stream-markdown.tsx`, `preprocess.ts`, `types.ts`, `stream-repair.ts`                                                      | `streamdown.test.tsx`, `stream-markdown.test.tsx`, `parser-parity.test.ts`, `create-markdown-stream.test.ts`, `stream-repair.test.ts`                                                                              |
| [x] Raw HTML parsing, sanitation/hardening and plugin replacement                                 | `markdown-plugins.ts`, `parser.ts`                                                                                          | `parser-parity.test.ts`, `parse-markdown-tree.test.ts`, `streamdown-28.test.tsx`                                                                                                                                   |
| [x] Allowed/literal tags, fallback components, autolink protocols, filters and URL attributes     | `preprocess-custom-tags.ts`, `preprocess-literal-tag-content.ts`, `component-fallback.ts`, `hast-render.tsx`, `safe-url.ts` | `parser-parity.test.ts`, `composition-parity.test.tsx`, `safe-url.test.ts`, `ui-fidelity.test.tsx`, `preprocess-custom-tags.test.ts`                                                                               |
| [x] Block renderer, custom splitting, parsing memos and cross-block definitions                   | `block.tsx`, `block-incomplete-context.ts`, `utils/parse-blocks.ts`, `stream-markdown.tsx`                                  | `block-parity.test.tsx`, `parse-blocks.test.ts`, `composition-parity.test.tsx`                                                                                                                                     |
| [x] Explicit/auto semantic direction with LTR code                                                | `block-direction.ts`, `detect-direction.ts`, `code-block.tsx`                                                               | `block-parity.test.tsx`, `streamdown.test.tsx`                                                                                                                                                                     |
| [x] Default-enabled link checks/modal, async cancellation and custom Solid modal                  | `link.tsx`, `types.ts`, `streamdown-context.ts`                                                                             | `ui-parity.test.tsx`, `browser/ui-parity.spec.ts`                                                                                                                                                                  |
| [x] Portal target/getter, focus restoration, scroll locking, cleanup and scoped CSS               | `portal.tsx`, `styles.css`, `ui-utils.tsx`                                                                                  | `ui-parity.test.tsx`, `ui-fidelity.test.tsx`, `browser/ui-parity.spec.ts`, `browser/dialog-focus.spec.ts`                                                                                                          |
| [x] Code/table/image/Mermaid controls, live fullscreen table, pan/zoom and exports                | `code-block.tsx`, `table.tsx`, `table-utils.ts`, `image.tsx`, `mermaid.tsx`, `feature-block.tsx`, `raw-code-block.tsx`      | `ui-parity.test.tsx`, `scheduling-parity.test.tsx`, `browser/controls.spec.ts`, `browser/ui-parity.spec.ts`, `browser/scheduling-parity.spec.ts`, `streamdown-28-table.test.tsx`, `streamdown-28-mermaid.test.tsx` |
| [x] Public composables, context, icon/translation types and prefix behavior                       | `index.tsx`, `public-components.tsx`, `controls.tsx`, `streamdown-context.ts`, `ui-utils.tsx`                               | `composition-parity.test.tsx`, `ui-fidelity.test.tsx`, `typechecks/`                                                                                                                                               |
| [x] Native provider factories, custom renderer metadata and alternative-provider contracts        | `plugins/`, `plugin-types.ts`, `feature-block.tsx`                                                                          | `contracts-parity.test.tsx`, `composition-parity.test.tsx`, `streamdown.test.tsx`, `browser/plugins.spec.ts`                                                                                                       |
| [x] Reveal continuity, rewrites, reduced motion, append sessions and pinned scrolling             | `animate-plugin.ts`, `hast-render.tsx`, `pinned-scroll.ts`                                                                  | `animate-plugin.test.ts`, `streamdown.test.tsx`, `browser/reveal.spec.ts`, `browser/long-reveal.spec.ts`, `browser/session-reveal.spec.ts`                                                                         |
| [x] Native whitespace flow, inherited white-space and shared glyph/space reveal timing            | `animate-plugin.ts`, `styles.css`                                                                                           | `animate-plugin.test.ts`, `stream-markdown.test.tsx`, `browser/whitespace.spec.ts`                                                                                                                                 |
| [x] Async scheduling, offscreen deferral, serialized/coalesced diagrams, stale results and themes | `feature-block.tsx`, `mermaid.tsx`, `code-block.tsx`                                                                        | `scheduling-parity.test.tsx`, `ui-fidelity.test.tsx`, `browser/scheduling-parity.spec.ts`, `browser/theme-parity.spec.ts`                                                                                          |
| [x] SSR-safe public initialization and hydration fixtures                                         | `index.tsx`, `portal.tsx`, package conditional exports                                                                      | `browser/ssr-smoke.mjs`, `browser/hydration.spec.ts`, `hydration/`                                                                                                                                                 |

Additional unit files cover the legacy parser, incomplete parser and safe URL
utilities: `parser.test.ts`, `parse-incomplete-markdown.test.ts`, and the mapped
files above. The 27 topic MDX pages are original Solid documentation; this
checklist, PR summary and implementation scope provide maintenance routes.

## Evidence boundaries

No comprehensive security/hydration audit is claimed. An opt-in jsdom streaming
benchmark (`SD_BENCH=1 bunx vitest run test/streaming-perf.bench.test.tsx`) exists;
it is not a React comparison. It fails when the median late update of a long
character-animated paragraph exceeds 5x the early median (`SD_BENCH_MAX_GROWTH`).
Rendering, span reuse and structural sharing track the animating tail, but the
growing block is still re-parsed on every update and the browser still lays out
the whole paragraph. Document repair/preparation and segmentation observe accumulated
input; unchanged blocks have content-keyed parsing memos, while references and
footnotes can require a document-wide parse. This is not constant-time parsing.
Source-based reveal identity is best-effort across transformed or positionless
ASTs. Async providers may finish obsolete work; stale results must not reach DOM.

Whitespace correctness does not guarantee identical shaping or line breaking
for every consumer style. Consumer-imposed inline-block char transform hosts
can interrupt cross-boundary kerning and permit midword wrapping; inline fade
hosts retain native shaping within the fixture's geometry tolerance. The
plain-text append retention evidence does not cover link-content rewrites,
which may remount animation hosts.

Custom unified plugins/components/policies are trusted application extensions.
Replacing default processing can remove safety guarantees. Confirmation is not
sanitation or mandatory denial. Legacy URL transforms use a tag-name third
argument; direct transforms use a HAST node. Legacy omitted repair follows active
state and caret defaults on; direct repair defaults on through settled streaming
mode and caret is opt-in. Static mode suppresses repair, reveal, caret and
animation callbacks and ignores custom block splitting/rendering hooks.

See [maintenance](maintaining.mdx) for commands and pinned sources. Newly found
feasible gaps are implementation work, never deliberate framework limitations
without concrete evidence.
