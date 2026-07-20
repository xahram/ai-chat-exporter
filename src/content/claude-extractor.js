/**
 * Claude Chat Extractor
 * Extracts conversation data from Claude.ai chat interface
 */

const ChatExtractor = {
  /**
   * Main entry point - extracts conversation data from current page
   * @returns {Object} Conversation data with title, messages, export date, and warnings
   */
  async extract() {
    let container = this.findChatContainer();
    await this.autoScroll(container);
    // Claude's "Searched the web" source lists are collapsed accordions whose
    // result links are only mounted into the DOM once expanded. Expand them on
    // the live page BEFORE extraction so the sources can be harvested.
    await this.expandSearchWidgets();
    container = this.findChatContainer();

    const hasHiddenContent = this.checkForHiddenContent(container);
    const messages = this.extractMessages(container);

    return {
      title: this.extractTitle(),
      messages,
      exportDate: new Date().toISOString(),
      hasHiddenContent
    };
  },

  /**
   * Scrolls the conversation to force any virtualised/lazy turns to render
   * before extraction. Claude keeps long chats virtualised; scrolling up then
   * down materialises all turns. Stops when message count + scrollHeight are
   * stable or a time budget elapses.
   * @param {HTMLElement} container
   */
  async autoScroll(container) {
    const scroller = this.findScrollable(container);
    if (!scroller) return;

    const sleep = ms => new Promise(r => setTimeout(r, ms));
    const countTurns = () => document.querySelectorAll('.font-claude-response-body, [class*="bg-bg-300"]').length;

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
   * Expands Claude's collapsed "Searched the web" accordions so their result
   * links get mounted into the DOM and can be harvested as Sources. React only
   * renders the link list on expand, so we click the toggle buttons (which are
   * collapsed by default in an exported/re-opened chat) and wait for the links
   * to appear. Best-effort and time-boxed; failures are non-fatal.
   */
  async expandSearchWidgets() {
    const sleep = ms => new Promise(r => setTimeout(r, ms));

    // Toggle buttons: a button whose label starts with "Searched", or any
    // aria-expanded="false" button sitting inside a search widget.
    const findToggles = () => {
      const out = [];
      document.querySelectorAll('button[aria-expanded]').forEach(btn => {
        const label = (btn.textContent || '').trim().toLowerCase();
        const inWidget = btn.closest('[data-find-omitted]');
        if (/^searched\b/.test(label) || (inWidget && label && !/result/.test(label))) {
          out.push(btn);
        }
      });
      // Fallback: explicit marker blocks even if the button text differs.
      document.querySelectorAll('[data-find-omitted] button[aria-expanded="false"]').forEach(b => {
        if (!out.includes(b)) out.push(b);
      });
      return out;
    };

    const toggles = findToggles();
    let clicked = 0;
    for (const btn of toggles) {
      if (btn.getAttribute('aria-expanded') === 'false') {
        try { btn.click(); clicked++; } catch (e) { /* ignore */ }
      }
    }
    if (clicked === 0) return;

    // Wait (time-boxed) for the result links to mount.
    const start = Date.now();
    while (Date.now() - start < 4000) {
      await sleep(250);
      const hasLinks = document.querySelector('[data-find-omitted] a[href][target="_blank"]');
      if (hasLinks) break;
    }
    await sleep(200);
  },

  /**
   * Checks if there are "Show more" buttons indicating truncated content
   * @param {HTMLElement} container
   * @returns {boolean}
   */
  checkForHiddenContent(container) {
    const buttons = container.querySelectorAll('button');
    for (const button of buttons) {
      const text = button.textContent?.trim().toLowerCase();
      if (text === 'show more') {
        return true;
      }
    }
    return false;
  },

  /**
   * Finds the main chat container, excluding sidebar
   * @returns {HTMLElement} The chat container element
   */
  findChatContainer() {
    const selectors = [
      'div.mx-auto.max-w-3xl.flex-col',
      'div[class*="max-w-3xl"][class*="mx-auto"][class*="flex-col"]',
      '[data-testid="conversation-turn-list"]',
      'main div[class*="max-w-3xl"]',
      'main div[class*="mx-auto"][class*="flex-col"]'
    ];

    for (const selector of selectors) {
      const containers = document.querySelectorAll(selector);
      for (const container of containers) {
        if (this.isValidChatContainer(container)) {
          return container;
        }
      }
    }

    return this.findContainerByContent() || document.body;
  },

  /**
   * Validates if container has Claude messages
   * @param {HTMLElement} container
   * @returns {boolean}
   */
  isValidChatContainer(container) {
    if (!container || container.offsetParent === null) return false;
    return container.querySelectorAll('.font-claude-response-body').length > 0;
  },

  /**
   * Fallback: find container by analyzing content
   * @returns {HTMLElement|null}
   */
  findContainerByContent() {
    const containers = document.querySelectorAll('div[class*="flex-col"]');
    let best = null;
    let maxMessages = 0;

    containers.forEach(container => {
      if (this.isInSidebar(container)) return;

      const count = container.querySelectorAll('.font-claude-response-body').length;
      if (count > maxMessages) {
        maxMessages = count;
        best = container;
      }
    });

    return maxMessages > 0 ? best : null;
  },

  /**
   * Checks if element is within sidebar
   * @param {HTMLElement} element
   * @returns {boolean}
   */
  isInSidebar(element) {
    const sidebarSelectors = [
      'nav', 'aside',
      '[class*="sidebar"]', '[class*="side-bar"]',
      '[class*="w-64"]', '[class*="w-72"]'
    ];
    return sidebarSelectors.some(sel => element.closest(sel));
  },

  /**
   * Extracts all messages from container
   * @param {HTMLElement} container
   * @returns {Array} Array of message objects
   */
  extractMessages(container) {
    const allMessages = [];

    this.extractClaudeMessages(container, allMessages);
    this.extractUserMessages(container, allMessages);

    // Sort by DOM position
    allMessages.sort((a, b) => {
      const pos = a.element.compareDocumentPosition(b.element);
      if (pos & Node.DOCUMENT_POSITION_FOLLOWING) return -1;
      if (pos & Node.DOCUMENT_POSITION_PRECEDING) return 1;
      return 0;
    });

    return allMessages.map(msg => ({
      role: msg.role,
      content: msg.text,
      timestamp: new Date().toISOString()
    }));
  },

  /**
   * Extracts Claude's responses
   * @param {HTMLElement} container
   * @param {Array} messages
   */
  extractClaudeMessages(container, messages) {
    const processed = new Set();
    const bodies = container.querySelectorAll('.font-claude-response-body');

    bodies.forEach(body => {
      const msgContainer = this.findMessageContainer(body, container);
      if (processed.has(msgContainer)) return;
      processed.add(msgContainer);

      // Single shared source collector for this message, so inline citations
      // in the body AND the "Searched the web" widget (which lives in the wider
      // turn, outside the body) end up in ONE de-duplicated Sources list.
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

      // Harvest search-widget sources from the wider turn first (so they get
      // the low numbers), then extract the body text (which adds any inline
      // citations to the same collector).
      const turn = this.findTurnContainer(body, container);
      if (turn && turn !== msgContainer) {
        this.extractSearchWidgets(turn.cloneNode(true), refFor);
      }

      let text = this.extractFormattedText(msgContainer, refFor);
      text = this.appendSources(text, sources);

      if (text && text.length > 10) {
        messages.push({ role: 'assistant', text, element: body });
      }
    });
  },

  /**
   * Walks up from a response body to the assistant turn wrapper that contains
   * BOTH the answer body and any preceding tool/search widgets. Bounded so we
   * don't grab the whole conversation.
   * @param {HTMLElement} body
   * @param {HTMLElement} boundary
   * @returns {HTMLElement}
   */
  findTurnContainer(body, boundary) {
    let el = body;
    let best = body;
    for (let i = 0; i < 8 && el && el.parentElement; i++) {
      el = el.parentElement;
      if (el === boundary || el === document.body) break;
      // A good turn wrapper contains a search widget (or is a data-test turn).
      if (el.querySelector('[data-find-omitted]') ||
          el.getAttribute('data-testid') === 'conversation-turn' ||
          (el.className || '').toString().includes('group')) {
        best = el;
      }
    }
    return best;
  },

  /**
   * Finds the parent message container
   * @param {HTMLElement} element
   * @param {HTMLElement} boundary
   * @returns {HTMLElement}
   */
  findMessageContainer(element, boundary) {
    let container = element.parentElement;

    while (container &&
           !container.classList.contains('standard-markdown') &&
           !container.classList.contains('grid')) {
      if (container === document.body || container === boundary) {
        return element.parentElement;
      }
      container = container.parentElement;
    }

    return container || element.parentElement;
  },

  /**
   * Extracts text content from an element, handling syntax-highlighted spans
   * Uses textContent to avoid spacing issues from styled span elements
   * @param {HTMLElement} element
   * @returns {string}
   */
  getCleanText(element) {
    // textContent doesn't add spaces between inline elements like innerText can
    return element.textContent || '';
  },

  /**
   * Extracts formatted text preserving code blocks and lists
   * @param {HTMLElement} element
   * @returns {string}
   */
  extractFormattedText(element, refFor) {
    const clone = element.cloneNode(true);

    // Convert inline web-search citation pills to [n] markers using the shared
    // source collector (refFor) when provided, so the body's citations merge
    // with turn-level widget sources into one list. Falls back to a local
    // collector (and appends its own Sources) when called standalone.
    let standalone = false;
    let localSources = null;
    if (!refFor) {
      standalone = true;
      localSources = [];
      const urlToN = new Map();
      refFor = (url, title) => {
        const key = url || title;
        if (urlToN.has(key)) return urlToN.get(key);
        const n = localSources.length + 1;
        urlToN.set(key, n);
        localSources.push({ n, title: (title || '').trim(), url: url || '' });
        return n;
      };
    }
    this.handleCitations(clone, refFor);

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

    // Handle code blocks - use textContent to avoid spacing from syntax
    // highlighting spans. Claude renders a header bar above the code with the
    // language name and a Copy button; that header's text ("python") would leak
    // in as a stray line, so read the language from it, then drop it and use
    // ONLY the <code> element's text for the body.
    clone.querySelectorAll('pre').forEach(pre => {
      const code = pre.querySelector('code');
      let lang = code?.className.match(/language-(\w+)/)?.[1] || '';

      // Claude's language label lives in a sibling/descendant header element,
      // not inside <code>. Detect it and strip it so it doesn't duplicate.
      if (!lang) {
        const header = pre.querySelector('div');
        const headerText = header?.textContent?.trim().toLowerCase();
        if (headerText && /^[a-z0-9+#.-]{1,15}$/.test(headerText)) lang = headerText;
      }

      // Body text: prefer the <code> element; fall back to <pre> minus any
      // header div so the label never appears twice.
      let text;
      if (code) {
        text = code.textContent;
      } else {
        const c = pre.cloneNode(true);
        c.querySelectorAll('div, button').forEach(el => el.remove());
        text = c.textContent;
      }
      pre.replaceWith(document.createTextNode(`\n\`\`\`${lang}\n${text}\n\`\`\`\n`));
    });

    // Handle tables (Claude renders real <table> elements) -> markdown pipes.
    clone.querySelectorAll('table').forEach(table => {
      const rows = [];
      const headerRow = table.querySelector('thead tr');
      const bodyRows = table.querySelectorAll('tbody tr');

      // Collapse whitespace and neutralise pipes so cell content can't break
      // the markdown row structure the PDF renderer parses.
      const cellText = (cell) =>
        this.getCleanText(cell).trim().replace(/\s+/g, ' ').replace(/\|/g, '/');

      if (headerRow) {
        const headers = Array.from(headerRow.querySelectorAll('th, td')).map(cellText);
        rows.push('| ' + headers.join(' | ') + ' |');
        rows.push('| ' + headers.map(() => '---').join(' | ') + ' |');
      }
      bodyRows.forEach(row => {
        const cells = Array.from(row.querySelectorAll('td, th')).map(cellText);
        rows.push('| ' + cells.join(' | ') + ' |');
      });
      if (!headerRow && bodyRows.length === 0) {
        const allRows = table.querySelectorAll('tr');
        allRows.forEach((row, idx) => {
          const cells = Array.from(row.querySelectorAll('td, th')).map(cellText);
          rows.push('| ' + cells.join(' | ') + ' |');
          if (idx === 0) rows.push('| ' + cells.map(() => '---').join(' | ') + ' |');
        });
      }
      table.replaceWith(document.createTextNode('\n' + rows.join('\n') + '\n'));
    });

    // Handle unordered lists - use textContent for clean extraction
    clone.querySelectorAll('ul').forEach(ul => {
      const items = Array.from(ul.querySelectorAll('li'))
        .map(li => `• ${this.getCleanText(li).trim()}`)
        .join('\n');
      ul.replaceWith(document.createTextNode(`\n${items}\n`));
    });

    // Handle ordered lists - use textContent for clean extraction
    clone.querySelectorAll('ol').forEach(ol => {
      const items = Array.from(ol.querySelectorAll('li'))
        .map((li, i) => `${i + 1}. ${this.getCleanText(li).trim()}`)
        .join('\n');
      ol.replaceWith(document.createTextNode(`\n${items}\n`));
    });

    // Handle inline code - use textContent for syntax highlighted code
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

    // Use textContent for final extraction to avoid any remaining span spacing issues
    // Then normalize whitespace while preserving intentional line breaks
    let text = clone.textContent || '';

    // Normalize multiple spaces to single space (but preserve newlines AND
    // code-block indentation).
    text = this.normalizeLinesPreservingCode(text);

    // Remove excessive blank lines (more than 2 consecutive)
    text = text.replace(/\n{3,}/g, '\n\n');
    text = this.stripRoleLabel(text);

    // Claude puts the code language name in a header bar that leaks as a bare
    // "python" line right before the ``` fence. Case 1: the fence repeats the
    // language — drop the leaked word. Case 2: the fence lost its language but
    // the leaked word is a KNOWN language keyword — move it onto the fence.
    text = text.replace(/(^|\n)([a-z0-9+#.-]{1,15})\n+```\2(\n)/g, '$1```$2$3');
    const KNOWN_LANGS = /^(python|javascript|js|typescript|ts|java|c|cpp|c\+\+|csharp|cs|go|rust|rs|ruby|rb|php|swift|kotlin|scala|bash|sh|shell|zsh|sql|html|css|scss|json|yaml|yml|xml|markdown|md|dockerfile|makefile|r|matlab|perl|lua|dart|elixir|haskell|clojure|toml|ini|diff|graphql|plaintext|text)$/;
    text = text.replace(/(^|\n)([a-z0-9+#.-]{1,15})\n+```\n/g, (m, pre, word) =>
      KNOWN_LANGS.test(word) ? `${pre}\`\`\`${word}\n` : m
    );
    // Only append Sources here when called standalone; when a shared collector
    // was passed in, the caller (extractClaudeMessages) appends once.
    if (standalone) text = this.appendSources(text, localSources);

    return text.trim();
  },

  /**
   * Converts inline web-search citation pills into [n] markers using the shared
   * `refFor` collector. (Turn-level "Searched the web" widgets are harvested
   * separately by the caller via extractSearchWidgets, since they live outside
   * the message body.)
   * @param {HTMLElement} clone
   * @param {(url:string,title:string)=>number} refFor
   */
  handleCitations(clone, refFor) {
    // Also handle any search widget that happens to fall inside this body clone
    // (harmless no-op when there isn't one).
    this.extractSearchWidgets(clone, refFor);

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

    clone.querySelectorAll('a[href]').forEach(a => {
      if (a.closest('pre')) return;
      if (!isCitationAnchor(a)) return;
      const url = (a.getAttribute('href') || '').trim();
      const title = a.getAttribute('title') || a.textContent || '';
      a.replaceWith(document.createTextNode(`[${refFor(url, title)}]`));
    });
  },

  /**
   * Finds Claude "Searched the web" result widgets, harvests their result
   * links into the sources list (via refFor), and removes the entire widget
   * from the clone so its chrome ("Searched the web", "10 results", "Done",
   * SVG icons) never leaks into the exported text.
   * @param {HTMLElement} clone
   * @param {(url:string,title:string)=>number} refFor
   */
  extractSearchWidgets(clone, refFor) {
    // Candidate widget roots: explicit marker, or any block that both contains
    // a "Searched the web" label and a group of external result links.
    const candidates = new Set();
    clone.querySelectorAll('[data-find-omitted]').forEach(el => candidates.add(el));
    clone.querySelectorAll('button, span').forEach(el => {
      const t = (el.textContent || '').trim().toLowerCase();
      if (t === 'searched the web' || t === 'searched the web' || /^searched\b/.test(t)) {
        // Walk up to a container that also holds the result links.
        let root = el;
        for (let i = 0; i < 6 && root.parentElement; i++) {
          root = root.parentElement;
          if (root.querySelector('a[target="_blank"]')) { candidates.add(root); break; }
        }
      }
    });

    const removed = [];
    candidates.forEach(root => {
      if (!root) return;
      // Skip a candidate nested inside a widget we already removed this pass.
      // (Do NOT use isConnected — this often runs on a DETACHED clone, where
      // isConnected is always false and would wrongly skip everything.)
      if (removed.some(r => r.contains(root))) return;
      const links = Array.from(root.querySelectorAll('a[href]'));
      links.forEach(a => {
        const url = (a.getAttribute('href') || '').trim();
        if (!/^https?:/i.test(url)) return;
        // Title: the result title div; fall back to the alt/text, then domain.
        let title = '';
        const titleEl = a.querySelector('.font-small, [class*="truncate"]');
        if (titleEl) title = (titleEl.textContent || '').replace(/\s+/g, ' ').trim();
        // Junk titles (favicon alt, "Logo", single words) -> use the domain.
        let domain = '';
        try { domain = new URL(url).hostname.replace(/^www\./, ''); } catch (e) {}
        if (!title || title.length < 4 || /\blogo\b/i.test(title)) title = domain || title;
        refFor(url, title);
      });
      // Remove the whole widget so its chrome text doesn't survive extraction.
      removed.push(root);
      root.remove();
    });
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
   * Collapses spaces / trims lines EXCEPT inside fenced code blocks, preserving
   * code indentation. See gemini-extractor for rationale.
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
   * Extracts user messages
   * @param {HTMLElement} container
   * @param {Array} messages
   */
  extractUserMessages(container, messages) {
    const candidates = container.querySelectorAll('[class*="bg-bg-300"]');

    candidates.forEach(element => {
      if (this.shouldSkipUserElement(element)) return;

      let text = element.innerText?.trim();
      if (!text || text.length < 10) return;

      // Remove avatar initials, then any leaked "You said" role label.
      text = this.cleanUserText(text);
      text = this.stripRoleLabel(text);

      if (!messages.some(m => m.text === text)) {
        messages.push({ role: 'user', text, element });
      }
    });
  },

  /**
   * Determines if user element should be skipped
   * @param {HTMLElement} element
   * @returns {boolean}
   */
  shouldSkipUserElement(element) {
    // Skip input elements
    if (element.querySelector('textarea') || element.tagName === 'TEXTAREA') {
      return true;
    }

    // Skip form/input areas
    if (element.closest('form') || element.closest('[class*="input"]')) {
      return true;
    }

    // Skip sidebar elements
    if (this.isInSidebar(element) || element.closest('a[href*="/chat/"]')) {
      return true;
    }

    // Skip links/buttons (sidebar items)
    if (element.closest('a') || element.closest('button')) {
      return true;
    }

    return false;
  },

  /**
   * Cleans user text by removing avatar initials
   * @param {string} text
   * @returns {string}
   */
  cleanUserText(text) {
    const lines = text.split('\n').filter(l => l.trim());

    if (lines.length > 1) {
      const firstLine = lines[0].trim();
      // Check if first line is just initials (1-3 uppercase letters)
      if (firstLine.length <= 3 && /^[A-Z]{1,3}$/i.test(firstLine)) {
        return lines.slice(1).join('\n').trim();
      }
    }

    return text;
  },

  /**
   * Strips a leading UI role label ("You said", "Claude said", with or without
   * a colon) that accessibility markup can prepend to message text.
   * @param {string} text
   * @returns {string}
   */
  stripRoleLabel(text) {
    return text.replace(/^\s*(you said|claude said|assistant said|assistant)\s*[:：]?\s+/i, '');
  },

  /**
   * Extracts conversation title
   * @returns {string}
   */
  extractTitle() {
    // Use document.title first (shows in browser tab)
    const pageTitle = document.title?.trim();
    if (pageTitle && pageTitle !== 'Claude' && !pageTitle.startsWith('Claude')) {
      return pageTitle;
    }

    const selectors = [
      'h1',
      '[data-testid="conversation-title"]',
      '.conversation-title',
      'header h1',
      'header h2'
    ];

    for (const selector of selectors) {
      const element = document.querySelector(selector);
      const text = element?.textContent?.trim();
      if (text) return text;
    }

    return 'Claude Conversation';
  }
};

// Message listener for popup communication
browser.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === 'extractConversation') {
    ChatExtractor.extract()
      .then(data => sendResponse({ success: true, data }))
      .catch(error => {
        console.error('Extraction error:', error);
        sendResponse({ success: false, error: error.message });
      });
    return true;
  }
  return true;
});
