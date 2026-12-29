import GhostEditor from '/dist/ghost-editor.js';

const SAMPLE = {
  en: `<h2>Write anything here</h2>
<p>This is <strong>ghostEditor</strong>, running on this page. Change the theme, toolbar, paste rules or language and watch the output below update.</p>
<h3>Things to try</h3>
<ul><li>Type <code>## </code> at the start of a line for a heading, or <code>- </code> for a list.</li>
<li>Paste something from Word or Google Docs. It arrives clean.</li>
<li>Select some text and press <strong>Ctrl+K</strong> to add a link.</li></ul>
<blockquote><p>Everything that comes in or goes out passes through one set of rules that you control.</p></blockquote>
<table><thead><tr><th>Format</th><th>Method</th></tr></thead><tbody><tr><td>HTML</td><td><code dir="ltr">getHTML()</code></td></tr><tr><td>Markdown</td><td><code dir="ltr">getMarkdown()</code></td></tr><tr><td>JSON</td><td><code dir="ltr">getJSON()</code></td></tr></tbody></table>
<pre data-lang="js">const editor = new GhostEditor('#editor');
editor.on('change', () => save(editor.getHTML()));</pre>`,
  ar: `<h2>اكتب أي شيء هنا</h2>
<p>هذا هو <strong>ghostEditor</strong> يعمل في هذه الصفحة. غيّر المظهر أو شريط الأدوات أو قواعد اللصق أو اللغة، وشاهد النتيجة تتحدّث في الأسفل.</p>
<h3>جرّب ما يلي</h3>
<ul><li>اكتب <code>## </code> في بداية السطر لعنوان، أو <code>- </code> لقائمة.</li>
<li>الصق نصًا من Word أو Google Docs، وسيصل نظيفًا.</li>
<li>حدّد نصًا واضغط <strong>Ctrl+K</strong> لإضافة رابط.</li></ul>
<blockquote><p>كل ما يدخل المحرر أو يخرج منه يمر عبر قواعد واحدة تتحكم بها أنت.</p></blockquote>
<table><thead><tr><th>الصيغة</th><th>الدالة</th></tr></thead><tbody><tr><td>HTML</td><td><code dir="ltr">getHTML()</code></td></tr><tr><td>Markdown</td><td><code dir="ltr">getMarkdown()</code></td></tr><tr><td>JSON</td><td><code dir="ltr">getJSON()</code></td></tr></tbody></table>`,
};

const THEMES = [
  ['light', '#ffffff'], ['dark', '#17191f'], ['auto', 'linear-gradient(90deg,#fff 50%,#17191f 50%)'], ['paper', '#fbf8f1'],
  ['ocean', '#e6f3f5'], ['contrast', '#000'], ['minimal', 'transparent'], ['midnight', '#0d1424'],
];

const form = document.getElementById('controls');
const out = document.getElementById('out');
const note = document.getElementById('note');
let format = 'html';
let editor;
let content = SAMPLE.en;

document.getElementById('themes').innerHTML = THEMES.map(([t, c], i) =>
  `<label><input type="radio" name="theme" value="${t}"${i === 0 ? ' checked' : ''}><span><i style="background:${c}"></i>${t}</span></label>`).join('');

const value = name => form.elements[name].value;

function create() {
  const lang = value('lang');
  editor = new GhostEditor('#editor', {
    value: content,
    theme: value('theme'),
    toolbar: value('toolbar'),
    paste: { mode: value('paste') },
    images: value('images') === 'on' ? { maxSize: 2 * 1024 * 1024 } : false,
    lang,
    readOnly: form.elements.readOnly.checked,
    elements: form.elements.house.checked ? {
      h2: { style: 'font-size: 28px; color: #4B3FE4; font-weight: 800; letter-spacing: -0.02em' },
      h3: { style: 'font-size: 19px; color: #4B3FE4; font-weight: 700' },
      'p, li': { style: 'font-size: 16px; line-height: 1.75' },
      a: { style: 'color: #0a7d55; text-decoration-thickness: 2px', attrs: { rel: 'nofollow noopener' } },
    } : {},
    required: form.elements.required.checked,
    minLength: form.elements.limit.checked ? 20 : null,
    maxLength: form.elements.limit.checked ? 300 : null,
    maxHtmlLength: form.elements.limit.checked ? 2000 : null,
    minHeight: 320,
    maxHeight: 560,
    stickyOffset: 0,
    on: {
      change: render,
      error: e => { note.textContent = e.message; },
      paste: e => { note.textContent = `Pasted ${e.html ? 'formatted' : 'plain'} content, cleaned with the "${value('paste')}" rule.`; },
    },
  });
  window.editor = editor;
  render();
}

function rebuild(keep = true) {
  if (keep) content = editor.getHTML();
  editor.destroy();
  document.getElementById('editor').innerHTML = '';
  create();
}

function render() {
  if (!editor) return;
  const text = format === 'markdown' ? editor.getMarkdown()
    : format === 'json' ? JSON.stringify(editor.getJSON(), null, 2)
    : format === 'text' ? editor.getText()
    : editor.prettyHtml(editor.getHTML());
  out.textContent = text || '(empty)';
}

form.addEventListener('change', e => {
  const n = e.target.name;
  note.textContent = '';
  if (n === 'theme') editor.setTheme(value('theme'));
  else if (n === 'toolbar') editor.setOptions({ toolbar: value('toolbar') });
  else if (n === 'paste') { editor.setOptions({ paste: value('paste') }); note.textContent = { clean: 'Pasted content keeps headings, lists, links and basic formatting.', plain: 'Pasted content becomes plain paragraphs.', keep: 'Pasted content keeps everything the rules allow, including colours.' }[value('paste')]; }
  else if (n === 'readOnly') editor.setReadOnly(form.elements.readOnly.checked);
  else if (n === 'house') { rebuild(); note.textContent = form.elements.house.checked ? 'Headings, paragraphs and links now use a fixed style. Paste something from a blog: it takes this style, not the blog\'s.' : ''; }
  else if (n === 'required' || n === 'limit') { rebuild(); const r = editor.validate(); note.textContent = r.valid ? 'Valid. Clear the text or type past the limit to see the errors.' : r.message; }
  else if (n === 'lang') { content = SAMPLE[value('lang')]; rebuild(false); }
  else if (n === 'images') { rebuild(); note.textContent = value('images') === 'on' ? 'Images can be inserted, pasted or dropped (up to 2 MB here).' : 'Images are removed from typing, pasting and dropping.'; }
});

document.getElementById('check').addEventListener('click', () => {
  const r = editor.validate();
  note.textContent = r.valid ? `Valid: ${r.words} words, ${r.characters} characters.` : r.message;
});

document.querySelectorAll('[role=tab]').forEach(tab => tab.addEventListener('click', () => {
  document.querySelectorAll('[role=tab]').forEach(t => t.setAttribute('aria-selected', String(t === tab)));
  format = tab.dataset.format;
  render();
}));

document.getElementById('copy').addEventListener('click', async e => {
  try { await navigator.clipboard.writeText(out.textContent); e.target.textContent = 'Copied'; }
  catch { e.target.textContent = 'Select and copy'; }
  setTimeout(() => { e.target.textContent = 'Copy'; }, 1400);
});

create();
