---
name: solid-streamdown-maintain
description: Maintain the native Solid Streamdown fork against React Streamdown 2.8.4; load for API, security, plugins, rendering, docs or upstream updates.
---

# Maintain Solid Streamdown

## Identity and baseline

- Maintained fork: https://github.com/Blankeos/solid-streamdown
- Current local checkout: `/Users/carlo/Desktop/projects/solid-streamdown`; branch work in `~/worktrees/solid-streamdown/<branch>`.
- Original Solid upstream: https://github.com/vherbruck/solid-streamdown
- React reference: https://github.com/vercel/streamdown, **streamdown 2.8.4**, reference commit `3cb4202` (plugin packages `@streamdown/{cjk,code,math,mermaid}` 1.0.8/2.0.2/1.1.0/2.0.0, `remend` 1.5.3 as an npm dependency).
- Source contracts: `packages/streamdown`, upstream plugin packages, and `apps/website/content/docs` at the pinned revision. Live https://streamdown.ai/docs/getting-started may advance.
- The upstream PR branch uses `solid-streamdown`; the independently published fork uses `@blankeos/solid-streamdown` on `main`. Keep package metadata, docs imports and consumer fixtures aligned with the active branch. Document standard registry installation; do not claim a release was actually published without verifying it.

Read root `CLAUDE.md`, `docs/streamdown-parity.md`, `docs/legacy.mdx`, and the shared react-to-solid skill before changing behavior. Scope discovery to this checkout and exact instruction paths on edited files' ancestry. Never scan parent/sibling projects recursively.

## Contract

Aim for 1:1 native Solid API/behavior compatibility with the exact target, not a React wrapper. Solid `Component`/`JSX`, reactive props, refs and portal ownership necessarily differ. Remaining gaps are implementation work, not permanent Solid limitations. The full functional surface is implemented with mapped fixtures; do not declare exhaustive performance/security parity based only on export names or passing counts. Verified baseline (2.8.4): 867 unit tests across 39 files (+1 opt-in bench skipped), 37/37 Chromium tests (`long-reveal.spec.ts` ages characters by rendered frames, not wall-clock, and settles by resampling running animations, so stalls and cancelled animations do not flake it), 1 separate hydration test, built-package consumer types (including an `exactOptionalPropertyTypes` check and the `/core` entry) and Node SSR (including the core entry). Browser fixtures import the built package: run `bun run build` before `test:browser`. Record fresh results after every update; historical counts are not current evidence.

Preserve legacy content/stream precedence, repair-while-active defaults, caret default, stream accessors and URL callback shape. Keep direct Streamdown defaults distinct. Native provider imports on `main` are `@blankeos/solid-streamdown/{code,math,cjk,mermaid}` (unscoped on the upstream PR branch); component-valued contracts must be Solid. Do not add React runtime peers to compensate for an unfinished port.

Native whitespace deliberately deviates from pinned React 2.8.4's glued whitespace DOM for correctness, not because Solid cannot match it. Keep trailing whitespace out of visible `data-sd-animate` spans: render it in inline `data-sd-animate-space` hosts sharing the preceding glyph's delay, duration and easing without new timeline slots. Preserve custom transform glyph hosts, inherit the parent's `white-space` semantics on both hosts, and retain timed opacity on spaces so ancestor link underlines cannot paint before reveal. Do not restore glued/pre-wrap whitespace to transform boxes just to match upstream DOM.

rehype-harden 1.1.10+ rebuilds nodes without `position`/`data`; `src/rehype/harden.ts` restores them because reveal identity is keyed by source offset. Keep that restore when touching the default rehype pipeline. Each package entry creates its `Streamdown` with the internal `createStreamdown` factory: entries share build chunks, so never make default plugins module state.

The processor cache keys plugins and their options by identity rather than upstream 2.8's value serialization (functions by id, RegExp/Map/Set by contents). Isolation matches upstream; a new option wrapper builds a new processor instead of reusing one. Solid bodies run once, so wrappers are rarely recreated. Keep identity keys unless a measured cache-miss cost justifies value serialization.

Late link definitions or footnotes (upstream #834 solves React keying with `RenderedBlocks`): with the default `Block`, the provider keeps the block split and passes each block its slice of one document-wide tree (`documentTree`, absolute positions, sliced by top-level source start). Custom `BlockComponent`, custom splitters, `normalizeHtmlIndentation` and CR input keep the single-block path. Mermaid's `urlPolicy` reaches diagrams through context from the native `Streamdown` provider only; legacy `StreamMarkdown` deliberately gets none.

Consumer-imposed inline-block char hosts can interrupt kerning and permit midword wrapping; this is not a universal shaping/layout fix. Inline fade controls verify native shaping within the existing geometry tolerance. Plain-text append retains real `Animation` objects in the whitespace fixture; link-content rewrites may still remount hosts and are outside that retention evidence.

## Update procedure

1. Confirm the pinned upstream version and diff source, declarations, tests and docs before translating. Record new baseline explicitly rather than following latest accidentally.
2. Inventory props, exports, default pipelines, controls, translations/icons and observable browser behavior. Use the acceptance checklist to expose missing work.
3. Preserve reactive AST/component props and source-origin metadata through rewrites. Solid bodies run once; do not capture changing props in snapshots.
4. External async callbacks need captured owner and stale-result guards. SSR/browser fallback and disposal are part of correctness, not cleanup polish.
5. Validate default raw HTML sanitation/hardening and replacement plugin semantics. Element filters, URL checks, modal confirmation and Mermaid SVG sanitation are different boundaries. Trusted callbacks can bypass default safety.
6. Check built conditional exports and symbols in Node SSR as well as browser/Solid compilation. Never import browser globals during server initialization.
7. Keep documentation wording and structure close to upstream. Reuse upstream wording where accurate; change only what Solid APIs, package names or installation require. Avoid unnecessary paraphrasing. Retain MIT plus Apache-2.0 notices (`LICENSE-STREAMDOWN`, `ATTRIBUTION.md`) and credit adapted documentation.
8. Capture reusable translation lessons in the shared react-to-solid resources, not library-specific rules there.

## Required verification

```bash
bun run check:fix
bun run typecheck
bun run test:run
bun run build
bun run test:types
bun run test:ssr
bun run test:browser
bun run test:hydration
bun run docs:build
```

Install Playwright Chromium if absent: `bunx playwright install chromium`. Run a built-package Node SSR smoke check without browser globals, then hydration/browser fixtures separately. Record commands, exact counts/outcomes, source revision and unverified cases. Historical counts in docs are not current evidence. Run formatter with ownership coordination: it touches multiple files.

Test append streams, settled incomplete input, static aliases, list/table/reference rewrites, reactive component replacement, disposal while async work is pending, reduced motion, controls/scroll, RTL semantics, portal focus/cleanup and hostile HTML/URLs. Load the project's test-authoring skill before writing tests when available.

For whitespace maintenance, keep `test/browser/whitespace.spec.ts` coverage for char/word modes, wide/narrow layout, soft newlines, repeated/edge spaces, NBSP, inline code, inherited `pre-wrap`, live-to-settled output, reduced motion, plain-text append host/real `Animation` retention and actual screenshot underline paint (absent before reveal, present afterward). Text equality or computed opacity alone does not prove whitespace layout or underline paint.

The verified browser baseline includes 12 whitespace tests. See `docs/streamdown-parity.md` for verification results and evidence boundaries.

## Docs and integration

Docs are `.mdx` plus `docs/gittydocs.jsonc`, using published Gittydocs **0.0.9**. No hand-built app, domain invention or deployment without authorization. `bun run docs:dev` and `bun run docs:build` wrap the pinned CLI. The build writes ignored `.docs-dist/`, outside published `dist/`; `bunx gittydocs@0.0.9 build ./docs --out /tmp/solid-streamdown-docs-v9` is an isolated-output alternative. Use the published runtime rather than a local framework link.

The official Gittydocs docs are the authority; if live cached docs lag, consult the official source docs (currently `/Users/carlo/Desktop/projects/gittydocs/docs`). Read `components/tabs.mdx`, `components/type-table.mdx` and `components/auto-type-table.mdx` before changing those elements. `Tabs`, `Tab` and `TypeTable` are import-free. Use string `items` with matching `Tab value`s; package-manager groups share `groupId="package-manager" persist` and meaningful accessible `label`s. Keep blank lines around Markdown in each panel. Show standard npm/pnpm/Bun registry installation commands for the active branch's package name. Library development scripts require Bun.

Use manual literal `TypeTable type={{ ... }}` maps with string types/defaults/descriptions, grouped by meaningful API areas. Check all rows against actual exported declarations and native runtime defaults, including inherited pipeline props and animation callbacks. Omitted optional values need no fabricated default or required badge. Literal maps preserve property descriptions/defaults in Markdown exports and `/llms.txt`. `AutoTypeTable` restricts source paths to the docs content root, so `../src/types.ts` is unsupported. Do not scaffold duplicate TypeScript declarations merely to enable automatic tables. Verify all static routes, exported map fields and tab commands, plus keyboard/disclosure behavior in the built site. For docs-only changes format only owned Markdown/MDX/skill files, not the source-rewriting global formatter.

User-facing installation docs use the published package name, not Git URL installs, local links or built-tarball installation workflows. Build and validate the package before publishing; publication requires explicit authorization.
