// Paste and drop handling: turns clipboard content into clean HTML according to the paste options.
import { sanitizeNode, mergeRules } from './sanitize.js';

export const DEFAULT_PASTE = {
  /** 'clean' keeps structure and basic formatting, 'plain' keeps text only, 'keep' keeps everything the rules allow. */
  mode: 'clean',
  /** What to do with pasted images: 'keep', 'remove' or 'upload' (sends them through images.upload). */
  images: 'upload',
  keepStyles: false,
  keepClasses: false,
  keepLinks: true,
  keepHeadings: true,
  keepTables: true,
  keepLists: true,
  /** Turn pasted plain-text URLs into links. */
  autoLink: true,
  /** Last chance to change the cleaned HTML: (html, { text, editor }) => html */
  transform: null,
};

const escapeHtml = s => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const URL_RE = /\b(https?:\/\/[^\s<>"']+[^\s<>"'.,;:!?)\]])/g;

/** Converts plain text to paragraphs, keeping single line breaks. */
export function textToHtml(text, { autoLink = true } = {}) {
  const linkify = s => (autoLink ? s.replace(URL_RE, u => `<a href="${u}">${u}</a>`) : s);
  return text.replace(/\r\n?/g, '\n').split(/\n{2,}/)
    .map(block => block.trim() ? `<p>${linkify(escapeHtml(block)).replace(/\n/g, '<br>')}</p>` : '')
    .join('');
}

/** Converts presentational markup from Word and Google Docs into semantic tags before sanitizing. */
function normalizeOfficeMarkup(doc) {
  // Google Docs wraps everything in <b style="font-weight:normal" id="docs-internal-guid-…">
  doc.querySelectorAll('b[id^="docs-internal-guid"]').forEach(b => { b.replaceWith(...b.childNodes); });
  // Word conditional comments and namespaced tags
  doc.querySelectorAll('*').forEach(el => { if (el.tagName.includes(':')) el.remove(); });

  for (const span of doc.querySelectorAll('span[style]')) {
    const st = span.style;
    let node = span;
    const wrap = tag => { const w = doc.createElement(tag); node.replaceWith(w); w.appendChild(node); node = w; };
    if (/^(bold|[6-9]00)$/.test(st.fontWeight)) wrap('strong');
    if (st.fontStyle === 'italic') wrap('em');
    if (/underline/.test(st.textDecorationLine || st.textDecoration)) wrap('u');
    if (/line-through/.test(st.textDecorationLine || st.textDecoration)) wrap('s');
    if (st.verticalAlign === 'super') wrap('sup');
    if (st.verticalAlign === 'sub') wrap('sub');
  }
  // Google Docs puts <p> inside <li>; flatten them so list items stay single-line
  doc.querySelectorAll('li > p').forEach(p => { p.replaceWith(...p.childNodes); });
}

/**
 * Cleans pasted HTML.
 * @returns {{ html: string, images: HTMLImageElement[] }} images that need uploading (data: URLs) when images = 'upload'
 */
export function cleanPastedHtml(html, pasteOptions, baseRules) {
  const o = { ...DEFAULT_PASTE, ...pasteOptions };
  const doc = new DOMParser().parseFromString(html, 'text/html');
  normalizeOfficeMarkup(doc);

  let tags = [...baseRules.tags];
  const drop = list => { tags = tags.filter(t => !list.includes(t)); };
  if (o.mode === 'clean') drop(['span', 'mark']);          // colours from other apps rarely fit
  if (!o.keepLinks) drop(['a']);
  if (!o.keepHeadings) drop(['h1', 'h2', 'h3', 'h4', 'h5', 'h6']);
  if (!o.keepTables) drop(['table', 'thead', 'tbody', 'tr', 'th', 'td']);
  if (!o.keepLists) drop(['ul', 'ol', 'li']);
  if (o.images === 'remove') drop(['img']);

  const rules = mergeRules(baseRules, {
    tags,
    styles: o.keepStyles || o.mode === 'keep' ? baseRules.styles : { img: baseRules.styles.img || [] },
    classes: o.keepClasses || o.mode === 'keep' ? baseRules.classes : [],
  });
  if (!o.keepTables) {
    // turn cells into readable text instead of dropping them
    doc.querySelectorAll('td, th').forEach(c => c.append(' '));
    doc.querySelectorAll('tr').forEach(r => { const p = doc.createElement('p'); p.append(...r.childNodes); r.replaceWith(p); });
  }
  sanitizeNode(doc.body, rules);

  // collapse empty paragraphs that office apps add between blocks
  doc.querySelectorAll('p').forEach(p => { if (!p.textContent.trim() && !p.querySelector('img,br')) p.remove(); });

  const pending = o.images === 'upload' ? [...doc.querySelectorAll('img[src^="data:"]')] : [];
  pending.forEach((img, i) => img.setAttribute('data-ge-pending', String(i)));
  return { html: doc.body.innerHTML, pendingImages: pending.map(img => img.getAttribute('src')) };
}

/** Turns a data: URL into a File so it can go through the upload hook. */
export function dataUrlToFile(dataUrl, name = 'pasted-image') {
  const [head, b64] = dataUrl.split(',');
  const type = (head.match(/^data:([^;]+)/) || [])[1] || 'image/png';
  const bytes = Uint8Array.from(atob(b64), c => c.charCodeAt(0));   // no fetch(), so a strict CSP can't block it
  const ext = (type.split('/')[1] || 'png').replace('jpeg', 'jpg');
  return new File([bytes], `${name}.${ext}`, { type });
}
