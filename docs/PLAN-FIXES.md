# Fix Plan — User-Reported Issues (v1.4.0)

Consolidated plan addressing all feedback from user emails and store reviews.
Each item lists: the complaint, root-cause verification, the fix, and how we test it.

---

## Severity ranking

| # | Issue | Reporters | Severity | Difficulty |
|---|-------|-----------|----------|------------|
| 1 | Text truncation / mid-word wrap / widowed letters / "peters out mid-sentence" | 4+ | **Critical** | Medium |
| 2 | Diacritics stripped (Polish/German/Czech/Turkish/Cyrillic...) | 2 | **Critical** | Medium |
| 3 | Tables degrade into fragmented text | 1 | High | Medium |
| 4 | "You said" text prefix in user blocks | 1 (Erik) | High | Low |
| 5 | Links not preserved (text only, no URL) | 1 (Erik) | High | Low |
| 6 | Gemini lazy-load: missing content unless scrolled | 1 (Erik) | High | Hard |
| 7 | Filename uses export date, not chat title | 1 (Erik) | Medium | Low |
| 8 | Images/charts/diagrams not captured (Gemini) | 1 (Erik) | Medium | Hard |
| 9 | YouTube embeds not captured (Gemini) | 1 (Erik) | Low | Medium |
| 10 | Box style not configurable (want b/w bordered) | 1 | Low | Low |
| 11 | Code formatting: indentation lost, ".o"→".0" | 1 | Medium | Low |

---

## Issue 1 — Truncation & mid-word wrapping (CRITICAL)

**Complaints:**
- "My inputs are getting truncated ... at different character lengths"
- "before headlines, before lists, before boxes, before new paragraphs, the last words and letters are always cut off"
- "breaks line mid-word rather than on white space"
- "widowed letters (e.g. 'p', 'dl a')"
- "paragraphs just peter out mid-sentence and mid-word"

**Root cause** — `renderTextPart()` in `pdf-exporter.js` (~L658-674):
```js
const textForMeasure = textForWrapping.replace(/[-]/g, 'W');
const measureLines = doc.splitTextToSize(textForMeasure, availableWidth);
const lines = [];
let srcIdx = 0;
measureLines.forEach(ml => {
  lines.push(textForWrapping.substring(srcIdx, srcIdx + ml.length));
  srcIdx += ml.length;
  while (srcIdx < textForWrapping.length && textForWrapping[srcIdx] === ' ') srcIdx++;
});
```
`splitTextToSize` **trims and collapses whitespace** at each wrap boundary, so the
joined length of `measureLines` is shorter than the source. Remapping by
`.length` makes `srcIdx` drift; every collapsed run drops that many characters
from the visible output — the truncation. The manual space-skip compounds it.
The bold re-marker (`remaining`) drifts the same way, garbling `**` spans.

**Fix:** Rewrite wrapping to be word-based and self-contained (do NOT rely on
`splitTextToSize` index-mapping):
1. Tokenise the line into words on whitespace (keeps words intact → breaks on
   spaces, never mid-word).
2. Measure each candidate line with a width function that:
   - uses `doc.getTextWidth()` for normal text (strip `**` first),
   - adds emoji advance width (`len * fontSize * 1.27 * 25.4/72`) per PUA char,
   so PUA chars never reach `getTextWidth` (which crashes on the custom font).
3. Greedily pack words until the next word would overflow `availableWidth`,
   then start a new line. A single word longer than the line is hard-broken by
   character as a last resort (prevents infinite loop / overflow).
4. Bold segmentation is applied **per output line** by re-parsing `**` on the
   already-wrapped text, so no cross-line index drift.

**Test:** Long paragraphs mixing bold, before headings/lists/code. Verify no
dropped words, wraps land on spaces, bold spans intact.

---

## Issue 2 — Diacritics / non-Latin stripped (CRITICAL)

**Complaints:** "środowisko" → "rodowisko"; German umlauts; Czech; Polish;
top user languages include ru, zh, ja, ko, ar, uk, tr, pl, cs, hr, hu...

**Root cause** — `normalizeText()` final filter (~L239-251) allows only
`code 32-126` and `160-255` (ASCII + Latin-1). Everything else → space.
Latin-1 excludes Polish ł/ś/ż/ń, Czech č/ř/ž, Turkish ğ/ş/ı, Vietnamese, all
Cyrillic/Greek/CJK/Arabic. Also jsPDF's built-in Helvetica is Latin-1 only, so
even if we stopped stripping, glyphs wouldn't render.

**Fix:** Bundle a subsetted Unicode **text** font (like the emoji font approach):
- Build `lib/text-font.js` = base64 Noto Sans (regular + bold) covering
  Latin, Latin-Extended-A/B, Cyrillic, Greek, Turkish, Vietnamese, plus common
  punctuation. (CJK/Arabic are huge; document as a known follow-up — but keep
  the pipeline able to add them.)
- Register it in `initDocument()` as `NotoSans` normal + bold.
- Use `NotoSans` as the default body font instead of Helvetica.
- Relax `normalizeText()`: stop replacing chars the font can cover. Keep the
  ASCII-symbol substitutions (arrows etc.) only where the font lacks glyphs;
  otherwise pass through. Keep emoji PUA path unchanged.
- Width: `getTextWidth()` works on embedded TTF with proper metrics, so wrapping
  from Issue 1 keeps working.

**Test:** Multi-language pangram doc (see prompt below). Verify ś/ł, ä/ö/ü/ß,
č/ř, ğ/ş, Cyrillic, Greek all render.

---

## Issue 3 — Tables degrade

**Complaint:** "Table structures completely degraded, fragmented text with
misplaced quotes and disconnected headers."

**Root cause:** `renderTable()` truncates each cell to the first wrapped line
(`splitTextToSize(cell, colWidth-4)[0]`) — long cells lose content and wrap
badly. Also cells containing `|` or quotes from extraction can misalign.

**Fix:** Wrap cells to multiple lines, compute row height from tallest cell,
draw all lines. Escape/normalise pipe chars during extraction. Use the new
Unicode font so cell text renders.

**Test:** Table with long cells and diacritics.

---

## Issue 4 — "You said" prefix

**Complaint (Erik):** Don't start the question block with "You Said" — it alters
content and is confusing when shared.

**Root cause:** Not injected by us. ChatGPT (and sometimes others) include a
visually-hidden accessibility label like "You said:" inside the message DOM;
`textContent` captures it. Our own header already says "You", which Erik likes.

**Fix:** Strip leading `You said:` / `ChatGPT said:` / `Assistant:` type labels
in each extractor's `extractFormattedText` / message extraction. Do NOT touch
any other content (Erik: "please don't alter the content").

**Test:** ChatGPT export — user block starts with the actual first word.

---

## Issue 5 — Links not preserved

**Complaint (Erik):** Links copied as text only; wants at least the URL shown,
ideally a real PDF hyperlink.

**Fix (extraction):** In all three `extractFormattedText`, convert `<a href>` to
markdown `[text](url)` before `textContent` (skip when href === text, and skip
javascript:/empty hrefs).
**Fix (render):** In `renderTextPart`, detect `[text](url)`; draw `text`
underlined in link-blue and register a real clickable link rect via
`doc.link(x, y, w, h, { url })`. Width math reuses Issue-1 wrapping.

**Test:** Gemini/Claude answer containing links.

---

## Issue 6 — Gemini lazy-load scrolling (HARD)

**Complaint (Erik, dealbreaker):** Gemini only renders part of the chat; must
scroll to load more. Extension reads current DOM only → missing content.

**Fix (content script, before extraction):** Add an async `autoScroll()` that:
1. Finds the scroll container (`infinite-scroller.chat-history` / nearest
   scrollable ancestor).
2. Repeatedly scrolls to top (Gemini loads *older* messages upward) and to
   bottom, waiting for network/DOM settle, until `scrollHeight` and the
   `.conversation-container` count stop growing across N stable iterations
   (cap total time ~20-30s to avoid hangs).
3. Then run extraction.
Make `extract()` async; update the message listener + popup to await it.
Apply the same pattern to ChatGPT/Claude (both virtualise long chats too).

**Test:** A long Gemini chat that requires scrolling; verify all turns present.

---

## Issue 7 — Filename

**Complaint (Erik):** Export date on filename not useful; use the chat title
(Gemini sets the browser tab title per chat); strip invalid characters.

**Fix:** `generateFilename()` — drop the date. `platform_<sanitized-title>.pdf`.
Preserve spaces→`_`, strip `<>:"/\|?*` and control chars, collapse repeats,
trim, cap length. `conflictAction: 'uniquify'` already handles collisions.
Title extraction already prefers `document.title`.

**Test:** Export named chat; check filename.

---

## Issue 8 — Images/charts (Gemini) (HARD)

**Complaint (Erik):** Charts, diagrams, generated images not captured.

**Fix:** In gemini extractor, collect `<img>` (and rendered chart `<canvas>` /
inline `<svg>`) inside the response. For `<img>` with http(s) src, emit a
placeholder token `[[IMG:<src>]]`; the popup fetches it (host perms) → dataURL →
`doc.addImage`. For canvas/svg, serialise in-page to dataURL during extraction
and pass inline. Scale to content width, page-break aware.
Requires host permissions for image hosts (`googleusercontent.com` etc.) —
add to manifest.

**Test:** Gemini chat with a generated image / chart.

> Larger scope; land after 1-7 are verified. Behind graceful fallback (show
> `[image]` note if fetch fails) so it never breaks a text export.

---

## Issue 9 — YouTube embeds (Gemini)

**Complaint (Erik):** Embedded YouTube videos — at least capture link, ideally
thumbnail.

**Fix:** Detect youtube embeds/watch links → emit `[Video: <title>](url)` and
optionally fetch `img.youtube.com/vi/<id>/hqdefault.jpg` thumbnail via the
Issue-8 image path.

**Test:** Gemini answer with a YouTube embed.

---

## Issue 10 — Configurable box style

**Complaint:** For printouts, prefer black/white bordered boxes over filled
color for code/callout boxes.

**Fix:** Add setting `boxStyle: 'filled' | 'outline'`. In `renderCodeBlock` (and
message header optionally) honour it: outline = white fill + black border +
black text. Add a toggle in settings UI + default `filled`.

**Test:** Toggle setting, re-export, compare code block styling.

---

## Issue 11 — Code block fidelity

**Complaints:** Lost indentation; ".o" rendered as ".0"; garbled.

**Root cause:** `normalizeText()` is applied to code too, and its whitespace/
symbol substitutions + `  +`→` ` collapse mangle code. Leading indentation is
trimmed by the extractor's per-line `.trim()`.

**Fix:**
- Extractors: do NOT trim individual lines inside code blocks (preserve
  indentation). Only trim trailing whitespace.
- Renderer: use a code-safe normaliser (strip only truly unrenderable control
  chars; keep spaces, do not collapse runs, do not do symbol substitutions).
- The ".o"→".0" is almost certainly a wrapping/dropping artifact of Issue 1;
  re-verify after Issue 1 + code-safe path.

**Test:** Export a code block with indentation and `.o` in it.

---

## Sources / citation links — PLANNED FUTURE FEATURE (deferred)

**Status: deferred, not in v1.4.0.** Capturing web-search *source links* as a
clean "## Sources" section is a future enhancement, currently disabled.

Why deferred:
- **Claude** "Searched the web" widgets DO expose real result `<a href>` links
  (after auto-expanding the accordion), so Claude can produce a working Sources
  list. This part works and is kept.
- **Gemini** citation pills are `<button aria-haspopup="dialog">` with **no
  href** — the real URLs render only in a hover popup that Angular portals to
  `<body>` on mouseenter and removes on leave. At export time there is no link
  to capture. Naive detection also mis-read inline "YouTube"/"Scribd"
  attribution labels as citations and *fabricated* a Sources section that isn't
  on the page. So for Gemini we now synthesise **no** Sources section at all
  (mirrors the page); citation pills are stripped as chrome.
- **ChatGPT** citations are anchor-based and handled by the generic detector.

To implement properly later (get real Gemini links):
1. During extraction, for each citation `<button aria-haspopup="dialog">`,
   dispatch a synthetic hover/click, wait for the CDK overlay dialog
   (`.cdk-overlay-container .cdk-overlay-pane`) to mount at end of `<body>`,
   read its `<a href>` source links, then close it.
2. Merge those URLs into the (already-built) `refFor`/sources collector by
   source name, so inline `[n]` markers become clickable.
3. Risks to handle: timing/flakiness, popup markup changes, export slowdown,
   visible UI flicker. Needs the real overlay DOM to build reliably.

The plumbing is retained but dormant: `handleCitations()` / `appendSources()` in
`gemini-extractor.js` (not called), and the title/URL-merging `refFor`. See also
memory `claude-search-citations` and `gemini-youtube-widget`.

## Visible auto-scroll during export — v1.5.0 polish (deferred)

**Status: deferred to a future version.** During export the content script
scrolls the live page to force lazy/virtualised messages to render, which the
user can see (Claude & ChatGPT especially). Functionally correct, just not
pretty. Planned improvements (see options discussed):
- Save `scrollTop` before the scan and restore it after (snap back to where the
  user was).
- Use instant jumps + shorter settle waits so it's a couple of flashes, not a
  slow crawl; force `scroll-behavior: auto`.
- Optional: a temporary "Preparing export…" overlay to mask the movement
  (content-script DOM injection; must clean up reliably).
Cannot be made fully invisible — the page only mounts messages as they enter the
viewport, so some repaint is unavoidable.

## Rollout order
1. **Issue 1** (truncation) — biggest win, self-contained. Verify live first.
2. **Issue 2** (Unicode font) — build pipeline + register + relax normalise.
3. **Issues 4, 5, 7, 11** — small extractor/renderer fixes.
4. **Issue 3, 10** — table wrapping, box style.
5. **Issue 6** (scrolling) — content-script async autoscroll.
6. **Issues 8, 9** — images/video (largest, behind fallback).

Bump manifest to 1.4.0, update CHANGELOG.

## Test prompts
Maintained in `docs/TEST-PROMPTS.md` — paste into the live UI, then export.
</content>
</invoke>
