/**
 * Popup Controller
 * Handles UI interactions and export workflow
 */

const DEFAULT_SETTINGS = {
  userDisplayName: 'You',
  claudeDisplayName: '',
  chatgptDisplayName: '',
  geminiDisplayName: '',
  userHeaderColor: '#3B82F6',
  claudeHeaderColor: '#D97706',
  chatgptHeaderColor: '#10A37F',
  geminiHeaderColor: '#A87FFF',
  contentFontSize: 10,
  headerFontSize: 11,
  boxStyle: 'filled', // 'filled' (colored fill) or 'outline' (white fill + border, print-friendly)
};

const PopupController = {
  statusEl: null,
  settings: { ...DEFAULT_SETTINGS },

  /**
   * Initializes the popup
   */
  async init() {
    this.statusEl = document.getElementById('status');
    await this.loadSettings();
    this.bindEvents();
  },

  /**
   * Loads settings from browser.storage.local
   */
  async loadSettings() {
    try {
      const result = await browser.storage.local.get('settings');
      if (result.settings) {
        this.settings = { ...DEFAULT_SETTINGS, ...result.settings };
      }
    } catch (e) {
      console.log('Could not load settings:', e.message);
    }
    this.applySettingsToUI();
  },

  /**
   * Saves current settings to browser.storage.local
   */
  async saveSettings() {
    try {
      await browser.storage.local.set({ settings: this.settings });
    } catch (e) {
      console.log('Could not save settings:', e.message);
    }
  },

  /**
   * Applies loaded settings to the settings UI inputs
   */
  applySettingsToUI() {
    document.getElementById('userDisplayName').value = this.settings.userDisplayName;
    document.getElementById('claudeDisplayName').value = this.settings.claudeDisplayName;
    document.getElementById('chatgptDisplayName').value = this.settings.chatgptDisplayName;
    document.getElementById('geminiDisplayName').value = this.settings.geminiDisplayName;
    document.getElementById('userHeaderColor').value = this.settings.userHeaderColor;
    document.getElementById('userHeaderColorPreview').style.background = this.settings.userHeaderColor;
    document.getElementById('claudeHeaderColor').value = this.settings.claudeHeaderColor;
    document.getElementById('claudeHeaderColorPreview').style.background = this.settings.claudeHeaderColor;
    document.getElementById('chatgptHeaderColor').value = this.settings.chatgptHeaderColor;
    document.getElementById('chatgptHeaderColorPreview').style.background = this.settings.chatgptHeaderColor;
    document.getElementById('geminiHeaderColor').value = this.settings.geminiHeaderColor;
    document.getElementById('geminiHeaderColorPreview').style.background = this.settings.geminiHeaderColor;
    document.getElementById('contentFontSize').value = this.settings.contentFontSize;
    document.getElementById('headerFontSize').value = this.settings.headerFontSize;
    document.getElementById('boxStyle').value = this.settings.boxStyle;
  },

  /**
   * Reads settings from UI inputs and saves
   */
  readSettingsFromUI() {
    this.settings.userDisplayName = document.getElementById('userDisplayName').value.trim() || 'You';
    this.settings.claudeDisplayName = document.getElementById('claudeDisplayName').value.trim();
    this.settings.chatgptDisplayName = document.getElementById('chatgptDisplayName').value.trim();
    this.settings.geminiDisplayName = document.getElementById('geminiDisplayName').value.trim();
    this.settings.userHeaderColor = document.getElementById('userHeaderColor').value;
    this.settings.claudeHeaderColor = document.getElementById('claudeHeaderColor').value;
    this.settings.chatgptHeaderColor = document.getElementById('chatgptHeaderColor').value;
    this.settings.geminiHeaderColor = document.getElementById('geminiHeaderColor').value;
    this.settings.contentFontSize = parseInt(document.getElementById('contentFontSize').value) || 10;
    this.settings.headerFontSize = parseInt(document.getElementById('headerFontSize').value) || 11;
    this.settings.boxStyle = document.getElementById('boxStyle').value === 'outline' ? 'outline' : 'filled';
    this.saveSettings();
  },

  /**
   * Shows settings panel, hides main panel
   */
  showSettings() {
    document.getElementById('mainPanel').style.display = 'none';
    document.getElementById('settingsPanel').style.display = '';
  },

  /**
   * Hides settings panel, shows main panel
   */
  hideSettings() {
    this.readSettingsFromUI();
    document.getElementById('settingsPanel').style.display = 'none';
    document.getElementById('mainPanel').style.display = '';
  },

  /**
   * Resets all settings to defaults
   */
  resetSettings() {
    this.settings = { ...DEFAULT_SETTINGS };
    this.applySettingsToUI();
    this.saveSettings();
  },

  /**
   * Binds click events
   */
  bindEvents() {
    document.getElementById('exportPDF').addEventListener('click', () => {
      this.handleExport();
    });

    document.getElementById('confirmExport').addEventListener('click', () => {
      this.confirmExport();
    });

    document.getElementById('cancelExport').addEventListener('click', () => {
      this.cancelExport();
    });

    // Settings panel
    document.getElementById('settingsBtn').addEventListener('click', () => {
      this.showSettings();
    });

    document.getElementById('backBtn').addEventListener('click', () => {
      this.hideSettings();
    });

    document.getElementById('resetSettings').addEventListener('click', () => {
      this.resetSettings();
    });

    // Sync hex color inputs with preview swatches
    const colorIds = ['userHeaderColor', 'claudeHeaderColor', 'chatgptHeaderColor', 'geminiHeaderColor'];
    colorIds.forEach(id => {
      const input = document.getElementById(id);
      const preview = document.getElementById(id + 'Preview');

      input.addEventListener('input', () => {
        const val = input.value.trim();
        if (/^#[0-9a-fA-F]{6}$/.test(val)) {
          preview.style.background = val;
          this.readSettingsFromUI();
        }
      });
    });

    // Auto-save on any other input/select change
    const settingInputs = document.querySelectorAll('#settingsPanel input:not(.color-hex), #settingsPanel select');
    settingInputs.forEach(input => {
      input.addEventListener('change', () => this.readSettingsFromUI());
    });
  },

  pendingExportData: null,

  /**
   * Handles the export process
   */
  async handleExport() {
    try {
      this.showStatus('Loading full conversation (scrolling)...', 'info');

      const tab = await this.getActiveTab();

      if (!this.isSupportedPage(tab)) {
        this.showStatus('Please open a Claude.ai, ChatGPT, or Gemini conversation', 'error');
        return;
      }

      // Store current platform for filename generation
      this.currentPlatform = this.getPlatformName(tab);

      await this.injectContentScript(tab);
      const data = await this.extractConversation(tab.id);

      if (!data || data.messages.length === 0) {
        this.showStatus('No messages found in conversation', 'error');
        return;
      }

      // Check for hidden content ("Show more" buttons)
      if (data.hasHiddenContent) {
        this.pendingExportData = data;
        this.showWarning();
        return;
      }

      await this.exportToPDF(data);

    } catch (error) {
      console.error('Export error:', error);
      this.showStatus(`Error: ${error.message}`, 'error');
    }
  },

  /**
   * Shows warning about hidden content
   */
  showWarning() {
    const warningEl = document.getElementById('warning');
    warningEl.classList.add('show');
    this.hideStatus();
  },

  /**
   * Hides warning dialog
   */
  hideWarning() {
    const warningEl = document.getElementById('warning');
    warningEl.classList.remove('show');
  },

  /**
   * Handles user confirming export despite hidden content
   */
  async confirmExport() {
    this.hideWarning();
    if (this.pendingExportData) {
      try {
        await this.exportToPDF(this.pendingExportData);
      } catch (error) {
        console.error('Export error:', error);
        this.showStatus(`Error: ${error.message}`, 'error');
      }
      this.pendingExportData = null;
    }
  },

  /**
   * Handles user canceling export
   */
  cancelExport() {
    this.hideWarning();
    this.pendingExportData = null;
    this.showStatus('Export cancelled', 'info');
    setTimeout(() => this.hideStatus(), 2000);
  },

  /**
   * Gets the active tab
   * @returns {Promise<Object>}
   */
  async getActiveTab() {
    const tabs = await browser.tabs.query({ active: true, currentWindow: true });
    return tabs[0];
  },

  /**
   * Checks if tab is on Claude.ai
   * @param {Object} tab
   * @returns {boolean}
   */
  isClaudePage(tab) {
    return tab.url?.includes('claude.ai');
  },

  /**
   * Checks if tab is on ChatGPT
   * @param {Object} tab
   * @returns {boolean}
   */
  isChatGPTPage(tab) {
    return tab.url?.includes('chat.openai.com') || tab.url?.includes('chatgpt.com');
  },

  /**
   * Checks if tab is on Gemini
   * @param {Object} tab
   * @returns {boolean}
   */
  isGeminiPage(tab) {
    return tab.url?.includes('gemini.google.com');
  },

  /**
   * Checks if tab is on a supported chat platform
   * @param {Object} tab
   * @returns {boolean}
   */
  isSupportedPage(tab) {
    return this.isClaudePage(tab) || this.isChatGPTPage(tab) || this.isGeminiPage(tab);
  },

  /**
   * Gets the platform name for display
   * @param {Object} tab
   * @returns {string}
   */
  getPlatformName(tab) {
    if (this.isClaudePage(tab)) return 'Claude';
    if (this.isChatGPTPage(tab)) return 'ChatGPT';
    if (this.isGeminiPage(tab)) return 'Gemini';
    return 'Unknown';
  },

  /**
   * Gets the content script file for the current platform
   * @param {Object} tab
   * @returns {string}
   */
  getContentScriptFile(tab) {
    if (this.isClaudePage(tab)) return 'src/content/claude-extractor.js';
    if (this.isChatGPTPage(tab)) return 'src/content/chatgpt-extractor.js';
    if (this.isGeminiPage(tab)) return 'src/content/gemini-extractor.js';
    return null;
  },

  /**
   * Injects content script if needed
   * @param {Object} tab - The tab object
   */
  async injectContentScript(tab) {
    const scriptFile = this.getContentScriptFile(tab);
    if (!scriptFile) {
      throw new Error('Unsupported platform');
    }

    try {
      await browser.tabs.executeScript(tab.id, {
        file: scriptFile
      });
      await new Promise(resolve => setTimeout(resolve, 100));
    } catch (e) {
      // Script may already be loaded
      console.log('Content script status:', e.message);
    }
  },

  /**
   * Extracts conversation from page
   * @param {number} tabId
   * @returns {Promise<Object>}
   */
  async extractConversation(tabId) {
    const response = await browser.tabs.sendMessage(tabId, {
      action: 'extractConversation'
    });

    if (!response.success || !response.data) {
      throw new Error('Failed to extract conversation');
    }

    return response.data;
  },

  /**
   * Exports data to PDF
   * @param {Object} data
   */
  async exportToPDF(data) {
    this.showStatus('Generating PDF...', 'info');

    const doc = await PDFExporter.export(data, this.currentPlatform, this.settings);
    const filename = this.generateFilename(data.title);
    const pdfBase64 = doc.output('datauristring').split(',')[1];

    const response = await browser.runtime.sendMessage({
      action: 'downloadPDF',
      data: { content: pdfBase64, filename }
    });

    if (!response.success) {
      throw new Error(response.error || 'Download failed');
    }

    this.showStatus('PDF exported successfully!', 'success');
    setTimeout(() => this.hideStatus(), 3000);
  },

  /**
   * Generates safe filename
   * @param {string} title
   * @returns {string}
   */
  generateFilename(title) {
    // Users asked for the chat TITLE as the filename (no export date — they're
    // archiving months of old chats and today's date isn't useful). We capture
    // the page/tab title in the extractors; here we just make it filesystem-safe
    // while KEEPING word boundaries (spaces -> underscores, not deleted).
    const platform = (this.currentPlatform || 'chat').toLowerCase();

    let safeTitle = (title || '')
      .replace(/[\r\n\t]+/g, ' ')            // newlines/tabs -> space
      .replace(/[<>:"/\\|?*]/g, ' ')           // invalid filename chars -> space
      .replace(/[\u0000-\u001F]/g, '')         // strip control chars
      .replace(/[^\p{L}\p{N} _.-]/gu, ' ')     // keep letters/numbers/space/_-. only
      .replace(/\s+/g, ' ')
      .trim()
      .replace(/ /g, '_')                      // spaces -> underscores (keep words)
      .replace(/_{2,}/g, '_')
      .replace(/^[_.]+|[_.]+$/g, '')           // no leading/trailing dots/underscores
      .substring(0, 80)
      .replace(/[_.]+$/, '');

    if (!safeTitle) {
      return `${platform}_conversation.pdf`;
    }
    return `${platform}_${safeTitle}.pdf`;
  },

  /**
   * Shows status message
   * @param {string} message
   * @param {string} type - 'info', 'success', or 'error'
   */
  showStatus(message, type) {
    this.statusEl.textContent = message;
    this.statusEl.className = `status show ${type}`;
  },

  /**
   * Hides status message
   */
  hideStatus() {
    this.statusEl.className = 'status';
  }
};

// Initialize on DOM ready
document.addEventListener('DOMContentLoaded', () => {
  PopupController.init();
});
