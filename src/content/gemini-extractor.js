/**
 * Gemini Chat Extractor
 * Extracts conversation data from Google Gemini (gemini.google.com) interface
 */

const GeminiExtractor = {
  /**
   * Main entry point - extracts conversation data from current page
   * @returns {Object} Conversation data with title, messages, export date, and warnings
   */
  async extract() {
    const container = this.findChatContainer();
    // Gemini lazy-loads the conversation: only part is in the DOM until you
    // scroll. Force-load everything before extracting so nothing is missed.
    await this.autoScroll(container);

    const finalContainer = this.findChatContainer();
    const hasHiddenContent = this.checkForHiddenContent(finalContainer);
    const messages = this.extractMessages(finalContainer);

    return {
      title: this.extractTitle(),
      messages,
      exportDate: new Date().toISOString(),
      hasHiddenContent,
      platform: 'gemini'
    };
  },

  /**
   * Scrolls the chat container in both directions to force Gemini to render all
   * lazily-loaded turns. Gemini loads OLDER messages when scrolling up and more
   * as you scroll down. We repeatedly scroll to top, wait for growth to settle,
   * then to bottom, stopping when the message count and scrollHeight are stable
   * for several iterations or a time budget elapses.
   * @param {HTMLElement} container
   */
  async autoScroll(container) {
    const scroller = this.findScrollable(container);
    if (!scroller) return;

    const sleep = ms => new Promise(r => setTimeout(r, ms));
    const countTurns = () =>
      document.querySelectorAll('.conversation-container, user-query, model-response').length;

    const maxMs = 30000;             // hard cap so we never hang the popup
    const start = Date.now();
    let stable = 0;
    let lastCount = countTurns();
    let lastHeight = scroller.scrollHeight;

    // Scroll to the very top first to pull in the oldest messages.
    while (Date.now() - start < maxMs && stable < 3) {
      scroller.scrollTop = 0;                  // load older (upward)
      await sleep(450);
      scroller.scrollTop = scroller.scrollHeight; // load newer (downward)
      await sleep(450);

      const count = countTurns();
      const height = scroller.scrollHeight;
      if (count === lastCount && height === lastHeight) {
        stable++;
      } else {
        stable = 0;
      }
      lastCount = count;
      lastHeight = height;
    }

    // Leave the view scrolled to the bottom (where the user expects it).
    scroller.scrollTop = scroller.scrollHeight;
    await sleep(150);
  },

  /**
   * Finds the nearest scrollable element for the chat (the element whose
   * content actually overflows), falling back through Gemini's known scroller.
   * @param {HTMLElement} container
   * @returns {HTMLElement|null}
   */
  findScrollable(container) {
    const known = document.querySelector('infinite-scroller.chat-history, #chat-history, .chat-history');
    if (known && known.scrollHeight > known.clientHeight + 20) return known;

    // Walk up from the container to find an overflow-scrolling ancestor.
    let el = container;
    while (el && el !== document.body) {
      const style = getComputedStyle(el);
      const scrolls = /(auto|scroll)/.test(style.overflowY);
      if (scrolls && el.scrollHeight > el.clientHeight + 20) return el;
      el = el.parentElement;
    }
    // Fall back to the known scroller even if height check failed, else window.
    return known || document.scrollingElement || document.documentElement;
  },

  /**
   * Checks if there are collapsed/hidden content indicators
   * @param {HTMLElement} container
   * @returns {boolean}
   */
  checkForHiddenContent(container) {
    if (!container) return false;

    const buttons = container.querySelectorAll('button');
    for (const button of buttons) {
      const text = button.textContent?.trim().toLowerCase();
      if (text === 'show more' || text === 'continue generating') {
        return true;
      }
    }
    return false;
  },

  /**
   * Finds the main chat container
   * @returns {HTMLElement} The chat container element
   */
  findChatContainer() {
    const selectors = [
      '#chat-history',
      '.chat-history',
      'infinite-scroller.chat-history',
      '[data-test-id="chat-history-container"]',
      'main'
    ];

    for (const selector of selectors) {
      const container = document.querySelector(selector);
      if (container && this.hasMessages(container)) {
        return container;
      }
    }

    return document.body;
  },

  /**
   * Checks if container has chat messages
   * @param {HTMLElement} container
   * @returns {boolean}
   */
  hasMessages(container) {
    const messageSelectors = [
      '.conversation-container',
      'user-query',
      'model-response'
    ];

    for (const selector of messageSelectors) {
      if (container.querySelectorAll(selector).length > 0) {
        return true;
      }
    }
    return false;
  },

  /**
   * Extracts all messages from container
   * @param {HTMLElement} container
   * @returns {Array} Array of message objects
   */
  extractMessages(container) {
    const messages = [];

    const conversations = container.querySelectorAll('.conversation-container');

    conversations.forEach(conv => {
      const userQuery = conv.querySelector('user-query');
      if (userQuery) {
        const userText = this.extractUserMessage(userQuery);
        if (userText && userText.length > 0) {
          messages.push({
            role: 'user',
            content: userText,
            timestamp: new Date().toISOString()
          });
        }
      }

      const modelResponse = conv.querySelector('model-response');
      if (modelResponse) {
        const assistantText = this.extractAssistantMessage(modelResponse);
        if (assistantText && assistantText.length > 0) {
          messages.push({
            role: 'assistant',
            content: assistantText,
            timestamp: new Date().toISOString()
          });
        }
      }
    });

    return messages;
  },

  /**
   * Extracts user message text
   * @param {HTMLElement} userQuery
   * @returns {string}
   */
  extractUserMessage(userQuery) {
    const textEl = userQuery.querySelector('.query-text, .query-text-line');
    if (textEl) {
      return this.stripRoleLabel(textEl.textContent?.trim() || '');
    }

    const contentEl = userQuery.querySelector('user-query-content');
    if (contentEl) {
      return this.stripRoleLabel(contentEl.textContent?.trim() || '');
    }

    return '';
  },

  /**
   * Strips a leading UI role label ("You said", "Gemini said", with or without
   * a colon) that Gemini's accessibility markup prepends to message text.
   * @param {string} text
   * @returns {string}
   */
  stripRoleLabel(text) {
    return text.replace(/^\s*(you said|gemini said|assistant said|assistant)\s*[:：]?\s+/i, '');
  },

  /**
   * Extracts assistant message with formatting
   * @param {HTMLElement} modelResponse
   * @returns {string}
   */
  extractAssistantMessage(modelResponse) {
    const markdownEl = modelResponse.querySelector('.markdown.markdown-main-panel, .markdown');
    if (markdownEl) {
      return this.extractFormattedText(markdownEl);
    }

    const contentEl = modelResponse.querySelector('message-content');
    if (contentEl) {
      return this.extractFormattedText(contentEl);
    }

    return '';
  },

  /**
   * Extracts text content
   * @param {HTMLElement} element
   * @returns {string}
   */
  getCleanText(element) {
    return element.textContent || '';
  },

  /**
   * Extracts formatted text preserving code blocks, lists, and tables
   * @param {HTMLElement} element
   * @returns {string}
   */
  /**
   * Replaces media elements in the clone with text tokens the PDF renderer
   * understands. Charts/diagrams rendered to <canvas> or inline <svg> are
   * rasterised to data URLs; <img> keep their src (data: inline, http(s) as a
   * URL the popup can fetch); YouTube embeds become video tokens with a
   * thumbnail. Everything degrades gracefully to a text note.
   * @param {HTMLElement} clone
   * @param {Array<string|null>} canvasData - data URLs from the live canvases, by index
   */
  captureMedia(clone, canvasData) {
    const ytId = (url) => {
      const m = url.match(/(?:youtube\.com\/(?:watch\?v=|embed\/)|youtu\.be\/)([\w-]{11})/);
      return m ? m[1] : null;
    };

    // Track video IDs we've already emitted so the same video shown both in the
    // text list AND the carousel isn't duplicated.
    const seenVideoIds = new Set();
    const cleanTitle = (t) => (t || '')
      .replace(/opens in a new window/ig, '')
      .replace(/\s+/g, ' ')
      .replace(/[|\]]/g, ' ')
      .trim();

    // 1) Gemini YouTube widget. Real DOM (verified):
    //   <youtube-block>
    //     <attribution-container> … "YouTube / Popular videos" + "Open in YouTube" (header chrome)
    //     <single-video> (repeated)
    //       <iframe src="youtube.com/embed/<ID>">
    //       <div class="details"> <span class="title">…</span> <span class="channel-name">…</span>
    //                             <span class="description">…junk…</span> </div>
    // Turn each <single-video> into ONE clean [[VIDEO]] token (title from .title,
    // id from the iframe), then drop the header + any leftover so the channel /
    // description / "Opens in a new window" junk never leaks.
    clone.querySelectorAll('single-video').forEach(sv => {
      const iframe = sv.querySelector('iframe[src*="/embed/"], iframe[src*="youtube"], iframe[src*="youtu.be"]');
      const link = sv.querySelector('a[href*="watch?v="], a[href*="youtu.be/"], a[href*="list="]');
      const iframeSrc = iframe?.getAttribute('src') || '';
      const href = link?.getAttribute('href') || '';
      // Handle playlists (embed/videoseries?list=… or watch?…list=…) separately —
      // they have no single video id/thumbnail.
      const listMatch = (iframeSrc + ' ' + href).match(/[?&]list=([\w-]+)/);
      let id = ytId(iframeSrc) || ytId(href);
      if (id === 'videoseries') id = null;

      const title = cleanTitle(sv.querySelector('.title')?.textContent || '');
      const channel = cleanTitle(sv.querySelector('.channel-name')?.textContent || '');
      const desc = cleanTitle(sv.querySelector('.description')?.textContent || '');

      let watch, thumb, key;
      if (id) {
        watch = `https://www.youtube.com/watch?v=${id}`;
        thumb = `https://img.youtube.com/vi/${id}/hqdefault.jpg`;
        key = id;
      } else if (listMatch) {
        watch = `https://www.youtube.com/playlist?list=${listMatch[1]}`;
        thumb = ''; // playlists have no single thumbnail
        key = 'list:' + listMatch[1];
      } else {
        sv.remove(); return;
      }
      if (seenVideoIds.has(key)) { sv.remove(); return; }
      seenVideoIds.add(key);

      // Token: url | title | thumb | channel | description  (pipes stripped from fields)
      const safe = s => (s || '').replace(/[|\]]/g, ' ').trim();
      sv.replaceWith(document.createTextNode(
        `\n[[VIDEO:${watch}|${safe(title) || 'YouTube video'}|${thumb}|${safe(channel)}|${safe(desc)}]]\n`
      ));
    });

    // Remove ONLY the widget header chrome (logo, "YouTube", "Popular videos",
    // "Open in YouTube" button). Do NOT remove <attribution-container> or
    // <youtube-block> — the converted [[VIDEO]] tokens live INSIDE them, so
    // removing the wrapper would wipe the tokens (that was the bug).
    clone.querySelectorAll([
      '.tool-attribution-header-container',
      '.tool-attribution-header',
      '.tool-attribution-label',
      '.tool-attribution-title',
      '.tool-logo',
      'gem-button',
      'gem-icon-button'
    ].join(', ')).forEach(el => el.remove());
    // Remove the header's wrapper <a> (the one that held the logo/"Open in
    // YouTube" chrome) — identified by NOT containing a <single-video> and
    // having only chrome text. This kills the leftover "[Open in YouTube](url)".
    clone.querySelectorAll('attribution-container a.link, .tool-attribution a.link').forEach(a => {
      if (a.querySelector('single-video')) return;     // keep video-bearing anchors
      const t = a.textContent.replace(/\s+/g, ' ').trim();
      if (t === '' || /^open in youtube$/i.test(t) || /^youtube\b/i.test(t)) a.remove();
    });

    // Any standalone YouTube <iframe> not inside a single-video (rare) -> token.
    clone.querySelectorAll('iframe[src*="youtube"], iframe[src*="youtu.be"]').forEach(f => {
      const id = ytId(f.getAttribute('src') || '');
      if (id && seenVideoIds.has(id)) { f.remove(); return; }
      if (id) seenVideoIds.add(id);
      const watch = id ? `https://www.youtube.com/watch?v=${id}` : (f.getAttribute('src') || '');
      const thumb = id ? `https://img.youtube.com/vi/${id}/hqdefault.jpg` : '';
      f.replaceWith(document.createTextNode(`\n[[VIDEO:${watch}|YouTube video|${thumb}||]]\n`));
    });

    // 2) <canvas> charts -> [[IMG:dataurl|Chart]] matched to live snapshot by index.
    const cloneCanvases = Array.from(clone.querySelectorAll('canvas'));
    cloneCanvases.forEach((c, i) => {
      const data = canvasData[i];
      if (data) {
        c.replaceWith(document.createTextNode(`\n[[IMG:${data}|Chart]]\n`));
      } else {
        c.replaceWith(document.createTextNode('\n[Chart or diagram]\n'));
      }
    });

    // 3) Inline <svg> diagrams -> rasterise to data URL via serialization.
    clone.querySelectorAll('svg').forEach(svg => {
      // Skip tiny icons.
      const w = parseInt(svg.getAttribute('width')) || svg.clientWidth || 0;
      const h = parseInt(svg.getAttribute('height')) || svg.clientHeight || 0;
      if (w < 40 || h < 40) { svg.remove(); return; }
      try {
        const s = new XMLSerializer().serializeToString(svg);
        const dataUrl = 'data:image/svg+xml;base64,' + btoa(unescape(encodeURIComponent(s)));
        svg.replaceWith(document.createTextNode(`\n[[IMG:${dataUrl}|Diagram]]\n`));
      } catch (e) {
        svg.replaceWith(document.createTextNode('\n[Diagram]\n'));
      }
    });

    // 4) <img> -> keep data: inline; http(s) become a token the popup fetches.
    clone.querySelectorAll('img').forEach(img => {
      const src = (img.getAttribute('src') || '').trim();
      const alt = (img.getAttribute('alt') || 'Image').trim().replace(/[|\]]/g, ' ');
      if (!src) { img.remove(); return; }
      // Skip decorative brand logos (e.g. the big YouTube play-button header).
      if (/youtube|yt_logo|yt3\.|ytimg\.com\/.*logo|favicon|s2\/favicons/i.test(src)) {
        img.remove(); return;
      }
      // Skip tiny avatar/icon/favicon images.
      const w = parseInt(img.getAttribute('width')) || img.naturalWidth || 0;
      if (w && w < 24) { img.remove(); return; }
      if (src.startsWith('data:image/')) {
        img.replaceWith(document.createTextNode(`\n[[IMG:${src}|${alt}]]\n`));
      } else if (/^https?:/i.test(src)) {
        img.replaceWith(document.createTextNode(`\n[[IMG:${src}|${alt}]]\n`));
      } else {
        img.remove();
      }
    });
  },

  extractFormattedText(element) {
    // Snapshot live <canvas> pixels BEFORE cloning (clones lose canvas data).
    // Index them so we can match clone canvases back to their data URLs.
    const liveCanvases = Array.from(element.querySelectorAll('canvas'));
    const canvasData = liveCanvases.map(c => {
      try {
        if (c.width > 4 && c.height > 4) return c.toDataURL('image/png');
      } catch (e) { /* tainted canvas — skip */ }
      return null;
    });

    const clone = element.cloneNode(true);

    // --- Media capture: images, charts, generated pictures, YouTube embeds ---
    // Emit tokens the PDF renderer understands:
    //   [[IMG:<dataurl-or-httpurl>|<alt>]]  and  [[VIDEO:<url>|<title>]]
    this.captureMedia(clone, canvasData);

    // NOTE: Gemini shows no "Sources" list on the page, and its citation pills'
    // URLs live in an unreachable hover dialog — so we do NOT synthesise a
    // Sources section here (it only ever fabricated bogus entries). Citation
    // pills are removed as chrome below; inline attributions are left as text.

    // Remove UI elements (including Gemini's bulky source carousels/footnotes,
    // whose markup is too idiosyncratic to convert cleanly).
    clone.querySelectorAll([
      'button',
      '[class*="copy"]',
      '[class*="toolbar"]',
      'source-footnote',
      'sources-carousel-inline',
      'source-inline-chip',
      '.source-inline-chip-container',
      // Citation pills + their inline source labels — removed as chrome (no
      // Sources section is synthesised for Gemini).
      'button[aria-haspopup="dialog"]',
      '.source-label-container',
      '.source-title',
      'mat-icon',
      '.thoughts-container',
      'model-thoughts',
      '.avatar-gutter',
      'bard-avatar',
      '.table-footer',
      '.export-sheets-button'
    ].join(', ')).forEach(el => el.remove());

    // Preserve hyperlinks as markdown [text](url) so the PDF can show/link them.
    // Do this BEFORE other handlers consume the anchors. Skip anchors inside
    // code blocks and self-referential/empty/javascript links.
    clone.querySelectorAll('a[href]').forEach(a => {
      if (a.closest('pre')) return;
      const href = (a.getAttribute('href') || '').trim();
      const label = (a.textContent || '').trim();
      if (!href || !label) return;
      if (/^javascript:/i.test(href) || href.startsWith('#')) return;
      // Skip when the visible text already IS the url (avoid "[url](url)").
      if (label === href) {
        a.replaceWith(document.createTextNode(href));
      } else {
        a.replaceWith(document.createTextNode(`[${label}](${href})`));
      }
    });

    // Handle math blocks - Gemini uses data-math attribute on .math-block containers
    clone.querySelectorAll('.math-block[data-math]').forEach(mathBlock => {
      const latex = mathBlock.getAttribute('data-math').trim();
      if (latex) {
        mathBlock.replaceWith(document.createTextNode(`\n$$${latex}$$\n`));
      }
    });

    // Handle inline math - Gemini uses data-math on .math-inline containers
    clone.querySelectorAll('.math-inline[data-math]').forEach(mathInline => {
      const latex = mathInline.getAttribute('data-math').trim();
      if (latex) {
        mathInline.replaceWith(document.createTextNode(`$${latex}$`));
      }
    });

    // Handle KaTeX elements without data-math (fallback)
    clone.querySelectorAll('.katex').forEach(katex => {
      const annotation = katex.querySelector('annotation[encoding="application/x-tex"]');
      if (annotation) {
        const latex = annotation.textContent.trim();
        const isDisplay = katex.closest('.katex-display') !== null;
        const delimiter = isDisplay ? '$$' : '$';
        katex.replaceWith(document.createTextNode(`${delimiter}${latex}${delimiter}`));
      } else {
        const mathml = katex.querySelector('.katex-mathml');
        if (mathml) mathml.remove();
      }
    });

    // Handle code blocks
    clone.querySelectorAll('pre').forEach(pre => {
      const code = pre.querySelector('code');
      const text = code ? code.textContent : pre.textContent;
      const langClass = code?.className.match(/language-(\w+)/)?.[1] ||
                        pre.className.match(/language-(\w+)/)?.[1] || '';
      pre.replaceWith(document.createTextNode(`\n\`\`\`${langClass}\n${text}\n\`\`\`\n`));
    });

    // Handle tables
    clone.querySelectorAll('table').forEach(table => {
      const rows = [];
      const headerRow = table.querySelector('thead tr');
      const bodyRows = table.querySelectorAll('tbody tr');

      if (headerRow) {
        const headers = Array.from(headerRow.querySelectorAll('th, td'))
          .map(cell => this.getCleanText(cell).trim());
        rows.push('| ' + headers.join(' | ') + ' |');
        rows.push('| ' + headers.map(() => '---').join(' | ') + ' |');
      }

      bodyRows.forEach(row => {
        const cells = Array.from(row.querySelectorAll('td, th'))
          .map(cell => this.getCleanText(cell).trim());
        rows.push('| ' + cells.join(' | ') + ' |');
      });

      if (!headerRow && bodyRows.length === 0) {
        const allRows = table.querySelectorAll('tr');
        allRows.forEach((row, idx) => {
          const cells = Array.from(row.querySelectorAll('td, th'))
            .map(cell => this.getCleanText(cell).trim());
          rows.push('| ' + cells.join(' | ') + ' |');
          if (idx === 0) {
            rows.push('| ' + cells.map(() => '---').join(' | ') + ' |');
          }
        });
      }

      table.replaceWith(document.createTextNode('\n' + rows.join('\n') + '\n'));
    });

    // Handle unordered lists
    clone.querySelectorAll('ul').forEach(ul => {
      const items = Array.from(ul.querySelectorAll(':scope > li'))
        .map(li => `• ${this.getCleanText(li).trim()}`)
        .join('\n');
      ul.replaceWith(document.createTextNode(`\n${items}\n`));
    });

    // Handle ordered lists
    clone.querySelectorAll('ol').forEach(ol => {
      const items = Array.from(ol.querySelectorAll(':scope > li'))
        .map((li, i) => `${i + 1}. ${this.getCleanText(li).trim()}`)
        .join('\n');
      ol.replaceWith(document.createTextNode(`\n${items}\n`));
    });

    // Handle inline code
    clone.querySelectorAll('code').forEach(code => {
      if (!code.closest('pre')) {
        code.replaceWith(document.createTextNode(`\`${code.textContent}\``));
      }
    });

    // Handle horizontal rules
    clone.querySelectorAll('hr').forEach(hr => {
      hr.replaceWith(document.createTextNode('\n---\n'));
    });

    // Handle bold text
    clone.querySelectorAll('b, strong').forEach(bold => {
      bold.replaceWith(document.createTextNode(`**${bold.textContent}**`));
    });

    // Handle headers
    clone.querySelectorAll('h1, h2, h3, h4, h5, h6').forEach(header => {
      const level = parseInt(header.tagName[1]);
      const prefix = '#'.repeat(level) + ' ';
      header.replaceWith(document.createTextNode(`\n${prefix}${header.textContent}\n`));
    });

    let text = clone.textContent || '';

    text = this.normalizeLinesPreservingCode(text);

    // If we produced video cards, drop the redundant bulleted list of the same
    // youtube links (Gemini shows both; the cards already carry title+link).
    if (/\[\[VIDEO:/.test(text)) {
      text = text.split('\n').filter(line => {
        const l = line.trim();
        // Remove bullet/plain lines that are basically "Title - <youtube url>".
        if (/(youtube\.com\/(watch\?v=|playlist\?list=)|youtu\.be\/)/.test(l) &&
            !/\[\[VIDEO:/.test(l) && !/^\d+\.\s/.test(l) /* keep numbered Sources */) {
          return false;
        }
        return true;
      }).join('\n');
      // Drop a now-orphaned "Here are a few popular videos…" lead-in if the list
      // it introduced is gone (optional, keeps it tidy).
      text = text.replace(/^[ \t]*Here are a few popular videos[^\n]*\n+/im, '');
    }

    text = text.replace(/\n{3,}/g, '\n\n');
    text = this.stripRoleLabel(text);
    // NOTE: no appendSources() for Gemini — see the "Sources / citation links"
    // section in docs/PLAN-FIXES.md. handleCitations()/appendSources() below are
    // kept (unused) as the basis for that planned future feature.

    return text.trim();
  },

  /**
   * RESERVED FOR A FUTURE FEATURE (currently NOT called for Gemini).
   * Converts anchor/<sup>-based web-search citations to inline [n] markers +
   * a de-duplicated source list. See chatgpt-extractor for recognised patterns.
   * @param {HTMLElement} clone
   * @returns {Array<{n:number,title:string,url:string}>}
   */
  handleCitations(clone) {
    const sources = [];
    const byUrl = new Map();
    const byTitle = new Map();
    const norm = s => (s || '').trim().toLowerCase();
    // Registers/looks up a source. Dedupes by URL when available, and ALSO by
    // (lowercased) title — so a title-only citation pill ("Medium") merges with
    // the same-named source captured (with a URL) from the search widget, and
    // vice-versa. A later URL for a title-only entry backfills the link.
    const refFor = (url, title) => {
      url = (url || '').trim();
      title = (title || '').trim();
      const uKey = url;
      const tKey = norm(title);
      let entry = (uKey && byUrl.get(uKey)) || (tKey && byTitle.get(tKey)) || null;
      if (entry) {
        if (!entry.url && url) { entry.url = url; byUrl.set(uKey, entry); }
        if (!entry.title && title) entry.title = title;
        return entry.n;
      }
      entry = { n: sources.length + 1, title, url };
      sources.push(entry);
      if (uKey) byUrl.set(uKey, entry);
      if (tKey) byTitle.set(tKey, entry);
      return entry.n;
    };
    const isCitationAnchor = (a) => {
      const cls = (a.className || '').toString().toLowerCase();
      if (/citation|reference|source|footnote|cite/.test(cls)) return true;
      if (a.hasAttribute('data-citation') || a.hasAttribute('data-source')) return true;
      const t = (a.textContent || '').trim();
      const href = (a.getAttribute('href') || '');
      const external = /^https?:/i.test(href);
      if (external && (/^\d{1,3}$/.test(t) || (t.length <= 24 && a.closest('sup')))) return true;
      return false;
    };

    clone.querySelectorAll('sup').forEach(sup => {
      const anchors = Array.from(sup.querySelectorAll('a[href]'));
      if (anchors.length === 0) return;
      const markers = anchors.map(a => {
        const url = (a.getAttribute('href') || '').trim();
        const title = a.getAttribute('title') || a.textContent || '';
        return `[${refFor(url, title)}]`;
      });
      sup.replaceWith(document.createTextNode(markers.join('')));
    });

    // Gemini inline citation PILLS — ONLY the genuine web-search citation
    // pills that open a sources dialog. These are unambiguously identified by
    // BOTH aria-haspopup="dialog" AND an aria-label of the form "…citation
    // from <Source>…". We deliberately do NOT match `.source-label-container`,
    // `.source-inline-chip`, per-link "YouTube"/"Scribd" attribution labels, or
    // anything inside a video widget — those are inline attributions, not
    // citations, and matching them fabricated a bogus "Sources" section that
    // does not exist on the page.
    const pills = Array.from(clone.querySelectorAll('button[aria-haspopup="dialog"]'))
      .filter(b => /citation from/i.test(b.getAttribute('aria-label') || ''))
      .filter(b => !b.closest('youtube-block, single-video, attribution-container'));

    pills.forEach(pill => {
      const aria = pill.getAttribute('aria-label') || '';
      let name = pill.querySelector('.source-title')?.textContent?.trim() || '';
      if (!name) {
        const m = aria.match(/citation from ([^.]+?)(?:\.|$)/i);
        if (m) name = m[1].trim();
      }
      if (!name) { pill.remove(); return; }
      const n = refFor('', name);
      pill.replaceWith(document.createTextNode(`[${n}]`));
    });

    clone.querySelectorAll('a[href]').forEach(a => {
      if (a.closest('pre')) return;
      if (!isCitationAnchor(a)) return;
      const url = (a.getAttribute('href') || '').trim();
      const title = a.getAttribute('title') || a.textContent || '';
      a.replaceWith(document.createTextNode(`[${refFor(url, title)}]`));
    });

    return sources;
  },

  /**
   * Appends a "Sources" section listing citation URLs, if any.
   * @param {string} text
   * @param {Array<{n:number,title:string,url:string}>} sources
   * @returns {string}
   */
  appendSources(text, sources) {
    if (!sources || sources.length === 0) return text;
    const lines = sources.map(s => {
      // Make the URL a clickable markdown link; show the title as its label.
      const label = s.title && s.title !== s.url ? s.title : s.url;
      return s.url ? `${s.n}. [${label}](${s.url})` : `${s.n}. ${label}`;
    });
    return `${text}\n\n## Sources\n${lines.join('\n')}`;
  },

  /**
   * Collapses runs of spaces and trims each line EXCEPT inside fenced code
   * blocks (```), where leading indentation and internal spacing must be
   * preserved verbatim. Fixes lost code indentation.
   * @param {string} text
   * @returns {string}
   */
  normalizeLinesPreservingCode(text) {
    let inCode = false;
    return text.split('\n').map(line => {
      if (/^\s*```/.test(line)) {
        inCode = !inCode;
        return line.trim(); // the fence line itself
      }
      if (inCode) return line.replace(/\s+$/, ''); // keep indent, trim only trailing
      return line.replace(/  +/g, ' ').trim();
    }).join('\n');
  },

  /**
   * Extracts conversation title
   * @returns {string}
   */
  extractTitle() {
    const bad = (t) => !t || t.length < 2 ||
      /^(gemini|google gemini|conversation with gemini|new chat|untitled)$/i.test(t);

    // Best source: the SELECTED conversation in Gemini's sidebar. Its title is
    // the real chat name (document.title is the generic "Conversation with
    // Gemini"). Try the active/selected sidebar item first.
    const sidebarSelectors = [
      '.conversation.selected .conversation-title',
      '[data-test-id="conversation"].selected .conversation-title',
      '.conversation-items-container .selected .conversation-title',
      '.conversation.selected',
      '.selected .conversation-title'
    ];
    for (const sel of sidebarSelectors) {
      const el = document.querySelector(sel);
      const text = el?.textContent?.trim();
      if (!bad(text)) return text;
    }

    // Try any .conversation-title (first visible, non-generic).
    const conversationTitle = document.querySelector('.conversation-title');
    if (conversationTitle) {
      const text = conversationTitle.textContent?.trim();
      if (!bad(text)) return text;
    }

    const selectors = ['h1', '[data-test-id="conversation-title"]', 'title'];
    for (const selector of selectors) {
      const element = document.querySelector(selector);
      let text = element?.textContent?.trim();
      if (selector === 'title' && text) {
        text = text.replace(/ - Gemini$/, '').replace(/ - Google$/, '').trim();
      }
      if (!bad(text)) return text;
    }

    // Last resort for untitled chats: use the first user question as the title
    // (genuinely useful — better than a generic name). Strip any role label.
    const firstQuery = document.querySelector('.query-text-line, .query-text');
    if (firstQuery) {
      let text = this.stripRoleLabel(firstQuery.textContent?.trim() || '');
      if (text.length > 60) text = text.substring(0, 60).trim() + '...';
      if (text) return text;
    }

    return 'Gemini Conversation';
  }
};

// Message listener for popup communication
browser.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === 'extractConversation') {
    // extract() is async (it auto-scrolls to load lazy content). Return true to
    // keep the message channel open until the promise resolves.
    GeminiExtractor.extract()
      .then(data => sendResponse({ success: true, data }))
      .catch(error => {
        console.error('Gemini Extraction error:', error);
        sendResponse({ success: false, error: error.message });
      });
    return true;
  }
  return true;
});
