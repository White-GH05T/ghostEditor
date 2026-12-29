// Undo/redo that covers typing and every editor command (native undo misses DOM changes made by code).

export function pathTo(root, node) {
  const path = [];
  while (node && node !== root) {
    const parent = node.parentNode;
    if (!parent) return null;
    path.unshift(Array.prototype.indexOf.call(parent.childNodes, node));
    node = parent;
  }
  return node === root ? path : null;
}

export function nodeAt(root, path) {
  let n = root;
  for (const i of path || []) { n = n?.childNodes[i]; if (!n) return null; }
  return n;
}

export class History {
  constructor(root, { limit = 200, groupDelay = 500 } = {}) {
    this.root = root; this.limit = limit; this.groupDelay = groupDelay;
    this.undoStack = []; this.redoStack = []; this.last = null; this.open = false; this.timer = 0;
  }

  snapshot() {
    const sel = this.root.ownerDocument.getSelection();
    let range = null;
    if (sel && sel.rangeCount) {
      const r = sel.getRangeAt(0);
      const s = pathTo(this.root, r.startContainer), e = pathTo(this.root, r.endContainer);
      if (s && e) range = { s, so: r.startOffset, e, eo: r.endOffset };
    }
    return { html: this.root.innerHTML, range };
  }

  reset() { this.undoStack = []; this.redoStack = []; this.open = false; clearTimeout(this.timer); this.last = this.snapshot(); }

  /** Call on every input event: groups fast typing into one undo step. */
  input() {
    if (!this.open) { this.push(this.last); this.redoStack = []; this.open = true; }
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.commit(), this.groupDelay);
  }

  commit() { clearTimeout(this.timer); this.open = false; this.last = this.snapshot(); }

  /** Call before a command changes the content. */
  before() { if (this.open) this.commit(); if (!this.last) this.last = this.snapshot(); this.push(this.last); this.redoStack = []; }

  /** Call after a command changed the content. */
  after() {
    this.last = this.snapshot();
    const top = this.undoStack[this.undoStack.length - 1];
    if (top && top.html === this.last.html) this.undoStack.pop();   // nothing changed
  }

  push(s) {
    if (!s) return;
    const top = this.undoStack[this.undoStack.length - 1];
    if (top && top.html === s.html) return;
    this.undoStack.push(s);
    if (this.undoStack.length > this.limit) this.undoStack.shift();
  }

  get canUndo() { return this.undoStack.length > 0 || this.open; }
  get canRedo() { return this.redoStack.length > 0; }

  undo() {
    if (this.open) this.commit();
    const prev = this.undoStack.pop();
    if (!prev) return false;
    this.redoStack.push(this.last);
    this.restore(prev);
    return true;
  }

  redo() {
    if (this.open) this.commit();
    const next = this.redoStack.pop();
    if (!next) return false;
    this.undoStack.push(this.last);
    this.restore(next);
    return true;
  }

  restore(state) {
    this.root.innerHTML = state.html;
    this.last = state;
    if (!state.range) return;
    const s = nodeAt(this.root, state.range.s), e = nodeAt(this.root, state.range.e);
    if (!s || !e) return;
    try {
      const r = this.root.ownerDocument.createRange();
      r.setStart(s, Math.min(state.range.so, s.nodeType === 3 ? s.length : s.childNodes.length));
      r.setEnd(e, Math.min(state.range.eo, e.nodeType === 3 ? e.length : e.childNodes.length));
      const sel = this.root.ownerDocument.getSelection();
      sel.removeAllRanges(); sel.addRange(r);
    } catch { /* selection could not be restored */ }
  }
}
