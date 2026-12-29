// Whitelist HTML sanitizer. Every element that reaches the editor or leaves it goes through here,
// so the rules below decide exactly which tags, attributes, styles and links are allowed.

/** Tags removed together with everything inside them. */
const DROP = new Set(['script', 'style', 'iframe', 'object', 'embed', 'link', 'meta', 'title', 'head', 'noscript',
  'template', 'form', 'input', 'button', 'select', 'option', 'textarea', 'svg', 'math', 'canvas', 'frame', 'frameset',
  'applet', 'base', 'audio', 'video', 'source', 'track', 'xml', 'o:p']);

/** Tags renamed to their semantic equivalent. */
const RENAME = { b: 'strong', i: 'em', strike: 's', del: 's', ins: 'u', dir: 'ul', menu: 'ul' };

/** Container tags turned into paragraphs when they only hold inline content, unwrapped otherwise. */
const CONTAINERS = new Set(['div', 'section', 'article', 'header', 'footer', 'main', 'aside', 'nav', 'center', 'address', 'figure', 'figcaption', 'dl', 'dt', 'dd']);

const BLOCKS = new Set(['p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'blockquote', 'pre', 'ul', 'ol', 'li', 'table', 'thead', 'tbody', 'tfoot', 'tr', 'td', 'th', 'hr',
  ...CONTAINERS]);

export const DEFAULT_RULES = {
  tags: ['p', 'br', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'strong', 'em', 'u', 's', 'code', 'sub', 'sup', 'mark', 'span',
    'a', 'img', 'ul', 'ol', 'li', 'blockquote', 'pre', 'hr', 'table', 'thead', 'tbody', 'tr', 'th', 'td'],
  attributes: {
    a: ['href', 'title', 'target', 'rel'],
    img: ['src', 'alt', 'title', 'width', 'height', 'data-align'],
    ol: ['start'],
    td: ['colspan', 'rowspan'],
    th: ['colspan', 'rowspan', 'scope'],
    pre: ['data-lang'],
    '*': ['dir'],
  },
  /** CSS properties kept in style="" (only on these tags). */
  styles: {
    '*': ['text-align'],
    span: ['color', 'background-color'],
    mark: ['background-color'],
    img: ['width'],
  },
  /** Kept class names, e.g. ['highlight', /^language-/]. Classes are removed by default. */
  classes: [/^language-/],
  protocols: ['http', 'https', 'mailto', 'tel'],
  allowDataImages: true,
  /** Per-tag hooks: (element) => element | false. Return false to remove it. '*' runs for every element. */
  transform: {},
  /** Fixed styles per tag, from the editor's `elements` option: { tag: { style, classes, attrs } }. */
  presets: {},
};

export function mergeRules(base, extra = {}) {
  const out = { ...base, ...extra };
  for (const key of ['attributes', 'styles', 'transform', 'presets']) out[key] = { ...base[key], ...(extra[key] || {}) };
  return out;
}

const SAFE_STYLE_VALUE = /^[#\w\s.,%()+-]*$/;

function cleanStyle(el, tag, rules) {
  const allowed = new Set([...(rules.styles['*'] || []), ...(rules.styles[tag] || [])]);
  const kept = [];
  for (const prop of [...el.style]) {
    const value = el.style.getPropertyValue(prop).trim();
    if (allowed.has(prop) && SAFE_STYLE_VALUE.test(value) && !/url|expression/i.test(value)) kept.push(`${prop}: ${value}`);
  }
  if (kept.length) el.setAttribute('style', kept.join('; '));
  else el.removeAttribute('style');
}

export function isSafeUrl(url, rules, { image = false } = {}) {
  const value = String(url || '').trim().replace(/[\u0000-\u001F\u007F\s]+/g, '');
  if (!value) return false;
  if (image && rules.allowDataImages && /^data:image\/(png|jpe?g|gif|webp|avif|bmp);base64,/i.test(value)) return true;
  if (image && /^blob:/i.test(value)) return true;
  const m = value.match(/^([a-z][a-z0-9+.-]*):/i);
  if (!m) return true;   // relative URLs, anchors and protocol-relative links
  return rules.protocols.includes(m[1].toLowerCase());
}

/** Turns the editor's `elements` option into presets: { h2: { style: 'font-size:24px', class: 'title', attrs: {} } }. */
export function normalizePresets(elements = {}) {
  const out = {};
  const kebab = k => k.replace(/[A-Z]/g, m => `-${m.toLowerCase()}`);
  for (const [keys, value] of Object.entries(elements || {})) {
    if (value === false || value == null) continue;
    const v = typeof value === 'string' ? { style: value } : value;
    const style = typeof v.style === 'object' && v.style ? Object.entries(v.style).map(([k, x]) => `${kebab(k)}: ${x}`).join('; ') : (v.style || '');
    const classes = (Array.isArray(v.class) ? v.class : String(v.class || v.className || '').split(/\s+/)).filter(Boolean);
    const attrs = {};
    for (const [k, x] of Object.entries(v.attrs || {})) if (!/^on/i.test(k) && k !== 'style' && k !== 'class') attrs[k] = String(x);
    for (const tag of keys.split(',').map(t => t.trim().toLowerCase()).filter(Boolean)) out[tag] = { style, classes, attrs };
  }
  return out;
}

/** Applies a preset: its style properties win over the element's own, its classes and attributes are added. */
export function applyPreset(el, preset) {
  if (!preset) return;
  if (preset.style) {
    const tmp = el.ownerDocument.createElement('span');
    tmp.setAttribute('style', preset.style);
    for (const prop of [...tmp.style]) {
      const value = tmp.style.getPropertyValue(prop), prio = tmp.style.getPropertyPriority(prop);
      if (el.style.getPropertyValue(prop) !== value || el.style.getPropertyPriority(prop) !== prio) el.style.setProperty(prop, value, prio);
    }
  }
  for (const c of preset.classes || []) if (!el.classList.contains(c)) el.classList.add(c);
  for (const [k, v] of Object.entries(preset.attrs || {})) if (el.getAttribute(k) !== v) el.setAttribute(k, v);
}

function hasBlockChild(el) {
  return [...el.children].some(c => BLOCKS.has(c.tagName.toLowerCase()));
}

function rename(el, tag) {
  const doc = el.ownerDocument;
  const n = doc.createElement(tag);
  for (const a of el.attributes) n.setAttribute(a.name, a.value);
  while (el.firstChild) n.appendChild(el.firstChild);
  el.replaceWith(n);
  return n;
}

function unwrap(el) {
  const parent = el.parentNode;
  while (el.firstChild) parent.insertBefore(el.firstChild, el);
  el.remove();
}

function cleanElement(el, rules, allowedTags) {
  let tag = el.tagName.toLowerCase();
  if (DROP.has(tag) || tag.includes(':')) { el.remove(); return; }

  // children first, so unwrapping a parent sees cleaned content
  for (const child of [...el.childNodes]) {
    if (child.nodeType === 1) cleanElement(child, rules, allowedTags);
    else if (child.nodeType !== 3) child.remove();   // comments, processing instructions
  }
  if (!el.parentNode) return;

  if (RENAME[tag] && allowedTags.has(RENAME[tag])) { el = rename(el, RENAME[tag]); tag = RENAME[tag]; }
  if (CONTAINERS.has(tag) && !allowedTags.has(tag)) {
    if (!hasBlockChild(el) && allowedTags.has('p') && el.parentNode.nodeType === 1 && !/^(P|LI|TD|TH|H\d|PRE)$/.test(el.parentNode.tagName)) {
      el = rename(el, 'p'); tag = 'p';
    } else { unwrap(el); return; }
  }
  if (!allowedTags.has(tag)) { unwrap(el); return; }

  // attributes
  const allowedAttrs = new Set([...(rules.attributes['*'] || []), ...(rules.attributes[tag] || [])]);
  for (const { name } of [...el.attributes]) {
    if (name === 'style' || name === 'class') continue;
    if (!allowedAttrs.has(name) || name.startsWith('on')) el.removeAttribute(name);
  }
  if (el.hasAttribute('style')) cleanStyle(el, tag, rules);
  if (el.hasAttribute('class')) {
    const keep = [...el.classList].filter(c => rules.classes.some(r => (r instanceof RegExp ? r.test(c) : r === c)));
    if (keep.length) el.setAttribute('class', keep.join(' ')); else el.removeAttribute('class');
  }
  if (tag === 'a') {
    if (el.hasAttribute('href') && !isSafeUrl(el.getAttribute('href'), rules)) el.removeAttribute('href');
    if (el.getAttribute('target') === '_blank') el.setAttribute('rel', 'noopener noreferrer');
    else el.removeAttribute('target');
  }
  if (tag === 'img') {
    if (!isSafeUrl(el.getAttribute('src'), rules, { image: true })) { el.remove(); return; }
  }
  const preset = rules.presets && rules.presets[tag];
  if (preset) applyPreset(el, preset);   // your fixed format replaces whatever the source had
  if (tag === 'span' && !el.attributes.length) { unwrap(el); return; }

  for (const hook of [rules.transform[tag], rules.transform['*']]) {
    if (typeof hook !== 'function' || !el.parentNode) continue;
    const result = hook(el);
    if (result === false) { el.remove(); return; }
    if (result && result !== el && result.nodeType) { el.replaceWith(result); el = result; }
  }
}

/** Wraps loose inline content at the top level into paragraphs. */
function wrapLooseInline(body, allowedTags) {
  if (!allowedTags.has('p')) return;
  let p = null;
  for (const node of [...body.childNodes]) {
    const isBlock = node.nodeType === 1 && BLOCKS.has(node.tagName.toLowerCase());
    const isBlank = node.nodeType === 3 && !node.textContent.trim();
    if (isBlock) { p = null; continue; }
    if (isBlank && !p) { node.remove(); continue; }
    if (node.nodeType === 1 && node.tagName === 'BR' && !p) { node.remove(); continue; }
    if (!p) { p = body.ownerDocument.createElement('p'); node.before(p); }
    p.appendChild(node);
  }
}

/**
 * Cleans an HTML string. Returns safe HTML.
 * @param {string} html
 * @param {object} [rules] see DEFAULT_RULES
 */
export function sanitize(html, rules = DEFAULT_RULES) {
  const doc = new DOMParser().parseFromString(`<!doctype html><body>${html ?? ''}`, 'text/html');
  sanitizeNode(doc.body, rules);
  return doc.body.innerHTML;
}

/** Sanitizes the children of a DOM node in place. */
export function sanitizeNode(root, rules = DEFAULT_RULES) {
  const allowedTags = new Set(rules.tags);
  for (const child of [...root.childNodes]) {
    if (child.nodeType === 1) cleanElement(child, rules, allowedTags);
    else if (child.nodeType !== 3) child.remove();
  }
  wrapLooseInline(root, allowedTags);
  return root;
}
