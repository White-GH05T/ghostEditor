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
  /**
   * Lists always use the editor's own markers: removes bullet characters (•, ✓, ➤, —, emoji…), icon images and
   * typed numbers from list items, and turns Word lists and "• item" paragraphs into real lists.
   */
  normalizeLists: true,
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

/* ---------------- lists ---------------- */

// bullet-like characters: symbols may touch the text, dashes and ASCII need a space after them
const SYMBOLS = '•·◦‣⁃∙●○■□▪▫◆◇◊►▸▹▶➤➢➣➔➜→⇒⇨✓✔✗✘☐☑☒★☆✦✧✱❖⦿⦾⬤⚫⚪»›';
const EMOJI = '\\p{Extended_Pictographic}\\uFE0F?(?:\\u200D\\p{Extended_Pictographic}\\uFE0F?)*';
export const BULLET_RE = new RegExp(`^[\\s\\u00a0\\u200B]*(?:[${SYMBOLS}]|${EMOJI})[\\s\\u00a0]*|^[\\s\\u00a0\\u200B]*[-*+~–—][\\s\\u00a0]+`, 'u');
const PARA_BULLET_RE = new RegExp(`^[\\s\\u00a0]*[${SYMBOLS.replace('»›', '')}][\\s\\u00a0]*\\S`, 'u');
export const NUMBER_RE = /^[\s\u00a0\u200B]*\(?(?:\d{1,3}|[a-z]|[ivxlcdm]{1,6})[.)\]][\s\u00a0]+/i;
const DIGIT_RE = /^[\s\u00a0]*\(?\d{1,3}[.)][\s\u00a0]+\S/;

function isIcon(el) {
  const tag = el.tagName.toUpperCase();
  const cls = typeof el.className === 'string' ? el.className : '';
  if (tag === 'IMG') {
    const w = parseInt(el.getAttribute('width') || el.style.width, 10) || 0;
    const h = parseInt(el.getAttribute('height') || el.style.height, 10) || 0;
    const hint = `${el.getAttribute('src') || ''} ${el.getAttribute('alt') || ''} ${cls}`;
    return (w > 0 && w <= 32) || (h > 0 && h <= 32) || /bullet|icon|marker|check|tick|arrow|emoji|\bdot\b/i.test(hint);
  }
  if (tag === 'SVG') return true;
  if (/material-(icons|symbols)/i.test(cls)) return true;
  return (tag === 'I' || tag === 'SPAN') && !el.textContent.trim() && /(^|[\s-])(fa[srlbd]?|bi|icon|glyphicon|ti|ri|las|lar|lab)([\s-]|$)/i.test(cls);
}

/** The first visible piece of a list item: a text node with content, or an icon element. */
function firstVisible(root) {
  const w = root.ownerDocument.createTreeWalker(root, 1 | 4);   // elements and text
  for (let n = w.nextNode(); n; n = w.nextNode()) {
    if (n.nodeType === 3) { if (n.data.replace(/[\s\u00a0\u200B]/g, '')) return n; continue; }
    if (n.tagName === 'UL' || n.tagName === 'OL') return null;
    if (isIcon(n)) return n;
  }
  return null;
}

const LONE_MARKER_RE = /^[\s\u00a0\u200B]*[-*+~–—][\s\u00a0]*$/;   // "<span>–</span> text": a dash on its own

function stripMarker(li, patterns) {
  let removed = false;
  for (let guard = 0; guard < 6; guard++) {
    const n = firstVisible(li);
    if (!n) return;
    if (n.nodeType === 1) { n.remove(); removed = true; continue; }   // icon image or icon font
    const re = [LONE_MARKER_RE, ...patterns].find(r => r.test(n.data));
    if (re) { n.data = n.data.replace(re, ''); removed = true; }
    if (removed && !n.data.replace(/[\s\u00a0\u200B]/g, '')) { n.remove(); continue; }
    if (removed) n.data = n.data.replace(/^[\s\u00a0\u200B]+/, '');   // no space left where the marker was
    return;
  }
}

/** Word's lists are paragraphs with mso-list styles and the marker in a hidden span. */
function convertWordLists(doc) {
  const isItem = el => el && el.tagName === 'P' && (/mso-list:\s*l\d/i.test(el.getAttribute('style') || '') || /^MsoListParagraph/i.test(el.className));
  const done = new Set();
  for (const start of [...doc.querySelectorAll('p')].filter(isItem)) {
    if (done.has(start)) continue;
    const run = [start];
    for (let n = start.nextElementSibling; isItem(n); n = n.nextElementSibling) run.push(n);
    const stack = [];
    let anchor = start;
    for (const p of run) {
      done.add(p);
      const level = Number(((p.getAttribute('style') || '').match(/level(\d+)/i) || [])[1]) || 1;
      const markerEl = [...p.querySelectorAll('span[style]')].find(x => /mso-list:\s*ignore/i.test(x.getAttribute('style')));
      const marker = (markerEl ? markerEl.textContent : '').replace(/\u00a0/g, ' ').trim();
      markerEl?.remove();
      const ordered = /^\(?(\d+|[a-z]{1,4})[.)]/i.test(marker);
      while (stack.length > level) stack.pop();
      while (stack.length < level) {
        const list = doc.createElement(ordered ? 'ol' : 'ul');
        if (stack.length) {
          const parent = stack[stack.length - 1];
          let last = parent.lastElementChild;
          if (!last) { last = doc.createElement('li'); parent.appendChild(last); }
          last.appendChild(list);
        } else anchor.before(list);
        stack.push(list);
      }
      const li = doc.createElement('li');
      li.append(...p.childNodes);
      stack[stack.length - 1].appendChild(li);
      if (p === anchor) anchor = stack[0];
      p.remove();
    }
  }
  doc.querySelectorAll('span[style]').forEach(x => { if (/mso-list:\s*ignore/i.test(x.getAttribute('style'))) x.remove(); });
}

/** "• item" paragraphs, or lines separated by <br>, become real lists. */
function convertTextLists(doc) {
  for (const p of [...doc.querySelectorAll('p')]) {
    if (!p.querySelector('br') || p.closest('li,td,th')) continue;
    const lines = [[]];
    for (const n of [...p.childNodes]) { if (n.nodeName === 'BR') lines.push([]); else lines[lines.length - 1].push(n); }
    const texts = lines.map(l => l.map(n => n.textContent).join('')).filter(t => t.trim());
    if (texts.length < 2 || !(texts.every(t => PARA_BULLET_RE.test(t)) || texts.every(t => DIGIT_RE.test(t)))) continue;
    for (const l of lines) { if (!l.some(n => n.textContent.trim())) continue; const np = doc.createElement('p'); np.append(...l); p.before(np); }
    p.remove();
  }
  const kind = p => (PARA_BULLET_RE.test(p.textContent) ? 'ul' : DIGIT_RE.test(p.textContent) ? 'ol' : null);
  const ps = [...doc.querySelectorAll('p')].filter(p => !p.closest('li,td,th,blockquote'));
  for (let i = 0; i < ps.length; i++) {
    const p = ps[i];
    if (!p.isConnected) continue;
    const k = kind(p);
    if (!k) continue;
    const run = [p];
    for (let n = p.nextElementSibling; n && n.tagName === 'P' && kind(n) === k; n = n.nextElementSibling) run.push(n);
    if (k === 'ol' && run.length < 2) continue;   // a single "1. Introduction" line stays a paragraph
    const list = doc.createElement(k);
    p.before(list);
    for (const item of run) { const li = doc.createElement('li'); li.append(...item.childNodes); list.appendChild(li); item.remove(); }
  }
}

/** Makes pasted lists use the editor's own markers only. */
export function normalizeLists(doc) {
  convertWordLists(doc);
  convertTextLists(doc);
  // a bulleted list whose items are all numbered "1." "2." is really a numbered list
  for (const ul of [...doc.querySelectorAll('ul')]) {
    const items = [...ul.children].filter(c => c.tagName === 'LI');
    if (items.length && items.every(li => DIGIT_RE.test(firstVisible(li)?.data || ''))) {
      const ol = doc.createElement('ol');
      ol.append(...ul.childNodes);
      ul.replaceWith(ol);
    }
  }
  for (const li of doc.querySelectorAll('li')) {
    const ordered = li.parentElement && li.parentElement.tagName === 'OL';
    stripMarker(li, ordered ? [NUMBER_RE, BULLET_RE] : [BULLET_RE, DIGIT_RE.test(firstVisible(li)?.data || '') ? NUMBER_RE : /$^/]);
    li.removeAttribute('value');
  }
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
  if (o.normalizeLists && o.mode !== 'plain') normalizeLists(doc);   // before Word's styles are removed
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
