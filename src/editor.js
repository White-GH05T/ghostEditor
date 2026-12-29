// GhostEditor: a customizable rich text editor with no dependencies.
import { sanitize, sanitizeNode, DEFAULT_RULES, mergeRules, isSafeUrl, normalizePresets, applyPreset } from './sanitize.js';
import { cleanPastedHtml, textToHtml, dataUrlToFile, DEFAULT_PASTE } from './paste.js';
import { htmlToMarkdown, markdownToHtml, htmlToJson, jsonToHtml, htmlToText, countWords } from './formats.js';
import { ICONS } from './icons.js';
import { labelsFor } from './i18n.js';
import { History } from './history.js';
import { tableHtml, addRow, addColumn, deleteRow, deleteColumn, toggleHeader, siblingCell } from './table.js';
import { PRESETS, buildItems } from './toolbar.js';

const INVISIBLE = /[\s\u200B\u200C\u200D\uFEFF]/g;   // spaces, line breaks, non-breaking and zero-width spaces
const BLOCK_SEL = 'p,h1,h2,h3,h4,h5,h6,pre,blockquote,li,td,th';
const BLOCK_RE = /^(P|H[1-6]|PRE|BLOCKQUOTE|UL|OL|TABLE|HR|LI)$/;
const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);

export const DEFAULTS = {
  value: null,
  placeholder: null,
  theme: 'light',
  toolbar: 'full',
  blocks: ['p', 'h1', 'h2', 'h3', 'h4', 'blockquote', 'pre'],
  minHeight: 200,
  maxHeight: null,
  height: null,
  stickyToolbar: true,
  stickyOffset: 0,
  dir: null,
  lang: 'en',
  labels: {},
  icons: {},
  readOnly: false,
  spellcheck: true,
  autofocus: false,
  maxLength: null,
  /** Maximum length of the saved HTML, e.g. your database column size. A textarea's maxlength sets this. */
  maxHtmlLength: null,
  minLength: null,
  minWords: null,
  maxWords: null,
  required: false,
  /** Your own rule: (editor, { words, characters, empty }) => true | false | 'error message' */
  validate: null,
  /** When to show errors: 'blur' (after leaving the editor, then live), 'input' (live) or 'submit'. */
  validateOn: 'blur',
  /** Corner counter: true (characters and HTML size), or a list of 'characters', 'html', 'words', or false. */
  counter: true,
  markdownShortcuts: true,
  changeDelay: 150,
  textareaFormat: 'html',
  colors: ['#1f2328', '#5c6370', '#c0392b', '#d35400', '#b7950b', '#1e8449', '#117a65', '#2471a3', '#6c3483', '#c2185b'],
  highlights: ['#fff3a3', '#ffd6a5', '#ffc2c2', '#c8f7c5', '#bde0fe', '#e2c6ff'],
  images: { enabled: true, upload: null, allowDataUrl: true, allowUrl: true, maxSize: 5 * 1024 * 1024, accept: 'image/*' },
  links: { newTab: false, autoLink: true },
  tables: true,
  paste: DEFAULT_PASTE,
  sanitize: {},
  /**
   * Fixed format per element, applied to typed, pasted and loaded content; other styles are removed.
   * { h2: { style: 'font-size:24px;color:#111', class: 'title', attrs: { } }, 'p,li': 'font-size:16px', h1: false }
   */
  elements: {},
  /** Add the CSS to the page automatically when it isn't loaded. */
  injectStyles: true,
  /** Nonce for the injected <style>, for pages with a strict Content-Security-Policy. */
  nonce: null,
  on: {},
};

let uid = 0;
let stylesChecked = false;
/* global __GE_CSS__ */
export const CSS = typeof __GE_CSS__ !== 'undefined' ? __GE_CSS__ : '';

/** Adds the editor's CSS to the page once, unless a stylesheet with it is already loaded. */
function ensureStyles(doc, nonce) {
  if (stylesChecked || !CSS || !doc.head) return;
  stylesChecked = true;
  if (doc.getElementById('ghost-editor-styles')) return;
  const probe = doc.createElement('div');
  probe.className = 'ge';
  probe.style.cssText = 'position:absolute;visibility:hidden;pointer-events:none';
  (doc.body || doc.documentElement).appendChild(probe);
  const loaded = getComputedStyle(probe).getPropertyValue('--ge-radius').trim() !== '';
  probe.remove();
  if (loaded) return;
  const style = doc.createElement('style');
  style.id = 'ghost-editor-styles';
  if (nonce) style.nonce = nonce;
  style.textContent = CSS;
  doc.head.prepend(style);   // first in <head>, so your own CSS can override it
}
const formatBytes = n => (n >= 1048576 ? `${(n / 1048576).toFixed(n % 1048576 ? 1 : 0)} MB` : `${Math.round(n / 1024)} KB`);

export class GhostEditor {
  /**
   * @param {string|HTMLElement} target  a selector, a <textarea> (kept in sync for forms) or any element
   * @param {object} [options]
   */
  constructor(target, options = {}) {
    const el = typeof target === 'string' ? document.querySelector(target) : target;
    if (!el) throw new Error(`GhostEditor: no element found for ${target}`);
    if (el.ghostEditor) return el.ghostEditor;

    const o = {
      ...DEFAULTS, ...options,
      images: { ...DEFAULTS.images, ...(options.images === false ? { enabled: false } : options.images || {}) },
      links: { ...DEFAULTS.links, ...(options.links || {}) },
      paste: { ...DEFAULT_PASTE, ...(typeof options.paste === 'string' ? { mode: options.paste } : options.paste || {}) },
    };
    this.options = o;
    this.labels = labelsFor(o.lang, o.labels);
    this.icons = { ...ICONS, ...o.icons };
    this.listeners = {};
    for (const [ev, fn] of Object.entries(o.on || {})) this.on(ev, fn);

    // what the content may contain
    let tags = [...(o.sanitize.tags || DEFAULT_RULES.tags)];
    const without = list => { tags = tags.filter(t => !list.includes(t)); };
    if (!o.images.enabled) without(['img']);
    if (!o.tables) without(['table', 'thead', 'tbody', 'tr', 'th', 'td']);
    without(['h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'blockquote', 'pre'].filter(b => !o.blocks.includes(b)));
    for (const [keys, v] of Object.entries(o.elements || {})) if (v === false) without(keys.split(',').map(k => k.trim().toLowerCase()));
    o.blocks = o.blocks.filter(b => b === 'p' || tags.includes(b));
    this.presets = normalizePresets(o.elements);
    this.rules = mergeRules(DEFAULT_RULES, { ...o.sanitize, tags, allowDataImages: o.images.allowDataUrl, presets: { ...(o.sanitize.presets || {}), ...this.presets } });
    if (o.paste.images === 'upload' && !o.images.upload && !o.images.allowDataUrl) o.paste.images = 'remove';
    if (!o.images.enabled) o.paste.images = 'remove';

    if (o.injectStyles !== false) ensureStyles(el.ownerDocument || document, o.nonce);
    this.source = el;
    this._booting = true;   // no events until the constructor is done
    this.isTextarea = el.tagName === 'TEXTAREA';
    if (this.isTextarea) {
      // a hidden required textarea would silently block the form, so the editor takes over these rules
      if (el.hasAttribute('required')) { if (options.required == null) o.required = true; el.removeAttribute('required'); this._hadRequired = true; }
      if (o.minLength == null && el.minLength > 0) o.minLength = el.minLength;
      // the textarea submits HTML, so its maxlength limits the HTML size (the database column), not the text
      if (o.maxHtmlLength == null && el.maxLength > 0) o.maxHtmlLength = el.maxLength;
    }
    this.validation = { touched: false, shown: false, serverError: null, result: null };
    const initial = o.value ?? (this.isTextarea ? el.value : el.innerHTML);   // read before the editor is mounted
    this.state = { source: false, fullscreen: false, readOnly: !!o.readOnly };
    this.build();
    this.items = buildItems(this);
    this.renderToolbar();
    this.bind();

    this.setHTML(this.isTextarea && o.textareaFormat === 'markdown' ? markdownToHtml(initial) : initial, { silent: true });
    this.history.reset();
    if (o.readOnly) this.setReadOnly(true);
    if (o.autofocus) this.focus();
    el.ghostEditor = this;
    this._booting = false;
    queueMicrotask(() => this.emit('ready', this));
  }

  /* ================= DOM ================= */

  build() {
    const o = this.options, d = document;
    const wrap = d.createElement('div');
    wrap.className = 'ge';
    wrap.dataset.geTheme = o.theme;
    if (o.dir) wrap.dir = o.dir;
    else if (o.lang === 'ar') wrap.dir = 'rtl';

    const toolbar = d.createElement('div');
    toolbar.className = 'ge-toolbar';
    toolbar.setAttribute('role', 'toolbar');
    toolbar.setAttribute('aria-label', this.labels.toolbar);
    if (o.stickyToolbar) { toolbar.classList.add('ge-sticky'); toolbar.style.top = `${o.stickyOffset}px`; }

    const content = d.createElement('div');
    content.className = 'ge-content';
    content.contentEditable = 'true';
    content.spellcheck = o.spellcheck;
    content.setAttribute('role', 'textbox');
    content.setAttribute('aria-multiline', 'true');
    content.setAttribute('aria-label', this.source.getAttribute('aria-label') || this.labels.editor);
    content.dataset.placeholder = o.placeholder ?? this.source.getAttribute('placeholder') ?? this.labels.placeholder;
    if (o.height) content.style.height = typeof o.height === 'number' ? `${o.height}px` : o.height;
    else {
      if (o.minHeight) content.style.minHeight = typeof o.minHeight === 'number' ? `${o.minHeight}px` : o.minHeight;
      if (o.maxHeight) content.style.maxHeight = typeof o.maxHeight === 'number' ? `${o.maxHeight}px` : o.maxHeight;
    }

    const sourceArea = d.createElement('textarea');
    sourceArea.className = 'ge-source';
    sourceArea.hidden = true;
    sourceArea.spellcheck = false;
    sourceArea.setAttribute('aria-label', this.labels.source);

    const status = d.createElement('div');
    status.className = 'ge-status';
    const message = d.createElement('div');
    message.className = 'ge-message';
    message.id = `ge-msg-${++uid}`;
    message.setAttribute('aria-live', 'polite');
    const countEl = d.createElement('div');
    countEl.className = 'ge-count';
    status.append(message, countEl);
    if (!o.counter && !this.hasRules()) status.hidden = true;
    content.setAttribute('aria-describedby', message.id);
    if (o.required) content.setAttribute('aria-required', 'true');

    const popover = d.createElement('div');
    popover.className = 'ge-popover';
    popover.hidden = true;

    const fileInput = d.createElement('input');
    fileInput.type = 'file';
    fileInput.accept = o.images.accept;
    fileInput.multiple = true;
    fileInput.hidden = true;

    wrap.append(toolbar, content, sourceArea, status, popover, fileInput);
    if (this.isTextarea) { this.source.after(wrap); this.source.hidden = true; }
    else { this.source.innerHTML = ''; this.source.appendChild(wrap); }

    Object.assign(this, { wrap, toolbar, content, sourceArea, status, message, countEl, popover, fileInput });
    this.history = new History(content);
    try { document.execCommand('defaultParagraphSeparator', false, 'p'); } catch { /* old browsers */ }
  }

  renderToolbar() {
    let list = this.options.toolbar;
    if (typeof list === 'string') list = PRESETS[list] || PRESETS.full;
    this.toolbar.innerHTML = '';
    this.toolbar.hidden = !list || !list.length;
    this.buttons = [];
    for (const entry of list || []) {
      if (entry === '|') { const s = document.createElement('span'); s.className = 'ge-sep'; s.setAttribute('role', 'separator'); this.toolbar.appendChild(s); continue; }
      const item = typeof entry === 'string' ? this.items[entry] : this.customItem(entry);
      if (!item || (item.available && !item.available())) continue;
      if (item.type === 'select') { this.toolbar.appendChild(this.renderSelect(item)); continue; }
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'ge-btn';
      b.dataset.name = item.name;
      const label = item.label + (item.shortcut ? ` (${this.shortcutText(item.shortcut)})` : '');
      b.setAttribute('aria-label', item.label);
      b.title = label;
      b.innerHTML = item.icon in this.icons ? this.icons[item.icon] : (item.icon || item.label);
      if (item.toggle) b.setAttribute('aria-pressed', 'false');
      if (item.menu) b.setAttribute('aria-haspopup', 'true');
      b.addEventListener('mousedown', e => e.preventDefault());   // keep the text selection
      b.addEventListener('click', () => { if (!b.disabled) item.run(b); });
      this.toolbar.appendChild(b);
      this.buttons.push({ el: b, item });
    }
  }

  renderSelect(item) {
    const s = document.createElement('select');
    s.className = 'ge-select';
    s.setAttribute('aria-label', item.label);
    s.title = item.label;
    for (const [value, text] of item.options()) s.add(new Option(text, value));
    s.addEventListener('change', () => { item.run(s.value); this.focus(); });
    this.toolbar.appendChild(s);
    this.blockSelect = s;
    return s;
  }

  customItem(def) {
    if (!def || !def.name) return null;
    return {
      name: def.name, label: def.title || def.label || def.name, icon: def.icon, toggle: !!def.active,
      run: btn => { this.restoreRange(); this.history.before(); def.run?.(this, btn); this.history.after(); this.changed(); },
      active: def.active ? () => def.active(this) : null,
    };
  }

  shortcutText(s) { return s.replace('Mod', isMac ? '⌘' : 'Ctrl').replace('Alt', isMac ? '⌥' : 'Alt').replace('Shift', isMac ? '⇧' : 'Shift'); }

  /* ================= events ================= */

  on(ev, fn) { (this.listeners[ev] ||= []).push(fn); return this; }
  off(ev, fn) { this.listeners[ev] = (this.listeners[ev] || []).filter(f => f !== fn); return this; }
  emit(ev, payload) {
    for (const fn of this.listeners[ev] || []) { try { fn(payload, this); } catch (e) { console.error(e); } }
  }

  bind() {
    const c = this.content;
    this._onSel = () => { if (this.hasFocus() || this.popoverOpen) { this.saveRange(); this.updateToolbar(); this.updateContextBars(); this.emit('selectionchange', this); } };
    document.addEventListener('selectionchange', this._onSel);

    c.addEventListener('beforeinput', e => this.onBeforeInput(e));
    c.addEventListener('input', e => this.onInput(e));
    c.addEventListener('keydown', e => this.onKeyDown(e));
    c.addEventListener('paste', e => this.onPaste(e));
    c.addEventListener('drop', e => this.onDrop(e));
    c.addEventListener('dragover', e => { if ([...(e.dataTransfer?.types || [])].includes('Files')) e.preventDefault(); });
    c.addEventListener('focus', () => { this.wrap.classList.add('ge-focused'); this.emit('focus', this); });
    c.addEventListener('blur', () => {
      this.wrap.classList.remove('ge-focused');
      this.validation.touched = true;
      if (this.options.validateOn !== 'submit' && this.hasRules()) this.validate();
      this.emit('blur', this);
    });
    c.addEventListener('click', e => {
      const img = e.target.closest?.('img');
      if (img && c.contains(img)) this.selectImage(img); else this.deselectImage();
      const a = e.target.closest?.('a');
      if (a && (e.ctrlKey || e.metaKey) && a.href) window.open(a.href, '_blank', 'noopener');
    });

    this.sourceArea.addEventListener('input', () => this.emit('input', this));
    this.fileInput.addEventListener('change', () => {
      const files = [...this.fileInput.files];
      this.fileInput.value = '';
      this.closePopover();
      this.restoreRange();
      files.forEach(f => this.insertImageFile(f));
    });

    this._onDocDown = e => { if (this.popoverOpen && !this.popover.contains(e.target) && !e.target.closest?.('.ge-btn[aria-haspopup]')) this.closePopover(); };
    document.addEventListener('mousedown', this._onDocDown);
    this.popover.addEventListener('keydown', e => { if (e.key === 'Escape') { e.preventDefault(); this.closePopover(); this.focus(); } });

    if (this.isTextarea && this.source.form) {
      this._onSubmit = e => {
        this.syncTextarea();
        if (this.source.form.noValidate || e.submitter?.formNoValidate || !this.hasRules()) return;
        if (!this.validate().valid) {
          // stop the submit, including handlers like Livewire's wire:submit on the same form
          e.preventDefault();
          e.stopImmediatePropagation();
          this.focus();
          this.wrap.scrollIntoView?.({ block: 'center', behavior: 'smooth' });
        }
      };
      this.source.form.addEventListener('submit', this._onSubmit, true);
    }
  }

  onBeforeInput(e) {
    const t = e.inputType;
    if (t === 'historyUndo' || t === 'historyRedo') { e.preventDefault(); this.exec(t === 'historyUndo' ? 'undo' : 'redo'); return; }
    const max = this.options.maxLength;
    if (max && t.startsWith('insert') && t !== 'insertFromPaste' && t !== 'insertFromDrop' && t !== 'insertParagraph' && t !== 'insertLineBreak') {
      const sel = document.getSelection();
      const add = (e.data || ' ').length - (sel && !sel.isCollapsed ? sel.toString().length : 0);
      if (add > 0 && this.getText().length + add > max) { e.preventDefault(); this.flashLimit(); }
    }
  }

  onInput(e) {
    this.ensureStructure();
    this.history.input();
    if (this.options.markdownShortcuts && e.inputType === 'insertText') this.markdownShortcut(e.data);
    this.changed();
  }

  onKeyDown(e) {
    const mod = e.metaKey || e.ctrlKey;
    const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    if (mod && !e.altKey) {
      const map = { z: e.shiftKey ? 'redo' : 'undo', y: 'redo', b: 'bold', i: 'italic', u: 'underline', k: 'link', e: 'code' };
      if (e.shiftKey && key === 'x') { e.preventDefault(); this.exec('strike'); return; }
      if (e.shiftKey && (key === '7' || key === '&')) { e.preventDefault(); this.exec('orderedList'); return; }
      if (e.shiftKey && (key === '8' || key === '*')) { e.preventDefault(); this.exec('bulletList'); return; }
      const cmd = map[key];
      if (cmd && !(e.shiftKey && key !== 'z')) {
        e.preventDefault();
        if (cmd === 'link') { const btn = this.buttonFor('link'); if (btn) this.items.link.run(btn); }
        else this.exec(cmd);
        return;
      }
    }
    if (mod && e.altKey && /^[0-4]$/.test(e.key)) { e.preventDefault(); this.exec('block', e.key === '0' ? 'p' : `h${e.key}`); return; }
    if (e.key === 'Escape' && this.state.fullscreen) { this.toggleFullscreen(false); return; }

    const range = this.getRange();
    if (!range) return;
    const at = range.startContainer.nodeType === 1 ? range.startContainer : range.startContainer.parentElement;

    if (e.key === 'Tab') {
      const cell = at.closest('td,th');
      if (cell && this.content.contains(cell)) {
        e.preventDefault();
        let next = siblingCell(cell, !e.shiftKey);
        if (!next && !e.shiftKey) { this.history.before(); next = addRow(cell, true); this.history.after(); this.changed(); }
        if (next) this.caretInto(next);
        return;
      }
      if (at.closest('li')) { e.preventDefault(); this.exec(e.shiftKey ? 'outdent' : 'indent'); return; }
      const pre = at.closest('pre');
      if (pre && !e.shiftKey) { e.preventDefault(); this.insertTextAtCaret('  '); return; }
    }

    if (e.key === 'Enter' && !e.shiftKey) {
      const pre = at.closest('pre');
      if (pre && this.content.contains(pre)) { e.preventDefault(); this.enterInPre(pre, range); return; }
    }

    if (e.key === 'Backspace' && range.collapsed) {
      // Backspace at the very start of a heading, quote or code block turns it back into a paragraph
      const block = at.closest('h1,h2,h3,h4,h5,h6,pre,blockquote');
      if (block && this.content.contains(block) && this.atStartOf(block, range)) { e.preventDefault(); this.exec('block', 'p'); }
    }
  }

  /* ================= selection helpers ================= */

  hasFocus() { const a = document.activeElement; return a === this.content || this.content.contains(a); }

  getRange() {
    const sel = document.getSelection();
    if (!sel || !sel.rangeCount) return null;
    const r = sel.getRangeAt(0);
    return this.content.contains(r.commonAncestorContainer) ? r : null;
  }

  saveRange() { const r = this.getRange(); if (r) this.savedRange = r.cloneRange(); }

  restoreRange() {
    if (this.getRange()) { if (!this.hasFocus()) this.content.focus({ preventScroll: true }); return; }
    this.content.focus({ preventScroll: true });
    const sel = document.getSelection();
    sel.removeAllRanges();
    if (this.savedRange && this.content.contains(this.savedRange.commonAncestorContainer) && this.savedRange.startContainer !== this.content) sel.addRange(this.savedRange);
    else { const n = this.lastLeafBlock(), r = document.createRange(); r.selectNodeContents(n); r.collapse(!n.textContent && !n.querySelector('img')); sel.addRange(r); }
  }

  /** The last paragraph-like element, for placing the caret at the end. */
  lastLeafBlock() {
    let n = this.content.lastElementChild;
    while (n && n.lastElementChild && /^(UL|OL|TABLE|THEAD|TBODY|TR|BLOCKQUOTE)$/.test(n.tagName)) n = n.lastElementChild;
    if (!n || n.tagName === 'HR' || n.tagName === 'TABLE') { const p = document.createElement('p'); p.innerHTML = '<br>'; this.content.appendChild(p); n = p; }
    return n;
  }

  setRange(r) { const sel = document.getSelection(); sel.removeAllRanges(); sel.addRange(r); this.savedRange = r.cloneRange(); }

  caretInto(node, atEnd = true) {
    const r = document.createRange();
    r.selectNodeContents(node);
    r.collapse(!atEnd);
    this.content.focus({ preventScroll: true });
    this.setRange(r);
  }

  atStartOf(block, range) {
    const r = document.createRange();
    r.selectNodeContents(block);
    r.setEnd(range.startContainer, range.startOffset);
    return r.toString().length === 0 && !r.cloneContents().querySelector?.('img');
  }

  /** The element the caret is in (for active states). */
  focusElement() {
    const r = this.getRange() || this.savedRange;
    if (!r) return null;
    const n = r.startContainer;
    const el = n.nodeType === 1 ? (n.childNodes[r.startOffset] && n.childNodes[r.startOffset].nodeType === 1 && r.collapsed === false ? n.childNodes[r.startOffset] : n) : n.parentElement;
    return this.content.contains(el) ? el : null;
  }

  currentBlock() {
    const el = this.focusElement();
    const b = el && el.closest('p,h1,h2,h3,h4,h5,h6,pre,blockquote');
    return b && this.content.contains(b) ? b : null;
  }

  /* ================= content API ================= */

  /** Clean HTML of the content. Returns '' when empty. */
  getHTML() {
    if (this.state.source) return sanitize(this.sourceArea.value, this.rules);
    if (this.isEmpty()) return '';
    const clone = this.content.cloneNode(true);
    // browsers add <span style> to keep the look when lines are merged; drop properties that change nothing
    const liveSpans = this.content.querySelectorAll('span[style]');
    if (liveSpans.length) {
      const cloneSpans = clone.querySelectorAll('span[style]');
      liveSpans.forEach((live, i) => {
        const copy = cloneSpans[i], parent = live.parentElement;
        if (!copy || !parent) return;
        const a = getComputedStyle(live), b = getComputedStyle(parent);
        for (const prop of [...live.style]) if (a.getPropertyValue(prop) === b.getPropertyValue(prop)) copy.style.removeProperty(prop);
        if (!copy.getAttribute('style')?.trim()) copy.removeAttribute('style');
      });
    }
    const blank = el => /^(P|H[1-6]|BLOCKQUOTE)$/.test(el.tagName) && !el.textContent.replace(INVISIBLE, '') && !el.querySelector('img');
    while (clone.firstElementChild && blank(clone.firstElementChild)) clone.firstElementChild.remove();
    while (clone.lastElementChild && blank(clone.lastElementChild)) clone.lastElementChild.remove();
    clone.querySelectorAll('img[data-ge-uploading]').forEach(i => i.remove());
    clone.querySelectorAll('pre').forEach(p => { if (p.lastChild?.nodeType === 3) p.lastChild.textContent = p.lastChild.textContent.replace(/\n$/, ''); });
    const walker = document.createTreeWalker(clone, NodeFilter.SHOW_TEXT);
    for (let t = walker.nextNode(); t; t = walker.nextNode()) if (t.data.includes('\u200B')) t.data = t.data.replace(/\u200B/g, '');
    clone.querySelectorAll('p,h1,h2,h3,h4,h5,h6,li,td,th,blockquote').forEach(b => {
      const last = b.lastChild;
      if (last && last.nodeName === 'BR' && !(last.previousSibling && last.previousSibling.nodeName === 'BR')) last.remove();
    });
    sanitizeNode(clone, this.rules);
    while (clone.lastElementChild && clone.lastElementChild.tagName === 'P' && !clone.lastElementChild.textContent.trim() && !clone.lastElementChild.querySelector('img')) clone.lastElementChild.remove();
    return clone.innerHTML;
  }

  setHTML(html, { silent = false } = {}) {
    if (!silent) this.history.before();
    const clean = sanitize(html || '', this.rules);
    this.content.innerHTML = clean || '<p><br></p>';
    this.content.querySelectorAll('p,h1,h2,h3,h4,h5,h6,li,td,th,blockquote').forEach(b => { if (!b.childNodes.length) b.innerHTML = '<br>'; });
    if (this.state.source) this.sourceArea.value = this.prettyHtml(this.getHTML());
    if (this.hasFocus()) { const first = this.content.querySelector('p,h1,h2,h3,h4,h5,h6,li,td,th,pre') || this.lastLeafBlock(); this.caretInto(first, false); }
    if (!silent) { this.history.after(); }
    this.changed({ immediate: silent });
    return this;
  }

  getMarkdown() { return htmlToMarkdown(this.getHTML()); }
  setMarkdown(md, opts) { return this.setHTML(markdownToHtml(md), opts); }
  getJSON() { return htmlToJson(this.getHTML()); }
  setJSON(json, opts) { return this.setHTML(jsonToHtml(typeof json === 'string' ? JSON.parse(json) : json), opts); }
  getText() { return htmlToText(this.state.source ? sanitize(this.sourceArea.value, this.rules) : this.content.innerHTML).replace(/[\u200B\u200C\u200D\uFEFF]/g, '').trim(); }

  /** True when there is no visible text and no image: spaces, empty lines and invisible characters don't count. */
  isEmpty() {
    const c = this.content;
    return !c.textContent.replace(INVISIBLE, '') && !c.querySelector('img');
  }

  /** { characters, words, html }: html is the length of the HTML that getHTML() saves. */
  count() {
    if (this.isEmpty()) return { words: 0, characters: 0, html: 0 };
    const text = this.getText();
    return { words: countWords(text), characters: text.length, html: this.getHTML().length };
  }

  /* ================= validation ================= */

  hasRules() {
    const o = this.options;
    return !!(o.required || o.minLength || o.maxLength || o.maxHtmlLength || o.minWords || o.maxWords || typeof o.validate === 'function' || this.validation?.serverError);
  }

  /** A label that may be a function or a string with {n}, {min}, {max} placeholders. */
  t(key, ...args) {
    const v = this.labels[key];
    if (typeof v === 'function') return v(...args);
    return String(v ?? '').replace(/\{(n|min|max)\}/g, (_, k) => ({ min: args[0], max: args[0], n: args[1] ?? args[0] }[k]));
  }

  /**
   * Checks the rules and shows the first error under the editor.
   * @returns {{ valid: boolean, errors: {rule: string, message: string}[], message: string, words: number, characters: number, empty: boolean }}
   */
  validate({ show = true } = {}) {
    const o = this.options;
    const { words, characters, html } = this.count();
    const empty = this.isEmpty();
    const errors = [];
    const add = (rule, message) => errors.push({ rule, message });
    if (this.validation.serverError) add('server', this.validation.serverError);
    if (o.required && empty) add('required', this.t('required'));
    if (!empty) {   // like HTML forms, length rules only apply once something is entered
      if (o.minLength && characters < o.minLength) add('minLength', this.t('minLength', o.minLength, characters));
      if (o.maxLength && characters > o.maxLength) add('maxLength', this.t('maxLength', o.maxLength, characters));
      if (o.maxHtmlLength && html > o.maxHtmlLength) add('maxHtmlLength', this.t('maxHtmlLength', o.maxHtmlLength, html));
      if (o.minWords && words < o.minWords) add('minWords', this.t('minWords', o.minWords, words));
      if (o.maxWords && words > o.maxWords) add('maxWords', this.t('maxWords', o.maxWords, words));
    }
    if (typeof o.validate === 'function') {
      let r;
      try { r = o.validate(this, { words, characters, html, empty }); } catch (e) { r = e.message || false; }
      if (r === false) add('custom', this.t('invalid'));
      else if (typeof r === 'string' && r) add('custom', r);
    }
    const result = { valid: !errors.length, errors, message: errors[0]?.message || '', words, characters, html, empty };
    this.validation.result = result;
    if (show) {
      this.validation.shown = !result.valid;
      this.message.textContent = result.message;
      if (result.message) this.status.hidden = false;
      this.wrap.classList.toggle('ge-invalid', !result.valid);
      this.content.setAttribute('aria-invalid', String(!result.valid));
      this.emit(result.valid ? 'valid' : 'invalid', result);
    }
    this.emit('validate', result);
    return result;
  }

  /** Checks the rules without showing anything. */
  isValid() { return this.validate({ show: false }).valid; }

  /** Shows an error from your server (for example Laravel's $errors). It clears when the user edits. */
  setError(message) { this.validation.serverError = message || null; this.validate(); return this; }
  clearError() { this.validation.serverError = null; this.validate(); return this; }

  clear() { return this.setHTML(''); }

  focus() { if (this.state.source) this.sourceArea.focus(); else this.restoreRange(); return this; }
  blur() { this.content.blur(); return this; }

  insertHTML(html) {
    this.restoreRange();
    this.history.before();
    this.insertFragment(sanitize(html, this.rules));
    this.history.after();
    this.changed();
    return this;
  }

  insertText(text) { return this.insertHTML(textToHtml(text, { autoLink: false })); }

  /* ================= commands ================= */

  /**
   * Runs a command by name: undo, redo, bold, italic, underline, strike, code, subscript, superscript,
   * block (value: p, h1–h6, blockquote, pre), bulletList, orderedList, indent, outdent,
   * align (left|center|right|justify), color, highlight, link (url), unlink, image (src), table ({rows, cols}),
   * hr, clear, source, fullscreen.
   */
  exec(name, value, extra) {
    if (this.state.readOnly && !['source', 'fullscreen'].includes(name)) return false;
    if (name === 'undo' || name === 'redo') {
      const ok = name === 'undo' ? this.history.undo() : this.history.redo();
      if (ok) { this.ensureStructure(); this.changed(); this.updateToolbar(); }
      return ok;
    }
    if (name === 'source') return this.toggleSource();
    if (name === 'fullscreen') return this.toggleFullscreen();
    if (this.state.source) return false;

    this.restoreRange();
    this.history.before();
    const native = (cmd, val = null, css = false) => {
      try { document.execCommand('styleWithCSS', false, css); } catch { /* ignore */ }
      return document.execCommand(cmd, false, val);
    };
    switch (name) {
      case 'bold': native('bold'); break;
      case 'italic': native('italic'); break;
      case 'underline': native('underline'); break;
      case 'strike': native('strikeThrough'); break;
      case 'subscript': native('subscript'); break;
      case 'superscript': native('superscript'); break;
      case 'code': this.toggleInlineCode(); break;
      case 'block': this.setBlock(value); break;
      case 'blockquote': this.setBlock(this.isActive('blockquote') ? 'p' : 'blockquote'); break;
      case 'codeBlock': this.setBlock(this.isActive('codeBlock') ? 'p' : 'pre'); break;
      case 'bulletList': native('insertUnorderedList'); break;
      case 'orderedList': native('insertOrderedList'); break;
      case 'indent': native('indent'); break;
      case 'outdent': native('outdent'); break;
      case 'align': native({ left: 'justifyLeft', center: 'justifyCenter', right: 'justifyRight', justify: 'justifyFull' }[value] || 'justifyLeft', null, true); break;
      case 'color': value ? native('foreColor', value, true) : this.removeStyle('color'); break;
      case 'highlight': value ? (native('hiliteColor', value, true) || native('backColor', value, true)) : this.removeStyle('background-color'); break;
      case 'link': this.applyLink(value, extra); break;
      case 'unlink': this.removeLink(); break;
      case 'image': this.insertFragment(`<img src="${String(value).replace(/"/g, '&quot;')}" alt="${String(extra?.alt || '').replace(/"/g, '&quot;')}">`); break;
      case 'table': {
        this.insertFragment(tableHtml(value?.rows || 3, value?.cols || 3, value?.header !== false).replace('<table>', '<table data-ge-new>') + '<p><br></p>');
        const table = this.content.querySelector('table[data-ge-new]');
        if (table) { table.removeAttribute('data-ge-new'); this.caretInto(table.querySelector('th,td'), false); }
        break;
      }
      case 'hr': this.insertFragment('<hr><p><br></p>'); break;
      case 'clear': native('removeFormat'); this.unwrapInSelection('code:not(pre code),mark,span'); break;
      default:
        if (this.items[name]?.command) this.items[name].command(value);
        else { this.history.after(); return false; }
    }
    this.ensureStructure();
    this.history.after();
    this.changed();
    this.updateToolbar();
    return true;
  }

  isActive(name, value) {
    const el = this.focusElement();
    if (!el) return false;
    const inside = sel => !!el.closest(sel) && this.content.contains(el.closest(sel));
    switch (name) {
      case 'bold': return inside('strong,b') || (document.queryCommandState?.('bold') && !inside('h1,h2,h3,h4,h5,h6,th'));
      case 'italic': return inside('em,i');
      case 'underline': return inside('u');
      case 'strike': return inside('s,strike,del');
      case 'subscript': return inside('sub');
      case 'superscript': return inside('sup');
      case 'code': return inside('code') && !inside('pre');
      case 'link': return inside('a');
      case 'bulletList': { const l = el.closest('ul,ol'); return !!l && l.tagName === 'UL' && this.content.contains(l); }
      case 'orderedList': { const l = el.closest('ul,ol'); return !!l && l.tagName === 'OL' && this.content.contains(l); }
      case 'blockquote': return inside('blockquote');
      case 'codeBlock': return inside('pre');
      case 'block': return this.blockValue() === value;
      case 'align': { const b = el.closest(BLOCK_SEL); return (b && getComputedStyle(b).textAlign.replace('start', 'left')) === value; }
      default: return !!this.items[name]?.active?.();
    }
  }

  blockValue() {
    const b = this.currentBlock();
    if (!b) return 'p';
    if (b.closest('pre')) return 'pre';
    if (b.closest('blockquote') && this.content.contains(b.closest('blockquote'))) return b.tagName === 'P' ? 'blockquote' : b.tagName.toLowerCase();
    return b.tagName.toLowerCase();
  }

  setBlock(tag) {
    tag = tag || 'p';
    if (!this.options.blocks.includes(tag) && tag !== 'p') return;
    const current = this.blockValue();
    const quote = this.currentBlock()?.closest('blockquote');
    if (current === tag && tag !== 'p') tag = 'p';
    if (quote && tag !== 'blockquote') {
      // leave the quote: turn its paragraph into the chosen block outside it
      document.execCommand('formatBlock', false, 'p');
      const q = this.currentBlock()?.closest('blockquote');
      if (q) q.replaceWith(...q.childNodes);
    }
    if (tag === 'pre') {
      const block = this.currentBlock();
      if (block && block.tagName !== 'PRE') {
        const pre = document.createElement('pre');
        pre.textContent = block.innerText.replace(/\n$/, '') || '';
        if (!pre.textContent) pre.innerHTML = '<br>';
        block.replaceWith(pre);
        this.caretInto(pre);
        return;
      }
    }
    if (current === 'pre' && tag !== 'pre') {
      const pre = this.currentBlock();
      const lines = (pre.textContent || '').replace(/\n$/, '').split('\n');
      const frag = document.createDocumentFragment();
      let last = null;
      for (const line of lines) { last = document.createElement(tag); last.textContent = line; if (!line) last.innerHTML = '<br>'; frag.appendChild(last); }
      pre.replaceWith(frag);
      if (last) this.caretInto(last);
      return;
    }
    document.execCommand('formatBlock', false, `<${tag}>`);
  }

  toggleInlineCode() {
    const r = this.getRange();
    if (!r) return;
    const el = this.focusElement();
    const code = el?.closest('code');
    if (code && !code.closest('pre')) { const text = document.createTextNode(code.textContent); code.replaceWith(text); const nr = document.createRange(); nr.selectNodeContents(text); this.setRange(nr); return; }
    if (r.collapsed) {
      const c = document.createElement('code');
      c.textContent = '\u200B';
      r.insertNode(c);
      const nr = document.createRange(); nr.setStart(c.firstChild, 1); nr.collapse(true); this.setRange(nr);
      return;
    }
    const c = document.createElement('code');
    c.textContent = r.toString();
    r.deleteContents();
    r.insertNode(c);
    const nr = document.createRange(); nr.selectNodeContents(c); this.setRange(nr);
  }

  removeStyle(prop) {
    const r = this.getRange();
    if (!r) return;
    this.content.querySelectorAll('span[style],font,mark').forEach(s => {
      if (!r.intersectsNode(s)) return;
      if (s.tagName === 'FONT' && prop === 'color') s.removeAttribute('color');
      s.style?.removeProperty(prop);
      if (s.tagName === 'MARK' && prop === 'background-color') s.replaceWith(...s.childNodes);
      else if (!s.getAttribute('style') && !(s.tagName === 'FONT' && s.attributes.length)) s.replaceWith(...s.childNodes);
    });
  }

  unwrapInSelection(selector) {
    const r = this.getRange();
    if (!r || r.collapsed) return;
    this.content.querySelectorAll(selector).forEach(n => { if (r.intersectsNode(n) && !n.closest('pre')) n.replaceWith(...n.childNodes); });
  }

  /* ================= links ================= */

  normalizeUrl(url) {
    let u = String(url || '').trim();
    if (!u) return '';
    if (/^[\w.+-]+@[\w-]+\.[\w.-]+$/.test(u)) u = `mailto:${u}`;
    else if (/^\+?[\d\s()-]{6,}$/.test(u)) u = `tel:${u.replace(/[\s()-]/g, '')}`;
    else if (!/^[a-z][a-z0-9+.-]*:/i.test(u) && !/^[/#?.]/.test(u)) u = `https://${u}`;
    return isSafeUrl(u, this.rules) ? u : '';
  }

  applyLink(url, { newTab = this.options.links.newTab, text } = {}) {
    const href = this.normalizeUrl(url);
    if (!href) return false;
    const el = this.focusElement();
    const existing = el?.closest('a');
    const setTarget = a => { if (newTab) { a.target = '_blank'; a.rel = 'noopener noreferrer'; } else { a.removeAttribute('target'); a.removeAttribute('rel'); } };
    if (existing && this.content.contains(existing)) { existing.setAttribute('href', href); setTarget(existing); return true; }
    const r = this.getRange();
    if (!r) return false;
    if (r.collapsed) {
      const a = document.createElement('a');
      a.href = href; a.textContent = text || url; setTarget(a);
      r.insertNode(a);
      const nr = document.createRange(); nr.setStartAfter(a); nr.collapse(true); this.setRange(nr);
      return true;
    }
    document.execCommand('createLink', false, href);
    this.content.querySelectorAll('a').forEach(a => { if (a.getAttribute('href') === href && document.getSelection().containsNode(a, true)) setTarget(a); });
    return true;
  }

  removeLink() {
    const a = this.focusElement()?.closest('a');
    if (a && this.content.contains(a)) { a.replaceWith(...a.childNodes); return; }
    document.execCommand('unlink');
  }

  /* ================= inserting ================= */

  insertTextAtCaret(text) {
    const r = this.getRange();
    if (!r) return;
    this.history.before();
    r.deleteContents();
    const t = document.createTextNode(text);
    r.insertNode(t);
    const nr = document.createRange(); nr.setStartAfter(t); nr.collapse(true); this.setRange(nr);
    this.history.after();
    this.changed();
  }

  enterInPre(pre, range) {
    this.history.before();
    const before = document.createRange();
    before.selectNodeContents(pre);
    before.setEnd(range.startContainer, range.startOffset);
    const textBefore = before.toString();
    const after = document.createRange();
    after.selectNodeContents(pre);
    after.setStart(range.endContainer, range.endOffset);
    const textAfter = after.toString();
    if (range.collapsed && (textAfter === '' || textAfter === '\n') && /\n$/.test(textBefore)) {
      // Enter on an empty last line leaves the code block
      pre.textContent = textBefore.replace(/\n$/, '');
      const p = document.createElement('p'); p.innerHTML = '<br>';
      pre.after(p);
      this.caretInto(p, false);
    } else {
      range.deleteContents();
      const nl = document.createTextNode('\n');
      range.insertNode(nl);
      if (!textAfter) nl.after(document.createTextNode('\n'));   // a trailing newline is needed for the new line to show
      const nr = document.createRange(); nr.setStartAfter(nl); nr.collapse(true); this.setRange(nr);
    }
    pre.normalize();
    this.history.after();
    this.changed();
  }

  /** Inserts clean HTML at the caret, splitting the current paragraph when blocks are inserted. */
  insertFragment(html) {
    let r = this.getRange();
    if (!r) { this.restoreRange(); r = this.getRange(); }
    if (!r) return null;
    if (r.startContainer === this.content) {
      let near = this.content.childNodes[Math.max(0, r.startOffset - 1)] || this.lastLeafBlock();
      if (near.nodeType !== 1 || /^(HR|TABLE|UL|OL)$/.test(near.tagName)) near = this.lastLeafBlock();
      const nr = document.createRange();
      nr.selectNodeContents(near);
      nr.collapse(!near.textContent && !near.querySelector('img'));
      this.setRange(nr);
      r = nr;
    }
    const t = document.createElement('template');
    t.innerHTML = html;
    const frag = t.content;
    r.deleteContents();
    const at = r.startContainer.nodeType === 1 ? r.startContainer : r.startContainer.parentElement;

    const pre = at.closest('pre');
    if (pre && this.content.contains(pre)) {
      const text = document.createTextNode(frag.textContent);
      r.insertNode(text);
      const nr = document.createRange(); nr.setStartAfter(text); nr.collapse(true); this.setRange(nr);
      return text;
    }

    let nodes = [...frag.childNodes];
    // a single paragraph is pasted inline
    if (nodes.length === 1 && nodes[0].nodeName === 'P') { frag.replaceChildren(...nodes[0].childNodes); nodes = [...frag.childNodes]; }
    const hasBlocks = nodes.some(n => n.nodeType === 1 && BLOCK_RE.test(n.tagName));

    const inLimited = at.closest('li,td,th');
    if (hasBlocks && inLimited && this.content.contains(inLimited) && !nodes.some(n => n.nodeName === 'TABLE' || n.nodeName === 'HR')) {
      // inside a list item or table cell, blocks become lines
      const flat = document.createDocumentFragment();
      nodes.forEach((n, i) => {
        if (i) flat.appendChild(document.createElement('br'));
        if (n.nodeType === 1 && BLOCK_RE.test(n.tagName)) flat.append(...n.childNodes); else flat.appendChild(n);
      });
      frag.replaceChildren(flat);
      nodes = [...frag.childNodes];
    }

    if (!nodes.length) return null;
    const stillBlocks = nodes.some(n => n.nodeType === 1 && BLOCK_RE.test(n.tagName));
    if (!stillBlocks) {
      const last = nodes[nodes.length - 1];
      const host = at.closest('p,h1,h2,h3,h4,h5,h6,li,td,th');
      if (host && this.content.contains(host) && !host.textContent && host.childNodes.length === 1 && host.firstChild.nodeName === 'BR') {
        host.firstChild.remove();
        r = document.createRange(); r.setStart(host, 0); r.collapse(true);
      }
      r.insertNode(frag);
      const nr = document.createRange(); nr.setStartAfter(last); nr.collapse(true); this.setRange(nr);
      return last;
    }

    // find the top-level block holding the caret
    let block = at;
    while (block && block.parentNode !== this.content) block = block.parentNode;
    if (!block || block === this.content) { this.content.appendChild(frag); this.caretInto(nodes[nodes.length - 1]); return nodes[nodes.length - 1]; }
    if (block.nodeType !== 1 || /^(UL|OL|TABLE)$/.test(block.tagName)) {
      block.after(frag);
      this.caretInto(nodes[nodes.length - 1]);
      return nodes[nodes.length - 1];
    }

    // split the block at the caret
    const tailRange = document.createRange();
    tailRange.setStart(r.startContainer, r.startOffset);
    tailRange.setEnd(block, block.childNodes.length);
    const tail = tailRange.extractContents();
    const tailHasContent = tail.textContent.trim() || tail.querySelector?.('img');

    if (!tailHasContent && !block.textContent.trim() && !block.querySelector('img') && /^(P|H[1-6])$/.test(block.tagName)) {
      // an empty line is simply replaced by what was pasted
      const lastNode = nodes[nodes.length - 1];
      block.replaceWith(...nodes);
      if (/^(HR|TABLE|UL|OL)$/.test(lastNode.nodeName)) { const p = document.createElement('p'); p.innerHTML = '<br>'; lastNode.after(p); this.caretInto(p, false); }
      else this.caretInto(lastNode);
      return lastNode;
    }

    if (nodes[0].nodeName === 'P' && /^(P|H[1-6])$/.test(block.tagName)) {
      const first = nodes.shift();
      block.append(...first.childNodes);
      first.remove();
    }
    let last = block;
    if (nodes.length) { block.after(...nodes); last = nodes[nodes.length - 1]; }

    let caretNode = last, caretOffset = last.childNodes.length;
    if (tailHasContent) {
      if (last.nodeName === 'P' || last === block) last.append(tail);
      else { const nb = block.cloneNode(false); nb.append(tail); last.after(nb); caretNode = nb; caretOffset = 0; }
    }
    if (block !== last && !block.textContent.trim() && !block.querySelector('img,br + *') && block.nodeName === 'P') {
      if (!block.querySelector('img')) block.remove();
    }
    const nr = document.createRange();
    if (caretNode.nodeName === 'HR' || caretNode.nodeName === 'TABLE') {
      let p = caretNode.nextElementSibling;
      if (!p) { p = document.createElement('p'); p.innerHTML = '<br>'; caretNode.after(p); }
      nr.setStart(p, 0);
    } else nr.setStart(caretNode, Math.min(caretOffset, caretNode.childNodes.length));
    nr.collapse(true);
    this.content.focus({ preventScroll: true });
    this.setRange(nr);
    return last;
  }

  /** Keeps the content in paragraphs (browsers can leave loose text after select-all + delete). */
  ensureStructure() {
    const c = this.content;
    c.querySelectorAll('p > ul, p > ol, h1 > ul, h2 > ul, h3 > ul, h4 > ul, h1 > ol, h2 > ol, h3 > ol, h4 > ol').forEach(list => {
      const p = list.parentElement;
      if (p.parentElement !== c) return;
      const sel = this.getRange();
      const keep = sel && { node: sel.startContainer, offset: sel.startOffset };
      const before = [], after = [];
      let seen = false;
      for (const n of [...p.childNodes]) { if (n === list) { seen = true; continue; } (seen ? after : before).push(n); }
      p.before(list);
      if (before.some(n => n.textContent.trim())) { const b = p.cloneNode(false); b.append(...before); list.before(b); }
      if (after.some(n => n.textContent.trim())) { const a = p.cloneNode(false); a.append(...after); list.after(a); }
      p.remove();
      if (keep && c.contains(keep.node)) { try { const nr = document.createRange(); nr.setStart(keep.node, keep.offset); nr.collapse(true); this.setRange(nr); } catch { /* ignore */ } }
    });
    if (!c.firstChild || c.innerHTML === '<br>') { c.innerHTML = '<p><br></p>'; this.caretInto(c.firstChild, false); return; }
    const loose = [...c.childNodes].filter(n => (n.nodeType === 3 && n.textContent.trim()) || (n.nodeType === 1 && !BLOCK_RE.test(n.tagName) && n.tagName !== 'DIV'));
    if (!loose.length) return;
    const r = this.getRange();
    const keep = r ? { node: r.startContainer, offset: r.startOffset } : null;
    let p = null;
    for (const n of [...c.childNodes]) {
      const inline = (n.nodeType === 3) || (n.nodeType === 1 && !BLOCK_RE.test(n.tagName) && n.tagName !== 'DIV');
      if (!inline) { p = null; continue; }
      if (n.nodeType === 3 && !n.textContent.trim() && !p) { continue; }
      if (!p) { p = document.createElement('p'); n.before(p); }
      p.appendChild(n);
    }
    if (keep && c.contains(keep.node)) { try { const nr = document.createRange(); nr.setStart(keep.node, keep.offset); nr.collapse(true); this.setRange(nr); } catch { /* ignore */ } }
  }

  /* ================= markdown shortcuts ================= */

  markdownShortcut(data) {
    const r = this.getRange();
    if (!r || !r.collapsed) return;
    const node = r.startContainer;
    if (node.nodeType !== 3) return;
    const block = node.parentElement.closest('p,h1,h2,h3,h4,li');
    if (!block || !this.content.contains(block) || node.parentElement.closest('pre,code')) return;

    if (data === ' ' && block.tagName === 'P' && !block.closest('li,blockquote,td,th')) {
      const pre = document.createRange();
      pre.selectNodeContents(block);
      pre.setEnd(r.startContainer, r.startOffset);
      const typed = pre.toString().replace(/\u00a0/g, ' ');
      const rules = [
        [/^(#{1,4}) $/, m => ['block', `h${m[1].length}`]],
        [/^[-*+] $/, () => ['bulletList']],
        [/^1[.)] $/, () => ['orderedList']],
        [/^> $/, () => ['blockquote']],
        [/^``` ?$/, () => ['codeBlock']],
        [/^(---|\*\*\*) $/, () => ['hr']],
      ];
      for (const [re, fn] of rules) {
        const m = typed.match(re);
        if (!m) continue;
        const [cmd, val] = fn(m);
        if (cmd === 'block' && !this.options.blocks.includes(val)) return;
        if ((cmd === 'blockquote' && !this.options.blocks.includes('blockquote')) || (cmd === 'codeBlock' && !this.options.blocks.includes('pre'))) return;
        this.history.commit();
        if (cmd === 'hr') {
          this.history.before();
          const hr = document.createElement('hr'), p = document.createElement('p');
          p.innerHTML = '<br>';
          block.replaceWith(hr, p);
          this.caretInto(p, false);
          this.history.after();
          this.changed();
          return;
        }
        pre.deleteContents();
        if (!block.textContent && !block.querySelector('br')) block.innerHTML = '<br>';
        this.caretInto(block, false);
        this.exec(cmd, val);
        return;
      }
    }

    // inline: **bold**, `code`, _italic_ / *italic*
    if (!['*', '`', '_'].includes(data)) return;
    const text = node.textContent.slice(0, r.startOffset);
    const patterns = [
      [/(^|[^*])\*\*([^*\s][^*]*[^*\s]|[^*\s])\*\*$/, 'strong'],
      [/(^|[^`])`([^`]+)`$/, 'code'],
      [/(^|[\s(])_([^_\s][^_]*[^_\s]|[^_\s])_$/, 'em'],
      [/(^|[\s(])\*([^*\s][^*]*[^*\s]|[^*\s])\*$/, 'em'],
    ];
    for (const [re, tag] of patterns) {
      const m = text.match(re);
      if (!m) continue;
      this.history.commit();
      this.history.before();
      const start = m.index + m[1].length;
      const rest = node.splitText(r.startOffset);
      node.textContent = text.slice(0, start);
      const el = document.createElement(tag);
      el.textContent = m[2];
      rest.before(el);
      const after = document.createTextNode('\u200B');
      el.after(after);
      const nr = document.createRange(); nr.setStart(after, 1); nr.collapse(true); this.setRange(nr);
      this.history.after();
      return;
    }
  }

  /* ================= paste and drop ================= */

  onPaste(e) {
    if (this.state.readOnly) return;
    const cd = e.clipboardData;
    if (!cd) return;
    e.preventDefault();
    const files = [...(cd.files || [])].filter(f => f.type.startsWith('image/'));
    const html = cd.getData('text/html');
    const text = cd.getData('text/plain');
    this.handleIncoming({ html, text, files, source: 'paste' });
  }

  onDrop(e) {
    if (this.state.readOnly) return;
    const dt = e.dataTransfer;
    if (!dt) return;
    const files = [...(dt.files || [])].filter(f => f.type.startsWith('image/'));
    if (!files.length && !dt.types.includes('text/html')) return;   // let the browser move text inside the editor
    e.preventDefault();
    const pos = document.caretRangeFromPoint?.(e.clientX, e.clientY) || (() => { const p = document.caretPositionFromPoint?.(e.clientX, e.clientY); if (!p) return null; const rr = document.createRange(); rr.setStart(p.offsetNode, p.offset); return rr; })();
    if (pos && this.content.contains(pos.startContainer)) { this.content.focus({ preventScroll: true }); this.setRange(pos); }
    this.handleIncoming({ html: dt.getData('text/html'), text: dt.getData('text/plain'), files, source: 'drop' });
  }

  handleIncoming({ html, text, files, source }) {
    const p = this.options.paste;
    let cancelled = false;
    const event = { html, text, files, source, editor: this, preventDefault: () => { cancelled = true; } };
    this.emit('paste', event);
    if (cancelled) return;
    ({ html, text, files } = event);

    this.restoreRange();
    this.history.before();
    const inPre = this.focusElement()?.closest('pre');

    if (files.length && !html) {
      if (p.images === 'remove' || !this.options.images.enabled) { if (!this.options.images.enabled) this.emit('error', { message: this.labels.imagesOff }); }
      else files.forEach(f => this.insertImageFile(f));
    } else if (inPre || p.mode === 'plain' || !html) {
      if (text) this.insertFragment(inPre ? this.escapeText(text) : textToHtml(text, { autoLink: p.autoLink && this.rules.tags.includes('a') }));
    } else {
      let { html: clean, pendingImages } = cleanPastedHtml(html, p, this.rules);
      if (typeof p.transform === 'function') clean = sanitize(p.transform(clean, { text, editor: this }) ?? clean, this.rules);
      this.insertFragment(clean);
      this.content.querySelectorAll('img[data-ge-pending]').forEach(img => {
        const src = pendingImages[+img.dataset.gePending];
        img.removeAttribute('data-ge-pending');
        if (this.options.images.upload && src) this.uploadInto(img, dataUrlToFile(src));
        else if (!this.options.images.allowDataUrl) img.remove();
      });
    }
    this.ensureStructure();
    this.history.after();
    this.changed();
  }

  escapeText(t) { return t.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c])); }

  /* ================= images ================= */

  async insertImageFile(file) {
    const im = this.options.images;
    if (!im.enabled) { this.emit('error', { message: this.labels.imagesOff }); return null; }
    if (!file.type.startsWith('image/')) return null;
    if (im.maxSize && file.size > im.maxSize) { this.emit('error', { message: this.labels.tooLarge(formatBytes(im.maxSize)), file }); return null; }
    if (!im.upload && !im.allowDataUrl) { this.emit('error', { message: this.labels.imagesOff }); return null; }
    this.restoreRange();
    const img = document.createElement('img');
    img.src = 'data:image/gif;base64,R0lGODlhAQABAAAAACw=';
    img.alt = '';
    this.insertFragment('<span data-ge-marker></span>');
    const marker = this.content.querySelector('span[data-ge-marker]');
    if (marker) marker.replaceWith(img); else this.content.appendChild(img);
    return this.uploadInto(img, file);
  }

  async uploadInto(img, file) {
    const im = this.options.images;
    const preview = URL.createObjectURL(file);
    img.src = preview;
    img.dataset.geUploading = '';
    img.title = this.labels.uploading;
    this.emit('imageUpload', { file, editor: this });
    try {
      let result = im.upload ? await im.upload(file, { editor: this }) : await new Promise((res, rej) => {
        const fr = new FileReader(); fr.onload = () => res(fr.result); fr.onerror = () => rej(fr.error); fr.readAsDataURL(file);
      });
      if (typeof result === 'string') result = { src: result };
      if (!result || !result.src || !isSafeUrl(result.src, this.rules, { image: true })) throw new Error('Upload did not return a usable image URL');
      img.src = result.src;
      img.alt = result.alt || img.alt || '';
      if (result.width) img.setAttribute('width', result.width);
      img.removeAttribute('data-ge-uploading');
      img.removeAttribute('title');
      this.history.after();
      this.changed();
      return img;
    } catch (error) {
      img.remove();
      this.emit('error', { message: this.labels.uploadFailed, error, file });
      this.changed();
      return null;
    } finally {
      setTimeout(() => URL.revokeObjectURL(preview), 2000);
    }
  }

  selectImage(img) {
    this.deselectImage();
    this.selectedImage = img;
    img.setAttribute('data-ge-selected', '');
    const r = document.createRange(); r.selectNode(img); this.setRange(r);
    this.items.imageTools?.open(img);
  }

  deselectImage() {
    if (!this.selectedImage) return;
    this.selectedImage.removeAttribute('data-ge-selected');
    this.selectedImage = null;
    if (this.popover.dataset.kind === 'imageTools') this.closePopover();
  }

  /* ================= tables ================= */

  tableCommand(name) {
    const cell = this.focusElement()?.closest('td,th');
    if (!cell || !this.content.contains(cell)) return;
    this.history.before();
    const table = cell.closest('table');
    let next = cell;
    switch (name) {
      case 'rowAbove': next = addRow(cell, false); break;
      case 'rowBelow': next = addRow(cell, true); break;
      case 'colLeft': next = addColumn(cell, false); break;
      case 'colRight': next = addColumn(cell, true); break;
      case 'deleteRow': next = deleteRow(cell); break;
      case 'deleteCol': next = deleteColumn(cell); break;
      case 'headerRow': toggleHeader(table); next = table.rows[0]?.cells[0]; break;
      case 'deleteTable': { const after = table.nextElementSibling; table.remove(); next = after; break; }
    }
    this.ensureStructure();
    if (next && this.content.contains(next)) this.caretInto(next); else this.caretInto(this.content.lastElementChild || this.content);
    this.history.after();
    this.changed();
    this.updateContextBars();
  }

  /* ================= popovers ================= */

  get popoverOpen() { return !this.popover.hidden; }

  /**
   * Opens a small panel under an anchor element.
   * @param {HTMLElement} anchor
   * @param {HTMLElement|string} body
   * @param {string} kind
   */
  openPopover(anchor, body, kind = '') {
    this.saveRange();
    const p = this.popover;
    p.innerHTML = '';
    if (typeof body === 'string') p.innerHTML = body; else p.appendChild(body);
    p.dataset.kind = kind;
    p.hidden = false;
    this.positionPopover(anchor);
    this.activeAnchor = anchor;
    if (anchor?.classList?.contains('ge-btn')) anchor.setAttribute('aria-expanded', 'true');
    const first = p.querySelector('input:not([type=hidden]),button,select');
    if (first && kind !== 'imageTools' && kind !== 'tableTools') first.focus({ preventScroll: true });
    return p;
  }

  positionPopover(anchor) {
    const p = this.popover, w = this.wrap.getBoundingClientRect();
    const a = anchor.getBoundingClientRect();
    p.style.maxWidth = `${Math.max(220, w.width - 16)}px`;
    const pw = p.offsetWidth;
    const rtl = getComputedStyle(this.wrap).direction === 'rtl';
    let left = (rtl ? a.right - pw : a.left) - w.left;
    left = Math.max(8, Math.min(left, w.width - pw - 8));
    p.style.left = `${left}px`;
    p.style.top = `${a.bottom - w.top + 6}px`;
  }

  closePopover() {
    if (this.popover.hidden) return;
    this.popover.hidden = true;
    this.popover.innerHTML = '';
    this.popover.dataset.kind = '';
    this.activeAnchor?.removeAttribute?.('aria-expanded');
    this.activeAnchor = null;
  }

  updateContextBars() {
    if (this.state.source) return;
    const kind = this.popover.dataset.kind;
    if (this.popoverOpen && kind && kind !== 'tableTools') return;   // don't replace a panel the user is working in
    const el = this.focusElement();
    const cell = el?.closest('td,th');
    if (cell && this.content.contains(cell) && this.options.tables) {
      if (kind !== 'tableTools' || this.popoverTable !== cell.closest('table')) this.items.tableTools?.open(cell.closest('table'));
    } else if (kind === 'tableTools') this.closePopover();
  }

  /* ================= state, modes ================= */

  buttonFor(name) { return this.buttons.find(b => b.item.name === name)?.el; }

  updateToolbar() {
    const disabled = this.state.readOnly || this.state.source;
    for (const { el, item } of this.buttons) {
      el.disabled = disabled && !item.always;
      if (item.toggle) {
        let on = false;
        try { on = item.active ? !!item.active() : this.isActive(item.name); } catch { /* ignore */ }
        el.setAttribute('aria-pressed', String(on));
        el.classList.toggle('ge-active', on);
      }
      if (item.name === 'undo') el.disabled = disabled || !this.history.canUndo;
      if (item.name === 'redo') el.disabled = disabled || !this.history.canRedo;
    }
    if (this.blockSelect) {
      this.blockSelect.disabled = disabled;
      const v = this.blockValue();
      if ([...this.blockSelect.options].some(o => o.value === v)) this.blockSelect.value = v;
    }
  }

  /** Applies the `elements` format to the live content, so what you see is what is saved. */
  applyPresets() {
    for (const [tag, preset] of Object.entries(this.rules.presets || {})) {
      this.content.querySelectorAll(tag).forEach(el => applyPreset(el, preset));
    }
  }

  changed({ immediate = false } = {}) {
    if (Object.keys(this.rules.presets || {}).length) this.applyPresets();
    this.content.classList.toggle('ge-empty', this.isEmpty() && !this.content.querySelector('table,hr') && this.content.querySelectorAll('p,h1,h2,h3,h4,li,pre,blockquote').length <= 1);
    this.updateStatus();
    if (this._booting) { this.syncTextarea(); return; }
    if (this.validation.serverError && !immediate) this.validation.serverError = null;   // the user changed it
    const v = this.options.validateOn;
    if (this.hasRules() || this.validation.shown) {
      if (v === 'input' || this.validation.shown || (v === 'blur' && this.validation.touched)) this.validate();
    }
    this.emit('input', this);
    clearTimeout(this._changeTimer);
    const fire = () => { this.syncTextarea(); this.emit('change', this); };
    if (immediate || !this.options.changeDelay) fire(); else this._changeTimer = setTimeout(fire, this.options.changeDelay);
  }

  updateStatus() {
    const o = this.options;
    if (!o.counter) { this.countEl.textContent = ''; return; }
    const show = o.counter === true ? ['characters', 'html'] : Array.isArray(o.counter) ? o.counter : [o.counter];
    const { words, characters, html } = this.count();
    const parts = [];
    const part = (text, over, title) => {
      const span = document.createElement('span');
      span.textContent = text;
      if (over) span.className = 'ge-over';
      if (title) span.title = title;
      parts.push(span);
    };
    if (show.includes('words') || o.minWords || o.maxWords) part(o.maxWords ? this.t('wordLimit', words, o.maxWords) : this.t('words', words), o.maxWords && words > o.maxWords);
    if (show.includes('characters') || o.maxLength || o.minLength) {
      let text = o.maxLength ? this.t('limit', characters, o.maxLength) : this.t('chars', characters);
      if (o.minLength && characters < o.minLength) text += ` (${this.t('minHint', o.minLength)})`;
      part(text, o.maxLength && characters > o.maxLength);
    }
    if (show.includes('html') || o.maxHtmlLength) {
      part(o.maxHtmlLength ? this.t('htmlLimit', html, o.maxHtmlLength) : this.t('html', html), o.maxHtmlLength && html > o.maxHtmlLength, this.t('htmlHint'));
    }
    this.countEl.replaceChildren(...parts.flatMap((p, i) => (i ? [document.createTextNode(' · '), p] : [p])));
    this.countEl.classList.toggle('ge-over', parts.some(p => p.className === 'ge-over'));
    this.countEl.classList.remove('ge-flash');
  }

  flashLimit() {
    this.countEl.classList.add('ge-over', 'ge-flash');
    clearTimeout(this._flash);
    this._flash = setTimeout(() => this.updateStatus(), 900);
  }

  syncTextarea() {
    if (!this.isTextarea) return;
    const f = this.options.textareaFormat;
    const value = f === 'markdown' ? this.getMarkdown() : f === 'json' ? JSON.stringify(this.getJSON()) : f === 'text' ? this.getText() : this.getHTML();
    if (this.source.value === value) return;
    this.source.value = value;
    this.source.dispatchEvent(new Event('input', { bubbles: true }));   // Livewire, Alpine and Vue listen for this
    this.source.dispatchEvent(new Event('change', { bubbles: true }));
  }

  prettyHtml(html) {
    return html.replace(/<\/(p|h[1-6]|ul|ol|li|blockquote|pre|table|thead|tbody|tr)>/g, '</$1>\n').replace(/<(ul|ol|table|thead|tbody|tr)>/g, '<$1>\n').replace(/<hr>/g, '<hr>\n').replace(/\n{2,}/g, '\n').trim();
  }

  toggleSource(force) {
    const on = force ?? !this.state.source;
    if (on === this.state.source) return on;
    this.closePopover();
    if (on) {
      this.sourceArea.value = this.prettyHtml(this.getHTML());
      this.sourceArea.style.minHeight = `${Math.max(this.content.offsetHeight, 160)}px`;
      this.state.source = true;
      this.content.hidden = true;
      this.sourceArea.hidden = false;
      this.sourceArea.focus();
    } else {
      this.state.source = false;
      const html = this.sourceArea.value;
      this.sourceArea.hidden = true;
      this.content.hidden = false;
      this.setHTML(html);
      this.focus();
    }
    this.wrap.classList.toggle('ge-source-mode', on);
    this.updateToolbar();
    this.emit('source', on);
    return on;
  }

  toggleFullscreen(force) {
    const on = force ?? !this.state.fullscreen;
    this.state.fullscreen = on;
    this.wrap.classList.toggle('ge-fullscreen', on);
    document.documentElement.classList.toggle('ge-noscroll', on);
    const b = this.buttonFor('fullscreen');
    if (b) { b.innerHTML = this.icons[on ? 'exitFullscreen' : 'fullscreen']; b.setAttribute('aria-label', on ? this.labels.exitFullscreen : this.labels.fullscreen); b.title = b.getAttribute('aria-label'); b.setAttribute('aria-pressed', String(on)); }
    this.focus();
    this.emit('fullscreen', on);
    return on;
  }

  setReadOnly(on = true) {
    this.state.readOnly = on;
    this.content.contentEditable = on ? 'false' : 'true';
    this.content.setAttribute('aria-readonly', String(on));
    this.wrap.classList.toggle('ge-readonly', on);
    this.closePopover();
    this.updateToolbar();
    return this;
  }

  setTheme(theme) { this.options.theme = theme; this.wrap.dataset.geTheme = theme; return this; }

  setOptions(partial) {
    // options that can change live; others need a new editor
    if ('theme' in partial) this.setTheme(partial.theme);
    if ('readOnly' in partial) this.setReadOnly(partial.readOnly);
    if ('dir' in partial) this.wrap.dir = partial.dir || '';
    if ('placeholder' in partial) this.content.dataset.placeholder = partial.placeholder;
    if ('paste' in partial) this.options.paste = { ...this.options.paste, ...(typeof partial.paste === 'string' ? { mode: partial.paste } : partial.paste) };
    if ('toolbar' in partial) { this.options.toolbar = partial.toolbar; this.renderToolbar(); this.updateToolbar(); }
    return this;
  }

  addButton(def, { at } = {}) {
    const list = typeof this.options.toolbar === 'string' ? [...(PRESETS[this.options.toolbar] || PRESETS.full)] : [...this.options.toolbar];
    if (at == null) list.push(def); else list.splice(at, 0, def);
    this.options.toolbar = list;
    this.renderToolbar();
    this.updateToolbar();
    return this;
  }

  destroy() {
    this.syncTextarea();
    document.removeEventListener('selectionchange', this._onSel);
    document.removeEventListener('mousedown', this._onDocDown);
    if (this._onSubmit) this.source.form?.removeEventListener('submit', this._onSubmit, true);
    if (this._hadRequired) this.source.setAttribute('required', '');
    document.documentElement.classList.remove('ge-noscroll');
    const html = this.getHTML();
    this.wrap.remove();
    if (this.isTextarea) this.source.hidden = false; else this.source.innerHTML = html;
    delete this.source.ghostEditor;
    this.emit('destroy', this);
    this.listeners = {};
  }
}
