/**
 * ChatGPT Chat Extractor
 * Extracts conversation data from ChatGPT (chat.openai.com / chatgpt.com) interface
 */

const ChatGPTExtractor = {
  /**
   * Main entry point - extracts conversation data from current page
   * @returns {Object} Conversation data with title, messages, export date, and warnings
   */
  async extract() {
    let container = this.findChatContainer();
    await this.autoScroll(container);
    container = this.findChatContainer();

    const hasHiddenContent = this.checkForHiddenContent(container);
    const messages = this.extractMessages(container);

    return {
      title: this.extractTitle(),
      messages,
      exportDate: new Date().toISOString(),
      hasHiddenContent,
      platform: 'chatgpt'
    };
  },

  /**
   * Scrolls the conversation to force lazy/virtualised turns to render before
   * extraction. ChatGPT virtualises long threads. Stops when message count +
   * scrollHeight are stable or a time budget elapses.
   * @param {HTMLElement} container
   */
  async autoScroll(container) {
    const scroller = this.findScrollable(container);
    if (!scroller) return;

    const sleep = ms => new Promise(r => setTimeout(r, ms));
    const countTurns = () => document.querySelectorAll('[data-message-author-role], [data-message-id]').length;

    const maxMs = 30000;
    const start = Date.now();
    let stable = 0;
    let lastCount = countTurns();
    let lastHeight = scroller.scrollHeight;

    while (Date.now() - start < maxMs && stable < 3) {
      scroller.scrollTop = 0;
      await sleep(400);
      scroller.scrollTop = scroller.scrollHeight;
      await sleep(400);
      const count = countTurns();
      const height = scroller.scrollHeight;
      if (count === lastCount && height === lastHeight) stable++;
      else stable = 0;
      lastCount = count;
      lastHeight = height;
    }
    scroller.scrollTop = scroller.scrollHeight;
    await sleep(150);
  },

  /**
   * Finds the nearest scrollable ancestor of the chat container.
   * @param {HTMLElement} container
   * @returns {HTMLElement|null}
   */
  findScrollable(container) {
    let el = container;
    while (el && el !== document.body) {
      const style = getComputedStyle(el);
      if (/(auto|scroll)/.test(style.overflowY) && el.scrollHeight > el.clientHeight + 20) return el;
      el = el.parentElement;
    }
    return document.scrollingElement || document.documentElement;
  },

  /**
   * Checks if there are "Continue generating" or similar buttons indicating truncated content
   * @param {HTMLElement} container
   * @returns {boolean}
   */
  checkForHiddenContent(container) {
    if (!container) return false;

    const buttons = container.querySelectorAll('button');
    for (const button of buttons) {
      const text = button.textContent?.trim().toLowerCase();
      if (text === 'continue generating' || text === 'show more') {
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
    // ChatGPT uses various selectors for the main conversation area
    const selectors = [
      '[data-testid="conversation-turn-list"]',
      'main div[class*="react-scroll-to-bottom"]',
      'main div[class*="flex-col"][class*="items-center"]',
      'div[class*="flex-1"][class*="overflow"]',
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
    // Check for message elements using various ChatGPT selectors
    const messageSelectors = [
      '[data-message-author-role]',
      '[data-message-id]',
      'div[class*="agent-turn"]',
      'div[class*="user-turn"]'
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

    // Try multiple extraction strategies
    let extracted = this.extractByDataAttribute(container);

    if (extracted.length === 0) {
      extracted = this.extractByTurnStructure(container);
    }

    if (extracted.length === 0) {
      extracted = this.extractByGroupStructure(container);
    }

    return extracted;
  },

  /**
   * Extract messages using data-message-author-role attribute
   * @param {HTMLElement} container
   * @returns {Array}
   */
  extractByDataAttribute(container) {
    const messages = [];
    const messageElements = container.querySelectorAll('[data-message-author-role]');

    messageElements.forEach(element => {
      const role = element.getAttribute('data-message-author-role');
      if (role === 'user' || role === 'assistant') {
        const contentEl = element.querySelector('.markdown, .prose, [class*="markdown"]') || element;
        const text = this.extractFormattedText(contentEl);

        if (text && text.length > 5) {
          messages.push({
            role: role === 'user' ? 'user' : 'assistant',
            content: text,
            timestamp: new Date().toISOString()
          });
        }
      }
    });

    return messages;
  },

  /**
   * Extract messages by turn structure (agent-turn / user-turn classes)
   * @param {HTMLElement} container
   * @returns {Array}
   */
  extractByTurnStructure(container) {
    const messages = [];

    // Look for conversation turns
    const turns = container.querySelectorAll('[class*="group"][class*="text-token"]');

    turns.forEach(turn => {
      const isUser = turn.querySelector('[data-message-author-role="user"]') !== null ||
                     turn.classList.toString().includes('user');
      const isAssistant = turn.querySelector('[data-message-author-role="assistant"]') !== null ||
                          turn.classList.toString().includes('agent');

      if (!isUser && !isAssistant) {
        // Try to determine by structure - user messages typically have different styling
        const hasAvatar = turn.querySelector('img[alt*="User"], img[class*="avatar"]');
        if (hasAvatar) {
          // Could be either, check content structure
        }
      }

      const contentEl = turn.querySelector('.markdown, .prose, [class*="markdown"]') || turn;
      const text = this.extractFormattedText(contentEl);

      if (text && text.length > 5) {
        messages.push({
          role: isUser ? 'user' : 'assistant',
          content: text,
          timestamp: new Date().toISOString()
        });
      }
    });

    return messages;
  },

  /**
   * Extract messages by group structure
   * @param {HTMLElement} container
   * @returns {Array}
   */
  extractByGroupStructure(container) {
    const messages = [];

    // Find all message groups/blocks
    const groups = container.querySelectorAll('[class*="group"]');
    const processed = new Set();

    groups.forEach(group => {
      // Skip if already processed or is a child of processed element
      if (processed.has(group)) return;

      // Check for role indicators
      const roleAttr = group.querySelector('[data-message-author-role]');
      let role = roleAttr?.getAttribute('data-message-author-role');

      if (!role) {
        // Infer from class names or structure
        const classList = group.className || '';
        if (classList.includes('user') || group.querySelector('[class*="user"]')) {
          role = 'user';
        } else if (classList.includes('assistant') || classList.includes('agent')) {
          role = 'assistant';
        }
      }

      if (role === 'user' || role === 'assistant') {
        const contentEl = group.querySelector('.markdown, .prose, [class*="markdown"]') || group;
        const text = this.extractFormattedText(contentEl);

        if (text && text.length > 5 && !this.isDuplicate(messages, text)) {
          processed.add(group);
          messages.push({
            role: role,
            content: text,
            timestamp: new Date().toISOString()
          });
        }
      }
    });

    return messages;
  },

  /**
   * Check if message is duplicate
   * @param {Array} messages
   * @param {string} text
   * @returns {boolean}
   */
  isDuplicate(messages, text) {
    return messages.some(m => m.content === text);
  },

  /**
   * Extracts text content, handling syntax-highlighted spans
   * @param {HTMLElement} element
   * @returns {string}
   */
  getCleanText(element) {
    return element.textContent || '';
  },

  /**
   * Strips a leading UI role label ("You said:", "ChatGPT said:", "Assistant:")
   * that some DOM structures include as visible/screen-reader text. Only removes
   * it when it's the very first thing — never touches real content.
   * @param {string} text
   * @returns {string}
   */
  stripRoleLabel(text) {
    return text.replace(
      /^\s*(you said|chatgpt said|assistant said|assistant|chatgpt)\s*[:：]?\s+/i,
      ''
    );
  },

  /**
   * Collapses spaces / trims lines EXCEPT inside fenced code blocks, preserving
   * code indentation.
   * @param {string} text
   * @returns {string}
   */
  normalizeLinesPreservingCode(text) {
    let inCode = false;
    return text.split('\n').map(line => {
      if (/^\s*```/.test(line)) {
        inCode = !inCode;
        return line.trim();
      }
      if (inCode) return line.replace(/\s+$/, '');
      return line.replace(/  +/g, ' ').trim();
    }).join('\n');
  },

  /**
   * Extracts formatted text preserving code blocks, lists, and tables
   * @param {HTMLElement} element
   * @returns {string}
   */
  /**
   * Replaces media (images, charts, video embeds) in the clone with text tokens
   * the PDF renderer understands. See gemini-extractor for the token format.
   * @param {HTMLElement} clone
   * @param {Array<string|null>} canvasData
   */
  captureMedia(clone, canvasData) {
    const ytId = (url) => {
      const m = url.match(/(?:youtube\.com\/(?:watch\?v=|embed\/)|youtu\.be\/)([\w-]{11})/);
      return m ? m[1] : null;
    };
    clone.querySelectorAll('iframe[src*="youtube"], iframe[src*="youtu.be"]').forEach(f => {
      const src = f.getAttribute('src') || '';
      const id = ytId(src);
      const watch = id ? `https://www.youtube.com/watch?v=${id}` : src;
      const title = (f.getAttribute('title') || 'YouTube video').trim();
      const thumb = id ? `https://img.youtube.com/vi/${id}/hqdefault.jpg` : '';
      f.replaceWith(document.createTextNode(`\n[[VIDEO:${watch}|${title}|${thumb}]]\n`));
    });
    Array.from(clone.querySelectorAll('canvas')).forEach((c, i) => {
      const data = canvasData[i];
      c.replaceWith(document.createTextNode(data ? `\n[[IMG:${data}|Chart]]\n` : '\n[Chart or diagram]\n'));
    });
    clone.querySelectorAll('img').forEach(img => {
      const src = (img.getAttribute('src') || '').trim();
      const alt = (img.getAttribute('alt') || 'Image').trim().replace(/[|\]]/g, ' ');
      if (!src) { img.remove(); return; }
      const w = parseInt(img.getAttribute('width')) || img.naturalWidth || 0;
      if (w && w < 24) { img.remove(); return; }
      if (src.startsWith('data:image/') || /^https?:/i.test(src)) {
        img.replaceWith(document.createTextNode(`\n[[IMG:${src}|${alt}]]\n`));
      } else {
        img.remove();
      }
    });
  },

  extractFormattedText(element) {
    // Snapshot live canvas pixels before cloning (clones lose them).
    const liveCanvases = Array.from(element.querySelectorAll('canvas'));
    const canvasData = liveCanvases.map(c => {
      try { if (c.width > 4 && c.height > 4) return c.toDataURL('image/png'); } catch (e) {}
      return null;
    });

    const clone = element.cloneNode(true);

    // Capture generated images (e.g. DALL·E), charts and video embeds.
    this.captureMedia(clone, canvasData);

    // Remove copy buttons and other UI elements
    clone.querySelectorAll('button, [class*="copy"], [class*="toolbar"]').forEach(el => el.remove());

    // Remove screen-reader-only labels like "You said:" / "ChatGPT said:" that
    // are UI chrome, not conversation content (users asked us not to inject
    // "You said" into their exported text — this is where it leaks in).
    // NOTE: only .sr-only — do NOT strip [aria-hidden] (KaTeX MathML uses it).
    clone.querySelectorAll('.sr-only, [class*="sr-only"]').forEach(el => el.remove());

    // Convert web-search citation pills into clean [n] markers + a Sources list.
    // Must run BEFORE the general <a> handler so citation links aren't turned
    // into normal [text](url) links.
    const sources = this.handleCitations(clone);

    // Preserve hyperlinks as markdown [text](url). Skip code, empty, and
    // javascript:/anchor links; collapse "[url](url)" to just the url.
    clone.querySelectorAll('a[href]').forEach(a => {
      if (a.closest('pre')) return;
      const href = (a.getAttribute('href') || '').trim();
      const label = (a.textContent || '').trim();
      if (!href || !label) return;
      if (/^javascript:/i.test(href) || href.startsWith('#')) return;
      if (label === href) {
        a.replaceWith(document.createTextNode(href));
      } else {
        a.replaceWith(document.createTextNode(`[${label}](${href})`));
      }
    });

    // Handle KaTeX math equations - preserve raw LaTeX for PDF renderer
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
      // Try to get language from class
      const langClass = code?.className.match(/language-(\w+)/)?.[1] ||
                        pre.className.match(/language-(\w+)/)?.[1] || '';
      pre.replaceWith(document.createTextNode(`\n\`\`\`${langClass}\n${text}\n\`\`\`\n`));
    });

    // Handle tables - convert to markdown-style table format
    clone.querySelectorAll('table').forEach(table => {
      const rows = [];
      const headerRow = table.querySelector('thead tr');
      const bodyRows = table.querySelectorAll('tbody tr');

      // Extract header
      if (headerRow) {
        const headers = Array.from(headerRow.querySelectorAll('th, td'))
          .map(cell => this.getCleanText(cell).trim());
        rows.push('| ' + headers.join(' | ') + ' |');
        rows.push('| ' + headers.map(() => '---').join(' | ') + ' |');
      }

      // Extract body rows
      bodyRows.forEach(row => {
        const cells = Array.from(row.querySelectorAll('td, th'))
          .map(cell => this.getCleanText(cell).trim());
        rows.push('| ' + cells.join(' | ') + ' |');
      });

      // If no thead, try to get all rows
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

    // Handle bold/strong text
    clone.querySelectorAll('b, strong').forEach(bold => {
      if (!bold.closest('pre')) {
        bold.replaceWith(document.createTextNode(`**${bold.textContent}**`));
      }
    });

    // Get final text
    let text = clone.textContent || '';

    // Normalize whitespace (but preserve code-block indentation)
    text = this.normalizeLinesPreservingCode(text);
    text = text.replace(/\n{3,}/g, '\n\n');
    text = this.stripRoleLabel(text);
    text = this.appendSources(text, sources);

    return text.trim();
  },

  /**
   * Converts web-search citation pills into inline [n] markers and returns an
   * ordered, de-duplicated list of {n, title, url} sources. Handles the common
   * ChatGPT patterns: <sup> citation groups, and inline <a> chips that link to
   * a source and whose visible text is short/numeric or carries a citation-ish
   * class or data attribute. Anything not recognised as a citation is left for
   * the normal link handler.
   * @param {HTMLElement} clone
   * @returns {Array<{n:number,title:string,url:string}>}
   */
  handleCitations(clone) {
    const sources = [];
    const urlToN = new Map();
    const refFor = (url, title) => {
      const key = url || title;
      if (urlToN.has(key)) return urlToN.get(key);
      const n = sources.length + 1;
      urlToN.set(key, n);
      sources.push({ n, title: (title || '').trim(), url: url || '' });
      return n;
    };

    // ChatGPT web-search citation pills are real <a href> chips containing a
    // favicon <img>, the source name, a "+N" count, AND a hidden duplicate copy
    // (opacity:0, for the hover animation). Left alone they produced garbled
    // output: "[Image: Image]" (favicon), the favicon URL on its own line, and
    // the whole thing doubled. Convert each pill to ONE clean inline link:
    //   [SourceName +N](real-url)   — favicon + duplicate dropped.
    clone.querySelectorAll('a[href]').forEach(a => {
      if (a.closest('pre')) return;
      const favicon = a.querySelector('img[src*="s2/favicons"], img[src*="favicon"]');
      const nameEl = a.querySelector('span.truncate, span[class*="truncate"]');
      if (!favicon && !nameEl) return; // not a pill
      const href = (a.getAttribute('href') || '').trim();
      if (!/^https?:/i.test(href)) { return; }
      // Source name: first truncate span (there are 2 — visible + hidden dup).
      let name = (nameEl?.textContent || '').trim();
      // "+N" more-count, if present.
      let plus = '';
      a.querySelectorAll('span').forEach(s => {
        const t = (s.textContent || '').trim();
        if (/^\+\d+$/.test(t) && !plus) plus = ' ' + t;
      });
      if (!name) name = 'source';
      const clean = href.replace(/[?&]utm_source=chatgpt\.com/i, '').replace(/\?$/, '');
      a.replaceWith(document.createTextNode(`[${name}${plus}](${clean})`));
    });

    const isCitationAnchor = (a) => {
      const cls = (a.className || '').toString().toLowerCase();
      if (/citation|reference|source|footnote|cite/.test(cls)) return true;
      if (a.hasAttribute('data-citation') || a.hasAttribute('data-source')) return true;
      // Small chip: short/numeric visible text that links out to a real page.
      const t = (a.textContent || '').trim();
      const href = (a.getAttribute('href') || '');
      const external = /^https?:/i.test(href);
      if (external && (/^\d{1,3}$/.test(t) || (t.length <= 24 && a.closest('sup')))) return true;
      return false;
    };

    // <sup> citation groups (may contain one or more anchors).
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

    // Standalone citation anchors elsewhere in the flow.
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
   * Appends a "Sources" section listing the citation URLs, if any were found.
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
   * Extracts conversation title
   * @returns {string}
   */
  extractTitle() {
    // Use document.title first (shows in browser tab)
    const pageTitle = document.title?.trim();
    if (pageTitle && pageTitle !== 'ChatGPT' && !pageTitle.startsWith('ChatGPT')) {
      return pageTitle;
    }

    // Fallback selectors
    const selectors = [
      'h1',
      '[data-testid="conversation-title"]',
      'nav a[class*="active"]',
      'nav li[class*="active"]'
    ];

    for (const selector of selectors) {
      const element = document.querySelector(selector);
      let text = element?.textContent?.trim();

      // Skip generic titles
      if (text && text !== 'ChatGPT' && text !== 'New chat' && text.length > 2) {
        return text;
      }
    }

    return 'ChatGPT Conversation';
  }
};

// Message listener for popup communication
browser.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === 'extractConversation') {
    ChatGPTExtractor.extract()
      .then(data => sendResponse({ success: true, data }))
      .catch(error => {
        console.error('ChatGPT Extraction error:', error);
        sendResponse({ success: false, error: error.message });
      });
    return true;
  }
  return true;
});
