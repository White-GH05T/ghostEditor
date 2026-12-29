// Table creation and editing.

export function tableHtml(rows, cols, header = true) {
  const cells = (tag, n) => Array.from({ length: n }, () => `<${tag}><br></${tag}>`).join('');
  const head = header ? `<thead><tr>${cells('th', cols)}</tr></thead>` : '';
  const bodyRows = Math.max(1, header ? rows - 1 : rows);
  return `<table>${head}<tbody>${Array.from({ length: bodyRows }, () => `<tr>${cells('td', cols)}</tr>`).join('')}</tbody></table>`;
}

const newCell = (doc, tag) => { const c = doc.createElement(tag); c.innerHTML = '<br>'; return c; };

function ensureBody(table) {
  let body = table.tBodies[0];
  if (!body) { body = table.ownerDocument.createElement('tbody'); table.appendChild(body); }
  return body;
}

export function addRow(cell, below) {
  const doc = cell.ownerDocument, row = cell.parentNode, table = row.closest('table');
  const count = Math.max(...[...table.rows].map(r => r.cells.length));
  const tr = doc.createElement('tr');
  for (let i = 0; i < count; i++) tr.appendChild(newCell(doc, 'td'));
  if (row.parentNode.tagName === 'THEAD') ensureBody(table).prepend(tr);   // body rows never go into the header
  else if (below) row.after(tr); else row.before(tr);
  return tr.cells[Math.min(cell.cellIndex, tr.cells.length - 1)];
}

export function addColumn(cell, right) {
  const doc = cell.ownerDocument, table = cell.closest('table'), idx = cell.cellIndex;
  let target = null;
  for (const row of table.rows) {
    const ref = row.cells[Math.min(idx, row.cells.length - 1)];
    const c = newCell(doc, row.parentNode.tagName === 'THEAD' ? 'th' : 'td');
    if (!ref) row.appendChild(c); else if (right) ref.after(c); else ref.before(c);
    if (row === cell.parentNode) target = c;
  }
  return target;
}

/** Returns the cell to move to, or null when the table was removed. */
export function deleteRow(cell) {
  const row = cell.parentNode, table = row.closest('table');
  if (table.rows.length <= 1) { table.remove(); return null; }
  const all = [...table.rows], i = all.indexOf(row);
  const next = all[i + 1] || all[i - 1];
  const section = row.parentNode;
  row.remove();
  if (!section.rows.length) section.remove();
  return next.cells[Math.min(cell.cellIndex, next.cells.length - 1)] || next.cells[0];
}

export function deleteColumn(cell) {
  const table = cell.closest('table'), idx = cell.cellIndex;
  if (Math.max(...[...table.rows].map(r => r.cells.length)) <= 1) { table.remove(); return null; }
  const row = cell.parentNode;
  for (const r of [...table.rows]) r.cells[idx]?.remove();
  return row.cells[Math.max(0, idx - 1)] || row.cells[0];
}

export function toggleHeader(table) {
  const doc = table.ownerDocument;
  const swap = (cell, tag) => { const c = doc.createElement(tag); for (const a of cell.attributes) c.setAttribute(a.name, a.value); c.append(...cell.childNodes); cell.replaceWith(c); };
  if (table.tHead) {
    const rows = [...table.tHead.rows];
    rows.reverse().forEach(r => { [...r.cells].forEach(c => swap(c, 'td')); ensureBody(table).prepend(r); });
    table.tHead.remove();
  } else {
    const first = table.rows[0];
    if (!first) return;
    const thead = doc.createElement('thead');
    [...first.cells].forEach(c => swap(c, 'th'));
    thead.appendChild(first);
    table.prepend(thead);
  }
}

/** Next or previous cell for Tab navigation. */
export function siblingCell(cell, forward) {
  const cells = [...cell.closest('table').querySelectorAll('th, td')];
  return cells[cells.indexOf(cell) + (forward ? 1 : -1)] || null;
}
