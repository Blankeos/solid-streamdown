---
"@blankeos/solid-streamdown": minor
---

Synced with Streamdown 2.8.3.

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
