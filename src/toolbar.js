// Toolbar items and their panels. Each item: { name, label, icon, toggle?, menu?, run(button), active?() }.

export const PRESETS = {
  full: ['undo', 'redo', '|', 'block', '|', 'bold', 'italic', 'underline', 'strike', 'code', '|', 'color', 'highlight', '|',
    'link', 'image', 'table', 'hr', '|', 'bulletList', 'orderedList', 'blockquote', 'codeBlock', '|', 'align', '|',
    'subscript', 'superscript', 'clear', '|', 'source', 'fullscreen'],
  basic: ['block', '|', 'bold', 'italic', 'underline', '|', 'link', 'bulletList', 'orderedList', 'blockquote', '|', 'undo', 'redo'],
  minimal: ['bold', 'italic', 'link', 'bulletList'],
  none: [],
};

const h = (tag, attrs = {}, ...children) => {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'on') for (const [ev, fn] of Object.entries(v)) el.addEventListener(ev, fn);
    else if (k === 'html') el.innerHTML = v;
    else if (v !== false && v != null) el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...children.filter(c => c != null));
  return el;
};

export function buildItems(ed) {
  const L = ed.labels, I = ed.icons, o = ed.options;
  const simple = (name, extra = {}) => ({ name, label: L[name], icon: name, toggle: true, run: () => ed.exec(name), ...extra });

  const items = {
    undo: { name: 'undo', label: L.undo, icon: 'undo', shortcut: 'Mod+Z', run: () => ed.exec('undo') },
    redo: { name: 'redo', label: L.redo, icon: 'redo', shortcut: isMacShift(), run: () => ed.exec('redo') },
    bold: simple('bold', { shortcut: 'Mod+B' }),
    italic: simple('italic', { shortcut: 'Mod+I' }),
    underline: simple('underline', { shortcut: 'Mod+U' }),
    strike: simple('strike', { shortcut: 'Mod+Shift+X' }),
    code: simple('code', { shortcut: 'Mod+E' }),
    subscript: simple('subscript'),
    superscript: simple('superscript'),
    bulletList: simple('bulletList', { shortcut: 'Mod+Shift+8' }),
    orderedList: simple('orderedList', { shortcut: 'Mod+Shift+7' }),
    indent: { name: 'indent', label: L.indent, icon: 'indent', run: () => ed.exec('indent') },
    outdent: { name: 'outdent', label: L.outdent, icon: 'outdent', run: () => ed.exec('outdent') },
    blockquote: simple('blockquote', { available: () => o.blocks.includes('blockquote') }),
    codeBlock: simple('codeBlock', { available: () => o.blocks.includes('pre') }),
    hr: { name: 'hr', label: L.hr, icon: 'hr', run: () => ed.exec('hr') },
    clear: { name: 'clear', label: L.clear, icon: 'clear', run: () => ed.exec('clear') },
    source: { name: 'source', label: L.source, icon: 'source', toggle: true, always: true, run: () => ed.exec('source'), active: () => ed.state.source },
    fullscreen: { name: 'fullscreen', label: L.fullscreen, icon: 'fullscreen', toggle: true, always: true, run: () => ed.exec('fullscreen'), active: () => ed.state.fullscreen },

    block: {
      name: 'block', type: 'select', label: L.block,
      options: () => o.blocks.map(b => [b, { p: L.paragraph, h1: L.h1, h2: L.h2, h3: L.h3, h4: L.h4, h5: 'Heading 5', h6: 'Heading 6', blockquote: L.blockquote, pre: L.codeBlock }[b] || b]),
      run: v => ed.exec('block', v),
    },

    link: {
      name: 'link', label: L.link, icon: 'link', toggle: true, menu: true, shortcut: 'Mod+K',
      run: btn => {
        if (ed.popover.dataset.kind === 'link') { ed.closePopover(); return; }
        const a = ed.focusElement()?.closest('a');
        const url = h('input', { type: 'text', class: 'ge-input', inputmode: 'url', placeholder: 'https://', value: a?.getAttribute('href') || '', 'aria-label': L.url, dir: 'ltr' });
        const tab = h('input', { type: 'checkbox', checked: a ? a.target === '_blank' : o.links.newTab });
        const err = h('p', { class: 'ge-error', role: 'alert', hidden: true });
        const apply = () => {
          ed.closePopover();
          ed.restoreRange();
          if (!url.value.trim()) { if (a) ed.exec('unlink'); return; }
          if (!ed.normalizeUrl(url.value)) { ed.openPopover(btn, form, 'link'); err.textContent = L.badUrl; err.hidden = false; url.focus(); return; }
          ed.exec('link', url.value, { newTab: tab.checked });
        };
        const form = h('form', { class: 'ge-form', on: { submit: e => { e.preventDefault(); apply(); } } },
          h('label', { class: 'ge-label' }, L.url, url),
          h('label', { class: 'ge-check' }, tab, ' ', L.newTab),
          err,
          h('div', { class: 'ge-actions' },
            a ? h('button', { type: 'button', class: 'ge-b ge-b-ghost', on: { click: () => { ed.closePopover(); ed.exec('unlink'); } } }, L.remove) : null,
            a?.href ? h('a', { class: 'ge-b ge-b-ghost', href: a.href, target: '_blank', rel: 'noopener noreferrer' }, L.open) : null,
            h('button', { type: 'submit', class: 'ge-b' }, L.apply)));
        ed.openPopover(btn, form, 'link');
      },
      active: () => ed.isActive('link'),
    },

    image: {
      name: 'image', label: L.image, icon: 'image', menu: true, available: () => o.images.enabled,
      run: btn => {
        if (ed.popover.dataset.kind === 'image') { ed.closePopover(); return; }
        const canUpload = !!(o.images.upload || o.images.allowDataUrl);
        const url = h('input', { type: 'text', class: 'ge-input', inputmode: 'url', placeholder: 'https://', 'aria-label': L.imageUrl, dir: 'ltr' });
        const alt = h('input', { type: 'text', class: 'ge-input', 'aria-label': L.altText });
        const form = h('form', { class: 'ge-form', on: { submit: e => {
          e.preventDefault();
          const src = ed.normalizeUrl(url.value);
          if (!src) { url.focus(); return; }
          ed.closePopover(); ed.restoreRange(); ed.exec('image', src, { alt: alt.value });
        } } },
          canUpload ? h('button', { type: 'button', class: 'ge-b ge-b-wide', on: { click: () => ed.fileInput.click() } }, L.imageUpload) : null,
          o.images.allowUrl ? h('label', { class: 'ge-label' }, L.imageUrl, url) : null,
          o.images.allowUrl ? h('label', { class: 'ge-label' }, L.altText, alt) : null,
          o.images.allowUrl ? h('div', { class: 'ge-actions' }, h('button', { type: 'submit', class: 'ge-b' }, L.insert)) : null);
        ed.openPopover(btn, form, 'image');
      },
    },

    color: colorItem(ed, 'color', o.colors),
    highlight: colorItem(ed, 'highlight', o.highlights),

    align: {
      name: 'align', label: L.align, icon: 'alignLeft', menu: true,
      run: btn => {
        if (ed.popover.dataset.kind === 'align') { ed.closePopover(); return; }
        const row = h('div', { class: 'ge-row', role: 'group', 'aria-label': L.align },
          ...['left', 'center', 'right', 'justify'].map(v => {
            const name = `align${v[0].toUpperCase()}${v.slice(1)}`;
            return h('button', { type: 'button', class: `ge-icon-btn${ed.isActive('align', v) ? ' ge-active' : ''}`, 'aria-label': L[name], title: L[name], html: I[name],
              on: { mousedown: e => e.preventDefault(), click: () => { ed.closePopover(); ed.exec('align', v); } } });
          }));
        ed.openPopover(btn, row, 'align');
      },
    },

    table: {
      name: 'table', label: L.table, icon: 'table', menu: true, available: () => o.tables,
      run: btn => {
        if (ed.popover.dataset.kind === 'table') { ed.closePopover(); return; }
        const size = 8;
        const caption = h('p', { class: 'ge-caption', 'aria-live': 'polite' }, L.tableSize(3, 3));
        const grid = h('div', { class: 'ge-grid', role: 'grid', 'aria-label': L.table });
        const mark = (r, c) => {
          grid.querySelectorAll('button').forEach(b => b.classList.toggle('ge-on', +b.dataset.r <= r && +b.dataset.c <= c));
          caption.textContent = L.tableSize(r, c);
        };
        for (let r = 1; r <= size; r++) for (let c = 1; c <= size; c++) {
          grid.appendChild(h('button', { type: 'button', 'data-r': r, 'data-c': c, 'aria-label': L.tableSize(r, c), tabindex: r === 1 && c === 1 ? 0 : -1,
            on: {
              mouseenter: () => mark(r, c), focus: () => mark(r, c), mousedown: e => e.preventDefault(),
              click: () => { ed.closePopover(); ed.exec('table', { rows: r, cols: c }); },
              keydown: e => {
                const d = { ArrowRight: [0, 1], ArrowLeft: [0, -1], ArrowDown: [1, 0], ArrowUp: [-1, 0] }[e.key];
                if (!d) return;
                e.preventDefault();
                const nr = Math.min(size, Math.max(1, r + d[0])), nc = Math.min(size, Math.max(1, c + d[1]));
                grid.querySelector(`[data-r="${nr}"][data-c="${nc}"]`)?.focus();
              },
            } }));
        }
        ed.openPopover(btn, h('div', {}, grid, caption), 'table');
        mark(3, 3);
      },
    },

    tableTools: {
      name: 'tableTools', label: L.table,
      open: table => {
        const anchor = table;
        const tool = (cmd, icon, label) => h('button', { type: 'button', class: `ge-icon-btn${cmd === 'deleteTable' ? ' ge-danger' : ''}`, 'aria-label': label, title: label, html: I[icon],
          on: { mousedown: e => e.preventDefault(), click: () => ed.tableCommand(cmd) } });
        const bar = h('div', { class: 'ge-row', role: 'toolbar', 'aria-label': L.table },
          tool('rowAbove', 'rowAbove', L.rowAbove), tool('rowBelow', 'rowBelow', L.rowBelow),
          tool('colLeft', 'colLeft', L.colLeft), tool('colRight', 'colRight', L.colRight),
          h('span', { class: 'ge-sep' }),
          tool('deleteRow', 'delRow', L.deleteRow), tool('deleteCol', 'delCol', L.deleteCol),
          tool('headerRow', 'headerRow', L.headerRow), tool('deleteTable', 'trash', L.deleteTable));
        ed.popoverTable = table;
        const p = ed.openPopover(anchor, bar, 'tableTools');
        // sit above the table
        const w = ed.wrap.getBoundingClientRect(), a = table.getBoundingClientRect();
        p.style.top = `${Math.max(4, a.top - w.top - p.offsetHeight - 6)}px`;
      },
    },

    imageTools: {
      name: 'imageTools', label: L.image,
      open: img => {
        const set = fn => { ed.history.before(); fn(); ed.history.after(); ed.changed(); ed.selectImage(img); };
        const widthBtn = (label, v) => h('button', { type: 'button', class: `ge-chip${(img.style.width || '') === (v || '') ? ' ge-active' : ''}`,
          on: { mousedown: e => e.preventDefault(), click: () => set(() => { if (v) img.style.width = v; else img.style.removeProperty('width'); if (!img.getAttribute('style')) img.removeAttribute('style'); }) } }, label);
        const alignBtn = (v, icon, label) => h('button', { type: 'button', class: `ge-icon-btn${(img.dataset.align || '') === v ? ' ge-active' : ''}`, 'aria-label': label, title: label, html: I[icon],
          on: { mousedown: e => e.preventDefault(), click: () => set(() => { if (img.dataset.align === v) img.removeAttribute('data-align'); else img.dataset.align = v; }) } });
        const alt = h('input', { type: 'text', class: 'ge-input', value: img.getAttribute('alt') || '', 'aria-label': L.altText, placeholder: L.altText,
          on: { change: () => { ed.history.before(); img.alt = alt.value; ed.history.after(); ed.changed(); } } });
        const bar = h('div', { class: 'ge-stack' },
          h('div', { class: 'ge-row', role: 'group', 'aria-label': L.width },
            widthBtn('25%', '25%'), widthBtn('50%', '50%'), widthBtn('75%', '75%'), widthBtn('100%', '100%'), widthBtn(L.original, ''),
            h('span', { class: 'ge-sep' }),
            alignBtn('left', 'alignLeft', L.alignLeft), alignBtn('center', 'alignCenter', L.alignCenter), alignBtn('right', 'alignRight', L.alignRight),
            h('span', { class: 'ge-sep' }),
            h('button', { type: 'button', class: 'ge-icon-btn ge-danger', 'aria-label': L.remove, title: L.remove, html: I.trash,
              on: { click: () => { ed.history.before(); img.remove(); ed.selectedImage = null; ed.closePopover(); ed.history.after(); ed.changed(); } } })),
          alt);
        ed.openPopover(img, bar, 'imageTools');
      },
    },
  };
  for (const [k, v] of Object.entries(items)) v.name ||= k;
  return items;
}

function isMacShift() { return typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || '') ? 'Mod+Shift+Z' : 'Mod+Y'; }

function colorItem(ed, name, palette) {
  const L = ed.labels;
  return {
    name, label: L[name], icon: name, menu: true,
    run: btn => {
      if (ed.popover.dataset.kind === name) { ed.closePopover(); return; }
      const pick = v => { ed.closePopover(); ed.exec(name, v); if (v) btn.style.setProperty(name === 'color' ? '--ge-swatch' : '--ge-swatch-hl', v); };
      const grid = h('div', { class: 'ge-swatches', role: 'group', 'aria-label': L[name] },
        ...palette.map(c => h('button', { type: 'button', class: 'ge-swatch', style: `background:${c}`, 'aria-label': c, title: c,
          on: { mousedown: e => e.preventDefault(), click: () => pick(c) } })),
        h('button', { type: 'button', class: 'ge-swatch ge-swatch-none', 'aria-label': L.none, title: L.none,
          on: { mousedown: e => e.preventDefault(), click: () => pick(null) } }));
      ed.openPopover(btn, grid, name);
    },
  };
}
