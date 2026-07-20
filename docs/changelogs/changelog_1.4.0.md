# Changelog 1.4.0 — 2026-07-13

Fixes every issue reported in user emails and store reviews.

## Critical fixes

### Text truncation & broken word-wrapping (most-reported bug)
The line-wrapping engine was rewritten from scratch. The old code re-mapped
jsPDF's `splitTextToSize` output back onto the source string by character
length; because `splitTextToSize` trims/collapses whitespace at each wrap point,
the index drifted and **silently dropped characters** — the truncation users saw
("peters out mid-sentence", "widowed letters", "last words cut off before
headings/lists/code blocks"). The new wrapper is word-based:
- Breaks **only on spaces**, never mid-word.
- Never drops characters.
- Bold spans that cross a wrap boundary stay bold (no stray `**`).
- Over-long tokens (e.g. URLs) hard-break as a last resort instead of
  overflowing the margin.

### Diacritics & non-Latin scripts (Polish, German, Czech, Cyrillic, Greek…)
jsPDF's built-in Helvetica is Latin-1 only, so `środowisko` became `rodowisko`,
German umlauts, Czech/Turkish/Vietnamese letters and all Cyrillic/Greek were
stripped. We now bundle a subsetted **DejaVu Sans** Unicode font (regular +
bold) covering Latin, Latin-Extended-A/B, Cyrillic, Greek and Vietnamese, and
stopped ASCII-fying users' punctuation. (CJK/Arabic are a known follow-up — they
need a much larger font.)

## New features

- **Hyperlinks preserved.** Links now export as real clickable PDF links, shown
  in link-blue and underlined. Extractors keep the URL (`[text](url)`).
- **Full-conversation capture (auto-scroll).** Before extracting, the extension
  scrolls the chat up and down to force lazy-loaded / virtualised turns to
  render (Gemini, ChatGPT, Claude). Fixes missing content in long chats.
- **Images, charts & diagrams.** `<canvas>` charts and inline `<svg>` diagrams
  are rasterised and embedded; `<img>` (including generated pictures) are
  embedded when reachable, else shown as a labelled note + source URL.
- **YouTube embeds.** Rendered as a titled, clickable link with a thumbnail.
- **Filename from the chat title.** No more export-date filenames — the file is
  named after the conversation title, sanitised for the filesystem, word
  boundaries preserved (`gemini_My_Chat_Title.pdf`).
- **Print-friendly box style.** New setting: code blocks / headers can render as
  white boxes with a border instead of filled colour.

## Other fixes

- **"You said:" removed.** Screen-reader role labels that leaked into user
  message text are stripped; your content is otherwise left unaltered.
- **Code fidelity.** Indentation is preserved (no per-line trimming inside code
  fences), tabs expand to spaces, and code is normalised with a code-safe path
  that never does symbol substitution (fixes the `.o`→`.0`-style mangling).
- **Tables.** Cells now wrap to multiple lines with per-row height and a full
  grid, instead of truncating each cell to one line. Emoji and bold inside
  cells now render. The Claude extractor gained a `<table>` handler (it had
  none — Claude tables used to come out as run-on text).
- **Web-search citations.** Citation pills / numbered source chips (from Claude
  research, ChatGPT search, Gemini) are converted to clean inline `[n]` markers
  plus a "Sources" section with clickable links, instead of leaking garbled
  text mid-sentence.
- **Claude code labels.** The language name in Claude's code header bar no
  longer leaks as a stray line before the code block.

## Under the hood
- `lib/text-font.js` — DejaVu Sans subset, built by `scripts/build-text-font.py`.
- New host permissions for image hosts (googleusercontent, ytimg, oaiusercontent
  etc.) so generated images/thumbnails can be embedded.
- Extraction is now asynchronous end-to-end (content script → popup).
