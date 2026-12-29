// Output formats: Markdown (both ways), JSON (both ways) and plain text.

const esc = s => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/* ---------------- HTML -> Markdown ---------------- */

const mdEscape = s => s.replace(/([\\`*_[\]])/g, '\\$1');

function inlineMd(node) {
  let out = '';
  for (const n of node.childNodes) {
    if (n.nodeType === 3) { out += mdEscape(n.textContent.replace(/\s+/g, ' ')); continue; }
    if (n.nodeType !== 1) continue;
    const tag = n.tagName.toLowerCase();
    const inner = () => inlineMd(n);
    const wrap = (mark, s = inner()) => {
      const m = s.match(/^(\s*)([\s\S]*?)(\s*)$/);   // keep spaces outside the markers
      return m[2] ? `${m[1]}${mark}${m[2]}${mark}${m[3]}` : s;
    };
    switch (tag) {
      case 'strong': case 'b': out += wrap('**'); break;
      case 'em': case 'i': out += wrap('_'); break;
      case 's': case 'del': case 'strike': out += wrap('~~'); break;
      case 'code': { const t = n.textContent; const fence = t.includes('`') ? '``' : '`'; out += `${fence}${t}${fence}`; break; }
      case 'a': out += `[${inner()}](${(n.getAttribute('href') || '').replace(/\)/g, '%29')}${n.title ? ` "${n.title}"` : ''})`; break;
      case 'img': out += `![${mdEscape(n.getAttribute('alt') || '')}](${n.getAttribute('src') || ''})`; break;
      case 'br': out += '  \n'; break;
      default: out += inner();
    }
  }
  return out;
}

function listMd(list, depth) {
  const ordered = list.tagName === 'OL';
  let i = Number(list.getAttribute('start')) || 1;
  const lines = [];
  for (const li of list.children) {
    if (li.tagName !== 'LI') continue;
    const marker = ordered ? `${i++}.` : '-';
    const pad = '  '.repeat(depth);
    const nested = [...li.children].filter(c => c.tagName === 'UL' || c.tagName === 'OL');
    const clone = li.cloneNode(true);
    clone.querySelectorAll(':scope > ul, :scope > ol').forEach(n => n.remove());
    lines.push(`${pad}${marker} ${inlineMd(clone).trim()}`);
    for (const sub of nested) lines.push(listMd(sub, depth + 1));
  }
  return lines.join('\n');
}

function tableMd(table) {
  const rows = [...table.querySelectorAll('tr')].map(tr => [...tr.children].map(c => inlineMd(c).trim().replace(/\|/g, '\\|')));
  if (!rows.length) return '';
  const cols = Math.max(...rows.map(r => r.length));
  const line = r => `| ${Array.from({ length: cols }, (_, i) => r[i] ?? '').join(' | ')} |`;
  return [line(rows[0]), `| ${Array(cols).fill('---').join(' | ')} |`, ...rows.slice(1).map(line)].join('\n');
}

function blockMd(el) {
  const tag = el.tagName.toLowerCase();
  if (/^h[1-6]$/.test(tag)) return `${'#'.repeat(+tag[1])} ${inlineMd(el).trim()}`;
  if (tag === 'p') return inlineMd(el).trim();
  if (tag === 'ul' || tag === 'ol') return listMd(el, 0);
  if (tag === 'pre') {
    const lang = el.getAttribute('data-lang') || (el.querySelector('code')?.className.match(/language-(\S+)/) || [])[1] || '';
    return `\`\`\`${lang}\n${el.textContent.replace(/\n$/, '')}\n\`\`\``;
  }
  if (tag === 'blockquote') {
    const inner = [...el.children].length ? blocksMd(el) : inlineMd(el).trim();
    return inner.split('\n').map(l => (l ? `> ${l}` : '>')).join('\n');
  }
  if (tag === 'hr') return '---';
  if (tag === 'table') return tableMd(el);
  return inlineMd(el).trim();
}

function blocksMd(root) {
  const parts = [];
  for (const n of root.childNodes) {
    if (n.nodeType === 1) { const md = blockMd(n); if (md) parts.push(md); }
    else if (n.nodeType === 3 && n.textContent.trim()) parts.push(mdEscape(n.textContent.trim()));
  }
  return parts.join('\n\n');
}

export function htmlToMarkdown(html) {
  const doc = new DOMParser().parseFromString(`<body>${html}`, 'text/html');
  return blocksMd(doc.body).replace(/\n{3,}/g, '\n\n').trim();
}

/* ---------------- Markdown -> HTML ---------------- */

function inlineHtml(text) {
  const codes = [];
  let s = text.replace(/(`+)([\s\S]*?[^`])\1(?!`)/g, (_, f, c) => { codes.push(c.trim()); return `\u0000${codes.length - 1}\u0000`; });
  s = esc(s)
    .replace(/\\([\\`*_[\]~#>|-])/g, (_, c) => `&#${c.charCodeAt(0)};`)
    .replace(/!\[([^\]]*)\]\(([^)\s]+)(?:\s+&quot;(.*?)&quot;)?\)/g, (_, a, u, t) => `<img src="${u}" alt="${a}"${t ? ` title="${t}"` : ''}>`)
    .replace(/\[([^\]]+)\]\(([^)\s]+)(?:\s+&quot;(.*?)&quot;)?\)/g, (_, x, u, t) => `<a href="${u}"${t ? ` title="${t}"` : ''}>${x}</a>`)
    .replace(/&lt;(https?:\/\/[^\s&]+)&gt;/g, '<a href="$1">$1</a>')
    .replace(/\*\*(?=\S)([\s\S]*?\S)\*\*/g, '<strong>$1</strong>')
    .replace(/__(?=\S)([\s\S]*?\S)__/g, '<strong>$1</strong>')
    .replace(/(^|[^\w*])\*(?=\S)([\s\S]*?\S)\*(?!\w)/g, '$1<em>$2</em>')
    .replace(/(^|[^\w])_(?=\S)([\s\S]*?\S)_(?!\w)/g, '$1<em>$2</em>')
    .replace(/~~(?=\S)([\s\S]*?\S)~~/g, '<s>$1</s>')
    .replace(/ {2,}\n|\\\n/g, '<br>');
  return s.replace(/\u0000(\d+)\u0000/g, (_, i) => `<code>${esc(codes[i])}</code>`);
}

function parseList(lines, i) {
  const first = lines[i].match(/^(\s*)([-*+]|\d+[.)])\s+/);
  const indent = first[1].length;
  const ordered = /\d/.test(first[2]);
  const start = ordered ? parseInt(first[2], 10) : 1;
  const items = [];
  while (i < lines.length) {
    const m = lines[i].match(/^(\s*)([-*+]|\d+[.)])\s+(.*)$/);
    if (!m || m[1].length < indent) break;
    if (m[1].length > indent) {   // nested list belongs to the previous item
      const [html, next] = parseList(lines, i);
      if (items.length) items[items.length - 1] += html;
      i = next; continue;
    }
    if (/\d/.test(m[2]) !== ordered) break;
    items.push(inlineHtml(m[3]));
    i++;
  }
  const tag = ordered ? 'ol' : 'ul';
  return [`<${tag}${ordered && start !== 1 ? ` start="${start}"` : ''}>${items.map(x => `<li>${x}</li>`).join('')}</${tag}>`, i];
}

export function markdownToHtml(md) {
  const lines = String(md ?? '').replace(/\r\n?/g, '\n').split('\n');
  const out = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) { i++; continue; }
    let m;
    if ((m = line.match(/^```\s*([\w+-]*)\s*$/))) {
      const code = [];
      i++;
      while (i < lines.length && !/^```\s*$/.test(lines[i])) code.push(lines[i++]);
      i++;
      out.push(`<pre${m[1] ? ` data-lang="${esc(m[1])}"` : ''}><code>${esc(code.join('\n'))}</code></pre>`);
      continue;
    }
    if ((m = line.match(/^(#{1,6})\s+(.*?)\s*#*\s*$/))) { out.push(`<h${m[1].length}>${inlineHtml(m[2])}</h${m[1].length}>`); i++; continue; }
    if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) { out.push('<hr>'); i++; continue; }
    if (/^\s*>/.test(line)) {
      const q = [];
      while (i < lines.length && /^\s*>/.test(lines[i])) q.push(lines[i++].replace(/^\s*>\s?/, ''));
      out.push(`<blockquote>${markdownToHtml(q.join('\n'))}</blockquote>`);
      continue;
    }
    if (/^\s*([-*+]|\d+[.)])\s+/.test(line)) { const [html, next] = parseList(lines, i); out.push(html); i = next; continue; }
    if (/^\s*\|.*\|\s*$/.test(line) && /^\s*\|?\s*:?-{3,}/.test(lines[i + 1] || '')) {
      const cells = l => l.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map(c => inlineHtml(c.trim().replace(/\\\|/g, '|')));
      const head = cells(line);
      i += 2;
      const body = [];
      while (i < lines.length && /^\s*\|.*\|\s*$/.test(lines[i])) body.push(cells(lines[i++]));
      out.push(`<table><thead><tr>${head.map(c => `<th>${c}</th>`).join('')}</tr></thead><tbody>${body.map(r => `<tr>${r.map(c => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table>`);
      continue;
    }
    const para = [];
    while (i < lines.length && lines[i].trim() && !/^(```|#{1,6}\s|\s*>|\s*([-*+]|\d+[.)])\s+)/.test(lines[i])) para.push(lines[i++]);
    out.push(`<p>${inlineHtml(para.join('\n'))}</p>`);
  }
  return out.join('');
}

/* ---------------- JSON ---------------- */

function nodeToJson(n) {
  if (n.nodeType === 3) return { type: 'text', text: n.textContent };
  const attrs = {};
  for (const a of n.attributes) attrs[a.name] = a.value;
  const node = { type: 'element', tag: n.tagName.toLowerCase() };
  if (Object.keys(attrs).length) node.attrs = attrs;
  const children = [...n.childNodes].filter(c => c.nodeType === 1 || c.nodeType === 3).map(nodeToJson);
  if (children.length) node.children = children;
  return node;
}

export function htmlToJson(html) {
  const doc = new DOMParser().parseFromString(`<body>${html}`, 'text/html');
  return { type: 'doc', version: 1, content: [...doc.body.childNodes].filter(c => c.nodeType === 1 || (c.nodeType === 3 && c.textContent.trim())).map(nodeToJson) };
}

export function jsonToHtml(json) {
  const doc = document.implementation.createHTMLDocument('');
  const build = node => {
    if (!node) return doc.createTextNode('');
    if (node.type === 'text') return doc.createTextNode(node.text ?? '');
    if (!/^[a-z][a-z0-9]*$/i.test(node.tag || '')) return doc.createTextNode('');
    const el = doc.createElement(node.tag);
    for (const [k, v] of Object.entries(node.attrs || {})) { try { el.setAttribute(k, v); } catch { /* invalid name */ } }
    for (const c of node.children || []) el.appendChild(build(c));
    return el;
  };
  const wrap = doc.createElement('div');
  for (const n of (json && json.content) || []) wrap.appendChild(build(n));
  return wrap.innerHTML;   // the editor sanitizes this before use
}

/* ---------------- Plain text ---------------- */

export function htmlToText(html) {
  const doc = new DOMParser().parseFromString(`<body>${html}`, 'text/html');
  const parts = [];
  const walk = (node, prefix = '') => {
    for (const n of node.childNodes) {
      if (n.nodeType === 3) { parts.push(n.textContent); continue; }
      if (n.nodeType !== 1) continue;
      const tag = n.tagName;
      if (tag === 'BR') { parts.push('\n'); continue; }
      if (tag === 'LI') parts.push(prefix);
      if (tag === 'TD' || tag === 'TH') { walk(n); parts.push('\t'); continue; }
      walk(n, tag === 'UL' ? '• ' : tag === 'OL' ? '- ' : prefix);
      if (/^(P|H\d|LI|PRE|BLOCKQUOTE|TR|HR|UL|OL|TABLE)$/.test(tag)) parts.push('\n');
    }
  };
  walk(doc.body);
  return parts.join('').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

export function countWords(text) {
  const t = text.trim();
  if (!t) return 0;
  // Latin words by spaces; CJK characters count one each
  const cjk = (t.match(/[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/g) || []).length;
  const rest = t.replace(/[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/g, ' ').split(/\s+/).filter(Boolean).length;
  return cjk + rest;
}
