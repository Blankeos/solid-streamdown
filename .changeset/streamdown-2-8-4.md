---
"@blankeos/solid-streamdown": minor
---

Synced with Streamdown 2.8.4.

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
