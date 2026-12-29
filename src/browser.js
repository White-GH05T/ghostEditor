// Script-tag build: exposes window.GhostEditor and turns [data-ghost-editor] elements into editors on load.
import GhostEditor from './index.js';

if (typeof window !== 'undefined') {
  window.GhostEditor = GhostEditor;
  const start = () => { if (document.querySelector('[data-ghost-editor]')) GhostEditor.autoInit(); };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true });
  else start();
}

export default GhostEditor;
