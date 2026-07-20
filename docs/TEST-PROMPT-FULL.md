# Full Combined Test Prompt (v1.4.0)

Copy the block between the lines into the live chat UI. It combines:
- Multi-language **pangrams** (like the English "brown fox") for the top user
  languages — exercises every accented letter, Cyrillic, and Greek at once.
- Web-search **citation pills** (ask the AI to actually search so it inserts
  numbered source chips).
- All prior formatting: long wrapping paragraphs, bold, headings, lists, a
  clickable link + bare URL, an indented code block with `.o`/`.0`, a wrapping
  table, a LaTeX equation, and inline emoji.

> **Best on ChatGPT or Gemini** (they do live web search → citation pills).
> On Claude, turn on web search / research so it cites sources too.

---

PASTE THIS:

I'm testing a PDF exporter and want a response that exercises many features at once. Please follow this structure EXACTLY, and make each paragraph genuinely long (4–5 full sentences) so line-wrapping is tested.

1. A long intro paragraph (5+ sentences) on why faithful text export matters. Include the **bold** phrase **"no character should ever be dropped"** mid-sentence.

2. A "language pangrams" section. Add the markdown heading `## Language Pangrams`, then list each of these on its own bullet, exactly as written, so every accented letter renders:
- English: The quick brown fox jumps over the lazy dog.
- German: Zwölf Boxkämpfer jagen Viktor quer über den großen Sylter Deich — Größe, Weiß, schön.
- Polish: Pchnąć w tę łódź jeża lub ośm skrzyń fig — źdźbło, środowisko.
- Czech: Příliš žluťoučký kůň úpěl ďábelské ódy.
- Turkish: Pijamalı hasta yağız şoföre çabucak güvendi — günaydın, İstanbul.
- French: Portez ce vieux whisky au juge blond qui fume — château, élève.
- Spanish: El veloz murciélago hindú comía feliz cardillo y kiwi — mañana, ñandú.
- Portuguese: Luís argüía à Júlia que "brações, fé, chá, óxido, pôr" — coração.
- Italian: Ma la volpe, col suo balzo, ha raggiunto il quieto Fido — perché, città.
- Vietnamese: Tiếng Việt — Đường vô xứ Huế quanh quanh, non xanh nước biếc.
- Russian (Cyrillic): Съешь же ещё этих мягких французских булок да выпей чаю — Привет мир.
- Ukrainian (Cyrillic): Чуєш їх, доцю, га? Кумедна ж ти, знаєш?
- Greek: Ξεσκεπάζω την ψυχοφθόρα βδελυγμία — Ωμέγα, Αθήνα.

3. A markdown heading `## Key Points` followed by 4 bullets, at least two long enough to wrap onto a second line.

4. A numbered list (1–3) of steps.

5. Please DO A WEB SEARCH and cite at least three sources with inline citations, so the answer contains numbered reference chips/links. A short paragraph about the history of the Unicode standard, with those citations, is perfect.

6. A clickable link to https://example.com described as "the example site", and a bare URL https://en.wikipedia.org/wiki/Unicode on its own line.

7. A fenced Python code block with indented lines (a function with a nested if), a comment containing the tokens ".o" and ".0", and a string with a curly quote.

8. A markdown table with 3 columns (Feature, Status, Notes) and 3 rows, where the Notes column has long text that must wrap. Put a ✅ or ⚠️ emoji in the Status column.

9. One display LaTeX equation: the quadratic formula.

10. A closing paragraph with a few inline emoji (✅ 🚀 📊).

---

---

## Prompt B — MEDIA (run on Gemini; ChatGPT also works)

Claude can't generate images or embed YouTube, so media must be tested on
Gemini or ChatGPT. Run this in a fresh Gemini chat, then export.

> I'm testing a PDF exporter's media handling. Please do all of the following in
> one response:
> 1. Generate or display a simple image or chart (for example, a small bar chart
>    of three values, or any generated picture).
> 2. Embed a YouTube video that explains what Unicode is (show the actual video
>    or its link).
> 3. Add one short paragraph describing what you embedded.
> 4. Do a quick web search and cite two sources.

### Checklist for Prompt B
- [ ] The generated image / chart appears in the PDF (or a "[Image: …]" note +
      source URL if it couldn't be fetched — nothing silently lost).
- [ ] The YouTube video appears as "Video: <title>" with a clickable link and,
      if reachable, a thumbnail image.
- [ ] The web-search sources appear as a clean "## Sources" list.

---

## Checklist for the PDF (Prompt A)
- [ ] Every pangram renders with correct letters (ł ś ż ń, ö ü ß, č ř ě ď, ş ğ ı İ, ç é è, ã õ ç, Đ ế ệ, Cyrillic, Greek). No boxes/`?`.
- [ ] No truncation; wrapping breaks on spaces.
- [ ] **Bold** phrase intact.
- [ ] Headings, bullets, numbered list correct; long bullets wrap.
- [ ] **Citation pills / reference chips render sensibly** — either as `[1]`
      style markers with the source, or as footnote links, NOT as garbled
      inline junk or duplicated URLs. (This is the new thing we're testing.)
- [ ] "the example site" is a clickable blue link; bare Wikipedia URL present.
- [ ] Code block: indentation kept; `.o` and `.0` distinct; curly quote fine.
- [ ] Table: 3 rows, grid drawn, Notes wraps, Status emoji present.
- [ ] Quadratic formula renders as an equation.
- [ ] Closing emoji ✅ 🚀 📊 appear.
