/** CSS-driven reveals retain absolute start times across Markdown rewrites. */

import type { Element, Node, Root, Text } from "hast";

export interface AnimateOptions {
  /** Keyframes suffix after `sd-` (built-in: fadeIn, blurIn, slideUp; any custom string allowed). */
  animation?: string | undefined;
  /** Per-word animation duration in ms. @default 150 */
  duration?: number | undefined;
  /** CSS easing for the animation. @default "ease" */
  easing?: string | undefined;
  /** Split granularity. @default "word" */
  sep?: "word" | "char" | undefined;
  /** Stagger delay between units in ms. @default 40 */
  stagger?: number | undefined;
  /**
   * Soft cap (ms) on how far ahead of wall-clock words may be scheduled.
   * Larger values favour longer cascades; smaller keeps fast streams caught up.
   * @default 320
   */
  maxBacklogMs?: number | undefined;
}

export interface AnimatePlugin {
  name: "animate";
  type: "animate";
  rehypePlugin: (reuse?: typeof REUSE_SETTLED) => (tree: Root) => void;
  /** Mark the last rendered char count as settled (already visible). */
  commit: () => void;
  /** Char count written by the last rehype run (non-destructive). */
  getLastRenderCharCount: () => number;
  /** Manually set how many leading chars count as already-rendered. */
  setPrevContentLength: (length: number) => void;
}

/**
 * Hard budget for how long a cascade may run ahead of wall-clock.
 * Fast streams compress their stagger to fit instead of growing an
 * unbounded opacity:0 queue. The last delay never exceeds this budget —
 * large bursts drop below MIN_STAGGER_STEP_MS (even to 0) rather than
 * queueing seconds of invisible words.
 */
export const MAX_ANIMATION_BACKLOG_MS = 320;

/**
 * Legacy floor for per-word stagger under compression.
 * Kept for API compatibility; the timeline no longer enforces it as a hard
 * floor because 1000 chars at 4ms still queues ~3996ms despite the 320ms
 * budget. Compression now allows steps below this (even 0) so the hard cap
 * holds and no invisible seconds remain.
 */
export const MIN_STAGGER_STEP_MS = 4;

export interface ScheduleSlot {
  /** CSS delay (ms) for the first new word in this batch. */
  baseDelay: number;
  /** Effective stagger (ms) between words — may be < requested under load,
   * including below MIN_STAGGER_STEP_MS or 0 when the hard cap requires it. */
  step: number;
}

/**
 * Shared wall-clock timeline that serializes stagger delays across
 * streaming ticks. Render-pass protocol (driven by StreamMarkdown):
 * 1. `beginPass(now)` once before each rehype run
 * 2. plugin calls `take(wordCount, stagger, now)` once per pass
 * 3. `commitPass()` once after paint
 *
 * Re-entry safety is per-plugin via `mark`/`rewind`: the first rehype run
 * in a commit marks the cursor; a re-run rewinds before taking again so
 * delays stay identical.
 */
export interface AnimateTimeline {
  beginPass: (now: number) => void;
  commitPass: () => void;
  /** Snapshot of the working cursor. */
  mark: () => number;
  now: () => number;
  /** Restore the working cursor to a prior mark. */
  rewind: (mark: number) => void;
  take: (wordCount: number, stagger: number, now: number) => ScheduleSlot;
}

export interface CreateAnimateTimelineOptions {
  maxBacklogMs?: number | undefined;
  now?: (() => number) | undefined;
}

const defaultNow = (): number =>
  typeof performance === "undefined" ? Date.now() : performance.now();

export function createAnimateTimeline(
  options?: CreateAnimateTimelineOptions,
): AnimateTimeline {
  const nowFn = options?.now ?? defaultNow;
  const maxBacklog = options?.maxBacklogMs ?? MAX_ANIMATION_BACKLOG_MS;

  /** Committed absolute time when the next word may start. */
  let committedNextStartAt = 0;
  /** Working absolute time for the in-flight pass. */
  let passNextStartAt = 0;

  return {
    now: nowFn,
    beginPass(now: number) {
      // Resume from the last commit, but never more than maxBacklog ahead of
      // wall-clock so a fast stream stays caught up on the next tick.
      passNextStartAt = Math.min(
        Math.max(committedNextStartAt, now),
        now + maxBacklog,
      );
    },
    mark() {
      return passNextStartAt;
    },
    rewind(m: number) {
      passNextStartAt = m;
    },
    take(wordCount: number, stagger: number, now: number): ScheduleSlot {
      if (wordCount <= 0) {
        return { baseDelay: 0, step: Math.max(0, stagger) };
      }

      const idealStep = Math.max(0, stagger);
      const startAt = Math.max(passNextStartAt, now);
      const budgetEnd = now + maxBacklog;

      // Hard cap: no budget left means every word shares the max delay.
      if (startAt >= budgetEnd) {
        const baseDelay = Math.max(
          0,
          Math.round(Math.min(startAt, budgetEnd) - now),
        );
        // Stay at the cap; beginPass on the next tick keeps us caught up.
        passNextStartAt = startAt;
        return { baseDelay: Math.min(baseDelay, maxBacklog), step: 0 };
      }

      const idealLast = startAt + Math.max(0, wordCount - 1) * idealStep;
      let step = idealStep;
      if (idealLast > budgetEnd && wordCount > 1) {
        // Compress to fit the remaining span, allowing steps below
        // MIN_STAGGER_STEP_MS (even fractional/0) so 1000-char and 1200-word
        // bursts stay within budget instead of queueing invisible seconds.
        const span = budgetEnd - startAt;
        step = span / (wordCount - 1);
      }

      const baseDelay = Math.max(0, Math.round(startAt - now));
      passNextStartAt = startAt + wordCount * step;
      return { baseDelay, step };
    },
    commitPass() {
      committedNextStartAt = passNextStartAt;
    },
  };
}

let nextAnimationSession = 0;

interface ResolvedAnimateConfig {
  session: number;
  animation: string;
  duration: number;
  easing: string;
  sep: "word" | "char";
  stagger: number;
}

interface UnitTiming {
  bornAt: number;
  startAt: number;
  endAt: number;
}

interface AnimateRenderState {
  committedCharCount: number;
  lastRenderCharCount: number;
  timingByIdentity: Map<string, UnitTiming>;
  /** Fully revealed text-node replacements from the previous pass (see REUSE_SETTLED). */
  settled: Map<string, Array<Element | Text>>;
}

/**
 * Internal renderer opt-in (never passed by unified): reuse the previous pass's
 * span objects for text nodes whose every unit has finished revealing. Their
 * output is fixed (zero duration, no delay), so the renderer's structural
 * sharing keeps them by reference and append-only streams only build spans for
 * the still-animating tail. Public pipelines keep fresh nodes because later
 * plugins may mutate them.
 */
export const REUSE_SETTLED: unique symbol = Symbol("sd-animate-reuse-settled");

const WHITESPACE_RE = /\s/;
// Scripts written without spaces between words, plus CJK / fullwidth
// punctuation. Each such character is its own animate unit in word mode so
// a CJK paragraph isn't one giant "word" (#669).
const CJK_RE =
  /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\u3000-\u303F\uFF00-\uFFEF]/u;
const WHITESPACE_ONLY_RE = /^\s+$/;

/** Subtrees whose layout must not be disturbed by word spans. Inline `code` animates. */
const SKIP_TAGS = new Set(["pre", "svg", "math", "annotation"]);
/**
 * Elements that fade in as one unit. Images and rules have no text; a code
 * fence reserves one slot without touching its syntax-highlighting spans, so
 * growing it cannot restart its fade or shift the following text's offsets.
 */
const VOID_ANIMATE_TAGS = new Set(["img", "hr", "pre"]);

const isElement = (node: unknown): node is Element =>
  typeof node === "object" &&
  node !== null &&
  "type" in node &&
  (node as Element).type === "element";

const hasSkipAncestor = (ancestors: Node[]): boolean =>
  ancestors.some(
    (ancestor) => isElement(ancestor) && SKIP_TAGS.has(ancestor.tagName),
  );

const findLiAncestor = (ancestors: Node[]): Element | undefined => {
  for (let index = ancestors.length - 1; index >= 0; index -= 1) {
    const ancestor = ancestors[index];
    if (isElement(ancestor) && ancestor.tagName === "li") {
      return ancestor;
    }
  }
  return undefined;
};

const LIST_CONTAINER_TAGS = new Set(["ul", "ol", "li"]);

const findCheckbox = (element: Element): Element | undefined => {
  for (const child of element.children) {
    if (!isElement(child)) {
      continue;
    }
    if (child.tagName === "input") {
      return child;
    }
    if (LIST_CONTAINER_TAGS.has(child.tagName)) {
      continue;
    }
    const nested = findCheckbox(child);
    if (nested) {
      return nested;
    }
  }
  return undefined;
};

const appendStyle = (element: Element, declaration: string): void => {
  element.properties ??= {};
  const existing =
    typeof element.properties.style === "string" &&
    element.properties.style.length > 0
      ? `${element.properties.style};`
      : "";
  element.properties.style = `${existing}${declaration}`;
};

const stampAnimation = (
  element: Element,
  config: ResolvedAnimateConfig,
  duration: number,
  delay: number,
  offset?: number,
): void => {
  element.properties ??= {};
  element.properties["data-sd-animate"] = true;
  element.properties["data-sd-animation-session"] = config.session;
  if (offset !== undefined) {
    element.properties["data-sd-offset"] = offset;
  }
  appendStyle(
    element,
    `--sd-animation:sd-${config.animation};--sd-duration:${duration}ms;--sd-easing:${config.easing}` +
      (delay !== 0 ? `;--sd-delay:${Math.round(delay)}ms` : ""),
  );
};

const stampMarker = (
  li: Element,
  duration: number,
  delay: number,
  easing: string,
  offset?: number,
): void => {
  li.properties ??= {};
  li.properties["data-sd-animate-marker"] = true;
  if (offset !== undefined) {
    // Same stable key the renderer freezes on (`data-sd-offset`).
    // The marker lives on the <li> host; its timing follows the item's
    // first word so ::marker fades together with the reveal.
    li.properties["data-sd-offset"] = offset;
  }
  appendStyle(
    li,
    `--sd-marker-duration:${duration}ms;--sd-marker-delay:${Math.round(delay)}ms;--sd-marker-easing:${easing}`,
  );
};

const stampCheckbox = (
  li: Element,
  config: ResolvedAnimateConfig,
  duration: number,
  delay: number,
  offset?: number,
): void => {
  const input = findCheckbox(li);
  if (input) {
    stampAnimation(input, config, duration, delay, offset);
  }
};

/**
 * Split text into scheduling units. Trailing whitespace follows the preceding
 * visible token's timing: a bare space under an underlined <a> would paint its
 * underline before the word reveals. Rendering separates the whitespace below
 * without allocating another schedule slot.
 */
const splitByWord = (text: string): string[] => {
  const parts: string[] = [];
  let current = "";
  let inWhitespace = false;
  let previousCjk = false;

  for (const char of animationCharacters(text)) {
    const isWhitespace = WHITESPACE_RE.test(char);
    const isCjk = !isWhitespace && CJK_RE.test(char);
    // CJK has no inter-word spaces, so every CJK character starts a new unit
    // (and so does the first non-CJK character after one).
    if (!isWhitespace && current !== "" && (isCjk || previousCjk)) {
      parts.push(current);
      current = "";
      inWhitespace = false;
    } else if (isWhitespace !== inWhitespace && current) {
      if (isWhitespace) {
        current += char;
        inWhitespace = true;
        continue;
      }
      parts.push(current);
      current = "";
    }
    current += char;
    inWhitespace = isWhitespace;
    previousCjk = isCjk;
  }

  if (current) {
    parts.push(current);
  }

  return parts;
};

type GraphemeSegmenter = {
  segment: (s: string) => Iterable<{ segment: string }>;
};

/** Constructing an Intl.Segmenter is costly; one instance serves every pass. */
let graphemeSegmenter: GraphemeSegmenter | null | undefined;

const getGraphemeSegmenter = (): GraphemeSegmenter | null => {
  if (graphemeSegmenter !== undefined) return graphemeSegmenter;
  graphemeSegmenter = null;
  const Segmenter =
    (globalThis as unknown as Record<string, unknown>).Intl &&
    (Intl as unknown as Record<string, unknown>).Segmenter
      ? (
          Intl as unknown as {
            Segmenter: new (
              locale?: string,
              opts?: object,
            ) => GraphemeSegmenter;
          }
        ).Segmenter
      : undefined;
  if (Segmenter) {
    try {
      graphemeSegmenter = new Segmenter(undefined, {
        granularity: "grapheme",
      });
    } catch {
      // Fall through to code-point splitting.
    }
  }
  return graphemeSegmenter;
};

// Within these common BMP ranges code units are whole graphemes, so a long run
// skips the segmenter. CRLF already stays together in the whitespace handling.
// Keep a character on each edge for Intl (e.g. the e in "cafe\u0301" belongs
// to the accent).
const SIMPLE_RUN_RE =
  /[\p{ASCII}\u00A0-\u02FF\u2010-\u2027\u3000-\u3029\u3041-\u3096\u30A0-\u30FF\u3400-\u9FFF\uAC00-\uD7A3\uFF01-\uFF60]{2,}/gu;

/** Split text into graphemes so emoji and combining marks animate as one unit. */
const animationCharacters = (text: string): Iterable<string> => {
  const segmenter = text.length < 2 ? null : getGraphemeSegmenter();
  if (!segmenter) return text;
  const result: string[] = [];
  const appendGraphemes = (start: number, end: number) => {
    for (const { segment } of segmenter.segment(text.slice(start, end))) {
      result.push(segment);
    }
  };
  let cursor = 0;
  for (const { 0: run, index } of text.matchAll(SIMPLE_RUN_RE)) {
    if (run.length === text.length) return text;
    // Keep short runs in the same segmenter call in emoji-heavy text.
    if (run.length < 8) continue;
    const from = index === 0 ? 0 : index + 1;
    const end = index + run.length;
    const to = end === text.length ? end : end - 1;
    if (cursor < from) appendGraphemes(cursor, from);
    for (let i = from; i < to; i++) result.push(text.charAt(i));
    cursor = to;
  }
  if (cursor < text.length) appendGraphemes(cursor, text.length);
  return result;
};

const splitByChar = (text: string): string[] => {
  const parts: string[] = [];
  let whitespaceBuffer = "";

  for (const char of animationCharacters(text)) {
    if (WHITESPACE_RE.test(char)) {
      if (
        parts.length > 0 &&
        !WHITESPACE_ONLY_RE.test(parts[parts.length - 1])
      ) {
        parts[parts.length - 1] += char;
      } else {
        whitespaceBuffer += char;
      }
    } else {
      if (whitespaceBuffer) {
        parts.push(whitespaceBuffer);
        whitespaceBuffer = "";
      }
      parts.push(char);
    }
  }

  if (whitespaceBuffer) {
    if (parts.length > 0) {
      parts[parts.length - 1] += whitespaceBuffer;
    } else {
      parts.push(whitespaceBuffer);
    }
  }

  return parts;
};

const makeSpan = (
  word: string,
  config: ResolvedAnimateConfig,
  delay: number,
  offset: number,
  duration: number,
  identity: string,
): Element => {
  const element: Element = {
    type: "element",
    tagName: "span",
    properties: {},
    children: [{ type: "text", value: word }],
  };
  stampAnimation(element, config, duration, delay, offset);
  element.properties["data-sd-key"] = identity;
  return element;
};

const isVoidAnimateElement = (node: Node): node is Element =>
  isElement(node) && VOID_ANIMATE_TAGS.has(node.tagName);

type ParentWithChildren = Node & { children: Array<Node> };

const collectTextAndVoid = (
  tree: Root,
): Array<{ node: Text | Element; ancestors: Node[] }> => {
  const found: Array<{ node: Text | Element; ancestors: Node[] }> = [];
  const walk = (nodes: Node[], ancestors: Node[]): void => {
    for (const node of nodes) {
      if (node.type === "text" || isVoidAnimateElement(node)) {
        found.push({ node: node as Text | Element, ancestors: [...ancestors] });
      }
      if (isElement(node)) {
        walk(node.children as Node[], [...ancestors, node]);
      }
    }
  };
  walk(tree.children as Node[], []);
  return found;
};

/** Preserve animation history by source origin, not flattened rendered order. */
export function createAnimatePlugin(
  options?: AnimateOptions & { timeline?: AnimateTimeline },
): AnimatePlugin {
  const config: ResolvedAnimateConfig = {
    session: ++nextAnimationSession,
    animation: options?.animation ?? "fadeIn",
    duration: options?.duration ?? 150,
    easing: options?.easing ?? "ease",
    sep: options?.sep ?? "word",
    stagger: options?.stagger ?? 40,
  };
  const timeline = options?.timeline;
  const state: AnimateRenderState = {
    committedCharCount: 0,
    lastRenderCharCount: 0,
    timingByIdentity: new Map(),
    settled: new Map(),
  };

  const rehypePlugin = (reuse?: unknown) => (tree: Root) => {
    const now = timeline?.now() ?? defaultNow();
    const reuseSettled = reuse === REUSE_SETTLED;
    const previousSettled = reuseSettled ? state.settled : undefined;
    const nextSettled = new Map<string, Array<Element | Text>>();
    // Same rendered and source origin and same text: same identities and,
    // once every unit has settled, byte-identical spans.
    const settledKey = (node: Text, offset: number) =>
      `${offset}|${node.position?.start.offset ?? ""}|${node.value}`;
    const entries = collectTextAndVoid(tree);
    // A text node may split or merge when reference links resolve or blocks
    // collapse into a document. Its start and local index are not independent
    // identity coordinates: use their sum so an unchanged source character
    // keeps its absolute birth/start/end schedule across those rewrites.
    // Positionless custom HAST uses rendered offsets as a fallback.
    const identityFor = (
      node: Text | Element,
      local: number,
      offset: number,
    ) =>
      node.position
        ? `source:${(node.position.start.offset ?? 0) + local}`
        : `rendered:${offset}`;
    // Both passes split the same text nodes; split each distinct string once.
    const splitCache = new Map<string, string[]>();
    const split = (value: string): string[] => {
      let parts = splitCache.get(value);
      if (!parts) {
        parts = config.sep === "char" ? splitByChar(value) : splitByWord(value);
        splitCache.set(value, parts);
      }
      return parts;
    };
    let renderedOffset = 0;
    let newCount = 0;
    for (const { node, ancestors } of entries) {
      if (hasSkipAncestor(ancestors)) continue;
      if (node.type !== "text") {
        if (!state.timingByIdentity.has(identityFor(node, 0, renderedOffset)))
          newCount++;
        renderedOffset++;
        continue;
      }
      if (previousSettled?.has(settledKey(node, renderedOffset))) {
        renderedOffset += node.value.length;
        continue;
      }
      const parts = split(node.value);
      let local = 0;
      for (const part of parts) {
        if (
          ancestors.length &&
          part.trim() &&
          !state.timingByIdentity.has(identityFor(node, local, renderedOffset))
        )
          newCount++;
        local += part.length;
        renderedOffset += part.length;
      }
    }
    const schedule = timeline
      ? timeline.take(newCount, config.stagger, now)
      : { baseDelay: 0, step: config.stagger };
    let newIndex = 0;
    const seedSettledPrefix = state.timingByIdentity.size === 0;
    const timingFor = (identity: string, offset: number) => {
      let timing = state.timingByIdentity.get(identity);
      if (!timing) {
        const settled = seedSettledPrefix && offset < state.committedCharCount;
        const startAt = settled
          ? now - config.duration
          : now + schedule.baseDelay + newIndex++ * schedule.step;
        timing = { bornAt: now, startAt, endAt: startAt + config.duration };
        state.timingByIdentity.set(identity, timing);
      }
      const settled = now >= timing.endAt;
      return {
        settled,
        duration: settled ? 0 : config.duration,
        delay: settled ? 0 : timing.startAt - now,
      };
    };

    const counter = { count: 0 };
    const replacements = new Map<
      ParentWithChildren,
      { members: Set<Node>; byNode: Map<Node, Array<Element | Text>> }
    >();

    for (const { node, ancestors } of entries) {
      if (node.type !== "text") {
        if (hasSkipAncestor(ancestors)) continue;
        const offset = counter.count++;
        const identity = identityFor(node, 0, offset);
        const timing = timingFor(identity, offset);
        stampAnimation(
          node as Element,
          config,
          timing.duration,
          timing.delay,
          offset,
        );
        (node as Element).properties["data-sd-key"] = identity;
        // A code block is a semantic host with async highlighting: a new
        // session must not remount it. Its wrapper restarts the fade itself
        // when this (unkeyed) session changes.
        if ((node as Element).tagName === "pre") {
          const properties = (node as Element).properties;
          properties["data-sd-fence-session"] =
            properties["data-sd-animation-session"];
          delete properties["data-sd-animation-session"];
        }
        continue;
      }
      const textNode = node as Text;
      const parent = ancestors[ancestors.length - 1] as
        ParentWithChildren | undefined;
      if (!parent || !("children" in parent)) {
        counter.count += textNode.value.length;
        continue;
      }
      if (hasSkipAncestor(ancestors)) {
        continue;
      }
      const text = textNode.value;
      if (!text.trim()) {
        counter.count += text.length;
        continue;
      }
      const parts = split(text);
      let pending = replacements.get(parent);
      if (!pending) {
        // Sets make the membership check O(1); the old indexOf + splice was
        // O(children) per text node, quadratic for long animated paragraphs.
        pending = { members: new Set(parent.children), byNode: new Map() };
        replacements.set(parent, pending);
      }
      if (!pending.members.has(textNode)) {
        counter.count += text.length;
        continue;
      }
      const liAncestor = findLiAncestor(ancestors);
      // List items stamp their marker from the first word on every pass.
      const key =
        reuseSettled && !liAncestor
          ? settledKey(textNode, counter.count)
          : undefined;
      const cached = key === undefined ? undefined : previousSettled!.get(key);
      if (cached) {
        counter.count += text.length;
        nextSettled.set(key!, cached);
        pending.byNode.set(textNode, cached);
        continue;
      }
      let allSettled = true;
      const needsMarker = Boolean(
        liAncestor && !liAncestor.properties?.["data-sd-animate-marker"],
      );
      let markerStamped = false;
      let local = 0;
      const replacement: Array<Element | Text> = parts.flatMap<Element | Text>(
        (part) => {
          const identity = identityFor(textNode, local, counter.count);
          local += part.length;
          const partStart = counter.count;
          counter.count += part.length;
          if (WHITESPACE_ONLY_RE.test(part)) {
            return [{ type: "text", value: part } as Text];
          }
          const { duration, delay, settled } = timingFor(identity, partStart);
          if (!settled) allSettled = false;
          if (liAncestor && needsMarker && !markerStamped) {
            stampMarker(liAncestor, duration, delay, config.easing, partStart);
            stampCheckbox(liAncestor, config, duration, delay, partStart);
            liAncestor.properties["data-sd-key"] = identity;
            const checkbox = findCheckbox(liAncestor);
            if (checkbox) checkbox.properties["data-sd-key"] = identity;
            markerStamped = true;
          }
          // Intentional correctness fix over upstream's glued whitespace: an
          // inline-block/pre-wrap transform host preserves edge/repeated spaces
          // and turns a soft newline into a zero-width break. Keep the visible
          // token transformable, but let whitespace participate in native inline
          // flow. Its opacity reveal still hides link underlines until the same
          // word starts; custom transform keyframes must not make spaces atomic.
          const visible = part.trimEnd();
          const spans = [
            makeSpan(visible, config, delay, partStart, duration, identity),
          ];
          if (visible.length < part.length) {
            const spaceOffset = partStart + visible.length;
            const space = makeSpan(
              part.slice(visible.length),
              { ...config, animation: "fadeIn" },
              delay,
              spaceOffset,
              duration,
              `${identityFor(textNode, local - part.length + visible.length, spaceOffset)}:space`,
            );
            delete space.properties["data-sd-animate"];
            space.properties["data-sd-animate-space"] = true;
            spans.push(space);
          }
          return spans;
        },
      );
      pending.byNode.set(textNode, replacement);
      if (key !== undefined && allSettled) nextSettled.set(key, replacement);
    }

    // Splice every text node's spans in one rebuild per parent.
    for (const [parent, { byNode }] of replacements) {
      if (!byNode.size) continue;
      const children: Node[] = [];
      for (const child of parent.children) {
        const replacement = byNode.get(child);
        if (replacement) {
          for (const item of replacement) children.push(item);
        } else children.push(child);
      }
      parent.children = children;
    }

    state.lastRenderCharCount = counter.count;
    if (reuseSettled) state.settled = nextSettled;
  };

  Object.defineProperty(rehypePlugin, "name", { value: "rehypeAnimate" });

  return {
    name: "animate",
    type: "animate",
    rehypePlugin,
    setPrevContentLength(length: number) {
      state.committedCharCount = length;
    },
    getLastRenderCharCount() {
      return state.lastRenderCharCount;
    },
    commit() {
      state.committedCharCount = state.lastRenderCharCount;
    },
  };
}

export const animate = createAnimatePlugin();
