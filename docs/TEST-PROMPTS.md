# Final Test Prompt (v1.4.0)

ONE prompt, run on all three: **ChatGPT, Claude, Gemini**. Enable **web search**
in each before sending (so citations are exercised). For the video test on
Gemini, run the extra video prompt at the bottom in a separate chat.

Paste everything between the lines:

---

I'm testing a PDF exporter. First, search the web about the history of the Unicode standard and cite your sources inline. Then produce a response containing ALL of the following, and make each paragraph genuinely long (4–5 full sentences) so line-wrapping is tested:

1. A long intro paragraph. Include the **bold** phrase **"no character should ever be dropped"** in the middle of a sentence, plus a few words in *italic*.

2. A markdown heading `## Language Pangrams`, then each of these on its own bullet, exactly as written:
- English: The quick brown fox jumps over the lazy dog.
- German: Zwölf Boxkämpfer jagen Viktor quer über den großen Sylter Deich — Größe, Weiß.
- Polish: Pchnąć w tę łódź jeża lub ośm skrzyń fig — źdźbło, środowisko.
- Czech: Příliš žluťoučký kůň úpěl ďábelské ódy.
- Turkish: Pijamalı hasta yağız şoföre çabucak güvendi — günaydın, İstanbul.
- French: Portez ce vieux whisky au juge blond qui fume — château.
- Spanish: El veloz murciélago hindú comía feliz — mañana, ñandú.
- Vietnamese: Tiếng Việt — Đường vô xứ Huế quanh quanh, non xanh nước biếc.
- Russian: Съешь же ещё этих мягких французских булок да выпей чаю — Привет мир.
- Greek: Ξεσκεπάζω την ψυχοφθόρα βδελυγμία — Ωμέγα, Αθήνα.

3. A paragraph (5+ sentences) on the history of the Unicode standard, with inline citations to your web sources.

4. A markdown heading `## Key Points` followed by 4 bullets, at least two long enough to wrap onto a second line.

5. A numbered list (1–3) of steps.

6. A nested list: 2 top-level bullets, each with 2 sub-bullets indented beneath it.

7. A clickable link to https://example.com described as "the example site", and a bare URL https://en.wikipedia.org/wiki/Unicode on its own line.

8. A fenced Python code block with indented lines (a function containing a nested if), a comment containing the tokens ".o" and ".0", and a string with a curly quote.

9. A markdown table with 3 columns (Feature, Status, Notes) and 3 rows, where the Notes column has long text that must wrap, and the Status column contains a ✅ or ⚠️ emoji.

10. A display LaTeX equation (the quadratic formula) and one inline equation like $E = mc^2$.

11. A short blockquote, and a horizontal rule (---) between two short paragraphs.

12. A closing paragraph with a few inline emoji: ✅ 🚀 📊 🧠 🔥.

---

## Extra (Gemini only, separate chat) — videos
> Search YouTube and embed 4–5 popular videos about the Unicode standard so I can watch them here.

And one more separate Gemini chat for the single-video case:
> Find and embed one single YouTube video that explains what Unicode is.

---

## Checklist (verify in each PDF)
- [ ] No truncation; every line wraps on spaces, never mid-word.
- [ ] All pangrams render correctly (ł ś ż, ö ü ß, č ř ě, ş ğ ı İ, ç é, ã ñ, Đ ế, Cyrillic, Greek). No boxes/`?`.
- [ ] **Bold** and *italic* both apply and are complete.
- [ ] Headings, bullets, **nested** bullets, numbered list all correct.
- [ ] Blockquote + horizontal rule render.
- [ ] "the example site" is a clickable blue link; bare Wikipedia URL present.
- [ ] Code block keeps indentation; `.o` and `.0` distinct; curly quote intact.
- [ ] Table: 3 rows, grid drawn, Notes wraps, ✅/⚠️ show in Status.
- [ ] Quadratic formula renders as an equation; inline E=mc² renders.
- [ ] Emoji ✅ 🚀 📊 🧠 🔥 appear.
- [ ] User block does NOT start with "You said".
- [ ] Filename is based on the chat title (Claude/Gemini) — no export date.
- [ ] **Citations**: on Claude, real web sources appear as a "## Sources" list.
      On Gemini, NO fabricated Sources section. On ChatGPT, citation pills render
      as a clean inline "[Source +N](url)" link (no favicon junk, no duplicate).
- [ ] Gemini videos: clean Google-style cards (thumbnail + title + channel), no
      "Popular videos"/"Open in YouTube" junk, single video works too.

## Box style (do once, any platform)
Export the prompt twice — Settings → Appearance → Box style = **Filled**, then
**Outline** — and confirm headers/code render as white bordered boxes in outline.
