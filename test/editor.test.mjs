// Browser tests: run the built package in Chromium with Playwright.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { extname, join, normalize } from 'node:path';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const root = new URL('..', import.meta.url).pathname;
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
let server, browser, page, base;

before(async () => {
  server = createServer(async (req, res) => {
    const path = normalize(join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname)));
    if (!path.startsWith(root)) { res.writeHead(403).end(); return; }
    let body;
    try { body = await readFile(path); } catch { res.writeHead(404).end(); return; }
    res.writeHead(200, { 'content-type': types[extname(path)] || 'application/octet-stream' }).end(body);
  });
  await new Promise(r => server.listen(0, r));
  base = `http://localhost:${server.address().port}`;
  browser = await chromium.launch();
});
after(async () => { await browser?.close(); server?.close(); });

async function fresh() {
  page = await browser.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(`${base}/test/fixture.html`);
  await page.waitForFunction(() => window.ready);
  page.errors = errors;
  return page;
}
const html = () => page.evaluate(() => ed.getHTML());
const mod = process.platform === 'darwin' ? 'Meta' : 'Control';
async function empty() { await page.evaluate(() => { ed.setHTML(''); ed.focus(); }); }

test('starts from the textarea and normalises markup', async () => {
  await fresh();
  assert.equal(await html(), '<p>Hello <strong>world</strong></p>');
  assert.equal(await page.isHidden('#t'), true);
  assert.equal(await page.locator('#t + .ge .ge-btn').count() > 20, true);
});

test('typing, bold shortcut and undo', async () => {
  await empty();
  await page.keyboard.type('abc');
  await page.keyboard.press(`${mod}+A`);
  await page.keyboard.press(`${mod}+B`);
  assert.equal(await html(), '<p><strong>abc</strong></p>');
  await page.keyboard.press(`${mod}+Z`);
  assert.equal(await html(), '<p>abc</p>');
  await page.keyboard.press(`${mod}+Shift+Z`);
  assert.equal(await html(), '<p><strong>abc</strong></p>');
});

test('markdown shortcuts while typing', async () => {
  await empty();
  await page.keyboard.type('## Title');
  await page.keyboard.press('Enter');
  await page.keyboard.type('- one');
  await page.keyboard.press('Enter');
  await page.keyboard.type('two **bold** and `code`');
  const out = await html();
  assert.equal(out, '<h2>Title</h2><ul><li>one</li><li>two <strong>bold</strong> and <code>code</code></li></ul>');
});

test('code block keeps new lines and Enter twice leaves it', async () => {
  await empty();
  await page.keyboard.type('``` ');
  await page.keyboard.type('a');
  await page.keyboard.press('Enter');
  await page.keyboard.type('b');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  await page.keyboard.type('after');
  assert.equal(await html(), '<pre>a\nb</pre><p>after</p>');
});

test('sanitizes dangerous content', async () => {
  const out = await page.evaluate(() => { ed.setHTML('<p onclick="x()">hi<img src=x onerror="alert(1)"><a href="javascript:alert(1)">bad</a><a href="https://ok.test" target="_blank">ok</a></p><script>alert(1)</script><iframe src="https://evil.test"></iframe><style>p{}</style>'); return ed.getHTML(); });
  assert.doesNotMatch(out, /onclick|onerror|javascript:|<script|<iframe|<style/);
  assert.match(out, /<a href="https:\/\/ok.test" target="_blank" rel="noopener noreferrer">ok<\/a>/);
  assert.match(out, /<a>bad<\/a>/);
});

async function paste(data) {
  await page.evaluate(d => {
    const dt = new DataTransfer();
    for (const [type, value] of Object.entries(d)) dt.setData(type, value);
    ed.content.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
  }, data);
}

test('cleans Google Docs paste into semantic tags', async () => {
  await empty();
  await paste({ 'text/html': '<meta charset="utf-8"><b style="font-weight:normal;" id="docs-internal-guid-1"><p dir="ltr" style="line-height:1.38"><span style="font-weight:700;font-size:11pt">Bold</span><span style="font-size:11pt"> and </span><span style="font-style:italic">italic</span></p><p><span style="color:#ff0000">red</span></p></b>', 'text/plain': 'Bold and italic\nred' });
  assert.equal(await html(), '<p dir="ltr"><strong>Bold</strong> and <em>italic</em></p><p>red</p>');
});

test('paste modes: plain text and removing images', async () => {
  await page.evaluate(() => ed.setOptions({ paste: { mode: 'plain' } }));
  await empty();
  await paste({ 'text/html': '<h1>Big</h1>', 'text/plain': 'Big\n\nSee https://example.com' });
  assert.equal(await html(), '<p>Big</p><p>See <a href="https://example.com">https://example.com</a></p>');

  await page.evaluate(() => ed.setOptions({ paste: { mode: 'clean', images: 'remove' } }));
  await empty();
  await paste({ 'text/html': '<p>Text <img src="https://example.com/a.png"> more</p>' });
  assert.equal(await html(), '<p>Text  more</p>');
  await page.evaluate(() => ed.setOptions({ paste: { images: 'upload' } }));
});

test('paste event can change or cancel content', async () => {
  await empty();
  await page.evaluate(() => { window.cancelOnce = ed.on('paste', function handler(e) { e.html = '<p>changed</p>'; ed.off('paste', handler); }); });
  await paste({ 'text/html': '<p>original</p>' });
  assert.equal(await html(), '<p>changed</p>');
});

test('pasting several paragraphs in the middle of a line splits it', async () => {
  await page.evaluate(() => { ed.setHTML('<p>startend</p>'); const t = ed.content.querySelector('p').firstChild; const r = document.createRange(); r.setStart(t, 5); r.collapse(true); ed.content.focus(); ed.setRange(r); });
  await paste({ 'text/html': '<p>A</p><p>B</p>' });
  assert.equal(await html(), '<p>startA</p><p>Bend</p>');
});

test('links: adds https and new-tab attributes', async () => {
  await page.evaluate(() => { ed.setHTML('<p>visit site</p>'); const t = ed.content.querySelector('p').firstChild; const r = document.createRange(); r.setStart(t, 6); r.setEnd(t, 10); ed.content.focus(); ed.setRange(r); ed.exec('link', 'example.com', { newTab: true }); });
  assert.equal(await html(), '<p>visit <a href="https://example.com" target="_blank" rel="noopener noreferrer">site</a></p>');
  const bad = await page.evaluate(() => ed.normalizeUrl('javascript:alert(1)'));
  assert.equal(bad, '');
});

test('tables: insert and edit', async () => {
  await empty();
  await page.evaluate(() => ed.exec('table', { rows: 2, cols: 2 }));
  assert.equal(await html(), '', 'an empty table counts as empty');
  await page.keyboard.type('Name');
  let out = await html();
  assert.match(out, /^<table><thead><tr><th>Name<\/th><th><\/th><\/tr><\/thead><tbody><tr><td><\/td><td><\/td><\/tr><\/tbody><\/table>/);
  await page.evaluate(() => { ed.caretInto(ed.content.querySelector('th')); ed.tableCommand('colRight'); ed.caretInto(ed.content.querySelector('td')); ed.tableCommand('rowBelow'); });
  const shape = await page.evaluate(() => [...ed.content.querySelector('table').rows].map(r => r.cells.length));
  assert.deepEqual(shape, [3, 3, 3]);
  await page.evaluate(() => { ed.caretInto(ed.content.querySelector('td')); ed.tableCommand('deleteTable'); });
  assert.doesNotMatch(await html(), /<table/);
});

test('Markdown and JSON round trips', async () => {
  const md = '# Title\n\nSome **bold**, _italic_ and `code` with a [link](https://example.com).\n\n- one\n- two\n  - nested\n\n> quoted\n\n```js\nconst x = 1;\n```\n\n| a | b |\n| --- | --- |\n| 1 | 2 |';
  const out = await page.evaluate(m => { ed.setMarkdown(m); return { html: ed.getHTML(), md: ed.getMarkdown(), json: ed.getJSON() }; }, md);
  assert.match(out.html, /<h1>Title<\/h1>/);
  assert.match(out.html, /<pre data-lang="js"><code>const x = 1;<\/code><\/pre>/);
  assert.match(out.html, /<li>two<ul><li>nested<\/li><\/ul><\/li>/);
  assert.equal(out.md, md);
  const again = await page.evaluate(j => { ed.setJSON(j); return ed.getHTML(); }, out.json);
  assert.equal(again, out.html);
});

test('keeps the textarea in sync for forms', async () => {
  await page.evaluate(() => ed.setHTML('<p>for the form</p>'));
  await page.waitForTimeout(250);
  assert.equal(await page.inputValue('#t'), '<p>for the form</p>');
});

test('source view edits HTML', async () => {
  await page.evaluate(() => { ed.setHTML('<p>one</p>'); ed.exec('source'); ed.sourceArea.value = '<p>two</p><script>x</script>'; ed.exec('source'); });
  assert.equal(await html(), '<p>two</p>');
});

test('read-only blocks commands', async () => {
  const r = await page.evaluate(() => { ed.setReadOnly(true); const ok = ed.exec('bold'); const ce = ed.content.contentEditable; ed.setReadOnly(false); return { ok, ce }; });
  assert.deepEqual(r, { ok: false, ce: 'false' });
});

test('auto-init from data attributes', async () => {
  const r = await page.evaluate(() => { const e = GE.get('#auto'); return { buttons: e.toolbar.querySelectorAll('.ge-btn').length, theme: e.wrap.dataset.geTheme, html: e.getHTML() }; });
  assert.deepEqual(r, { buttons: 4, theme: 'dark', html: '<p>auto</p>' }, JSON.stringify(r));
});

test('maxLength stops typing past the limit', async () => {
  const p2 = await browser.newPage();
  await p2.goto(`${base}/test/fixture.html`);
  await p2.waitForFunction(() => window.ready);
  await p2.evaluate(() => { window.lim = new GE('#second', { maxLength: 5, toolbar: 'none' }); lim.focus(); });
  await p2.keyboard.type('abcdefgh');
  assert.equal(await p2.evaluate(() => lim.getText()), 'abcde');
  await p2.close();
});

test('images: turned off removes them everywhere', async () => {
  const p3 = await browser.newPage();
  await p3.goto(`${base}/test/fixture.html`);
  await p3.waitForFunction(() => window.ready);
  const r = await p3.evaluate(() => { const e = new GE('#second', { images: false }); e.setHTML('<p>a<img src="https://x.test/a.png">b</p>'); return { html: e.getHTML(), button: !!e.buttonFor('image') }; });
  assert.deepEqual(r, { html: '<p>ab</p>', button: false });
  await p3.close();
});

test('image upload hook replaces the preview with the returned URL', async () => {
  const p4 = await browser.newPage();
  await p4.goto(`${base}/test/fixture.html`);
  await p4.waitForFunction(() => window.ready);
  const out = await p4.evaluate(async () => {
    const e = new GE('#second', { images: { upload: async file => ({ src: `https://cdn.test/${file.name}`, alt: 'uploaded' }) } });
    e.focus();
    const png = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg=='), c => c.charCodeAt(0));
    await e.insertImageFile(new File([png], 'dot.png', { type: 'image/png' }));
    return e.getHTML();
  });
  assert.equal(out, '<p><img src="https://cdn.test/dot.png" alt="uploaded"></p>');
  await p4.close();
});

test('spaces, empty lines and invisible characters count as empty', async () => {
  await empty();
  await page.keyboard.type('   ');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  await page.keyboard.type('  ');
  const r = await page.evaluate(() => ({ empty: ed.isEmpty(), html: ed.getHTML(), count: ed.count(), text: ed.getText() }));
  assert.deepEqual(r, { empty: true, html: '', count: { words: 0, characters: 0, html: 0 }, text: '' });
  await page.evaluate(() => ed.setHTML('<p>&nbsp;</p><p>\u200B</p><p><br></p>'));
  assert.equal(await page.evaluate(() => ed.isEmpty()), true);
  await page.waitForTimeout(250);
  assert.equal(await page.inputValue('#t'), '');
  // blank lines around real text are trimmed
  await page.evaluate(() => ed.setHTML('<p> </p><p><br></p><p>hi</p><p>&nbsp;</p>'));
  assert.equal(await html(), '<p>hi</p>');
});

async function validationPage(markup, options = {}) {
  const p = await browser.newPage();
  await p.goto(`${base}/test/fixture.html`);
  await p.waitForFunction(() => window.ready);
  await p.evaluate(([m, o]) => {
    document.body.insertAdjacentHTML('beforeend', m);
    window.submitted = 0;
    document.querySelector('#vf').addEventListener('submit', e => { e.preventDefault(); window.submitted++; });
    window.v = new GE('#vt', o);
  }, [markup, options]);
  return p;
}

test('required textarea: blocks submit while empty, shows the message, allows it once filled', async () => {
  const p = await validationPage('<form id="vf"><textarea id="vt" name="body" required></textarea><button id="go">Send</button></form>');
  assert.equal(await p.evaluate(() => document.querySelector('#vt').hasAttribute('required')), false, 'hidden textarea must not keep required');
  await p.evaluate(() => { v.focus(); });
  await p.keyboard.type('   ');
  await p.click('#go');
  let r = await p.evaluate(() => ({ submitted, msg: v.message.textContent, invalid: v.content.getAttribute('aria-invalid'), cls: v.wrap.classList.contains('ge-invalid') }));
  assert.deepEqual(r, { submitted: 0, msg: 'This field is required.', invalid: 'true', cls: true });
  await p.evaluate(() => v.focus());
  await p.keyboard.type('Hello');
  r = await p.evaluate(() => ({ msg: v.message.textContent, invalid: v.content.getAttribute('aria-invalid') }));
  assert.deepEqual(r, { msg: '', invalid: 'false' }, 'error clears as soon as it is fixed');
  await p.click('#go');
  assert.equal(await p.evaluate(() => submitted), 1);
  await p.close();
});

test('counter shows characters and the saved HTML size', async () => {
  const r = await page.evaluate(() => { ed.setHTML('<p>Hello <strong>world</strong></p>'); return { count: ed.countEl.textContent, html: ed.getHTML(), c: ed.count() }; });
  assert.equal(r.c.characters, 11);
  assert.equal(r.c.html, r.html.length);
  assert.equal(r.count, `11 characters · HTML ${r.html.length}`);
  await empty();
  assert.equal(await page.evaluate(() => ed.countEl.textContent), '0 characters · HTML 0');
});

test('length, HTML size and word rules', async () => {
  // a textarea's maxlength limits the HTML it submits (the database column)
  const p = await validationPage('<form id="vf"><textarea id="vt" minlength="10" maxlength="20"></textarea></form>', { maxWords: 3, validateOn: 'input' });
  assert.equal(await p.evaluate(() => v.options.maxHtmlLength), 20);
  await p.evaluate(() => v.focus());
  await p.keyboard.type('Hi');
  let r = await p.evaluate(() => ({ msg: v.message.textContent, count: v.countEl.textContent }));
  assert.equal(r.msg, 'Enter at least 10 characters (2 so far).');
  assert.equal(r.count, '1 / 3 words · 2 characters (min 10) · HTML 9 / 20');
  await p.keyboard.type(' there friend and');
  r = await p.evaluate(() => ({ msg: v.message.textContent, errors: v.validate({ show: false }).errors.map(e => e.rule), over: [...v.countEl.querySelectorAll('.ge-over')].map(s => s.textContent) }));
  assert.deepEqual(r.errors, ['maxHtmlLength', 'maxWords']);
  assert.equal(r.msg, 'The content is too long to save: 26 of 20 characters of HTML. Shorten it or remove some formatting.');
  assert.deepEqual(r.over, ['4 / 3 words', 'HTML 26 / 20']);
  await p.close();
});

test('custom rule, custom message and server error', async () => {
  const p = await validationPage('<form id="vf"><textarea id="vt"></textarea></form>', {
    required: true, labels: { required: 'Please write your message.' }, validateOn: 'input',
  });
  const r = await p.evaluate(() => {
    v.options.validate = ed => (/lorem/i.test(ed.getText()) ? 'Replace the placeholder text.' : true);
    const a = v.validate().message;
    v.setHTML('<p>Lorem ipsum</p>');
    const b = v.validate().message;
    v.setHTML('<p>Real text</p>');
    v.setError('The body has already been taken.');
    const c = v.message.textContent;
    return { a, b, c };
  });
  assert.deepEqual(r, { a: 'Please write your message.', b: 'Replace the placeholder text.', c: 'The body has already been taken.' });
  await p.evaluate(() => v.focus());
  await p.keyboard.type('!');
  assert.equal(await p.evaluate(() => v.message.textContent), '', 'server error clears when the user edits');
  await p.close();
});

test('Arabic validation messages', async () => {
  const p = await validationPage('<form id="vf"><textarea id="vt"></textarea></form>', { required: true, lang: 'ar' });
  assert.equal(await p.evaluate(() => v.validate().message), 'هذا الحقل مطلوب.');
  await p.close();
});

async function newPage(path) {
  const p = await browser.newPage();
  const errors = [];
  p.on('pageerror', e => errors.push(e.message));
  await p.goto(`${base}${path}`);
  await p.waitForFunction(() => window.ready);
  p.errors = errors;
  return p;
}

test('holds up against framework resets loaded after its CSS', async () => {
  const p = await newPage('/test/frameworks.html');
  const r = await p.evaluate(() => {
    const c = fw.content, cs = (sel, prop) => getComputedStyle(c.querySelector(sel))[prop];
    const btn = fw.toolbar.querySelector('.ge-btn'), b = btn.getBoundingClientRect();
    fw.caretInto(c.querySelector('a'));
    fw.items.link.run(fw.buttonFor('link'));
    const input = fw.popover.querySelector('.ge-input');
    const out = {
      ulType: cs('ul', 'listStyleType'), nestedType: cs('ul ul', 'listStyleType'), olType: cs('ol', 'listStyleType'), liDisplay: cs('li', 'display'),
      ulPadding: parseFloat(cs('ul', 'paddingInlineStart')) > 10, markerColor: getComputedStyle(c.querySelector('li'), '::marker').color === cs('li', 'color'),
      h1Bigger: parseFloat(cs('h1', 'fontSize')) > parseFloat(getComputedStyle(c).fontSize) * 1.5, h1Bold: cs('h1', 'fontWeight'), h1Color: cs('h1', 'color') === getComputedStyle(c).color,
      strongWeight: cs('strong', 'fontWeight'), strongColor: cs('strong', 'color') === getComputedStyle(c).color,
      linkUnderline: cs('a', 'textDecorationLine'), codeColor: cs('code', 'color') !== 'rgb(218, 16, 57)',
      hrHeight: cs('hr', 'height'), hrBorder: cs('hr', 'borderTopWidth'), tdBorder: cs('td', 'borderTopWidth'), tdPadding: cs('td', 'paddingLeft'),
      quoteBorder: cs('blockquote', 'borderInlineStartWidth'), imgDisplay: cs('img', 'display'),
      button: [Math.round(b.width), Math.round(b.height)], buttonCase: getComputedStyle(btn).textTransform,
      inputPadding: getComputedStyle(input).paddingLeft, inputHeight: getComputedStyle(input).height,
      injected: !!document.getElementById('ghost-editor-styles'),
      firstMargin: cs('h1', 'marginTop'),
      outline: (c.focus(), getComputedStyle(c).outlineStyle),
    };
    fw.closePopover();
    return out;
  });
  assert.deepEqual(r, {
    ulType: 'disc', nestedType: 'circle', olType: 'decimal', liDisplay: 'list-item', ulPadding: true, markerColor: true,
    h1Bigger: true, h1Bold: '700', h1Color: true, strongWeight: '700', strongColor: true, linkUnderline: 'underline', codeColor: true,
    hrHeight: '1px', hrBorder: '1px', tdBorder: '1px', tdPadding: '10px', quoteBorder: '3px', imgDisplay: 'inline-block',
    button: [32, 32], buttonCase: 'none', inputPadding: '10px', inputHeight: '34px', injected: false, firstMargin: '0px', outline: 'none',
  });
  assert.deepEqual(p.errors, []);
  await p.close();
});

test('adds its own styles when no stylesheet is loaded (single script tag)', async () => {
  const p = await newPage('/test/nocss.html');
  const r = await p.evaluate(() => ({
    style: !!document.getElementById('ghost-editor-styles'), first: document.head.firstElementChild.id,
    radius: getComputedStyle(e.wrap).getPropertyValue('--ge-radius').trim(), css: GhostEditor.css.length > 5000, html: e.getHTML(),
  }));
  assert.deepEqual(r, { style: true, first: 'ghost-editor-styles', radius: '10px', css: true, html: '<p>hello</p>' });
  await p.close();
});

test('elements option: a fixed format for pasted and typed content', async () => {
  const p = await newPage('/test/fixture.html');
  const r = await p.evaluate(() => {
    const e = new GE('#second', { elements: {
      h2: { style: 'font-size: 30px; color: rgb(10, 20, 30)', class: 'title' },
      'p,li': 'font-size: 16px',
      a: { class: 'link', attrs: { rel: 'nofollow' } },
      h1: false,
    } });
    window.house = e;
    e.focus();
    const dt = new DataTransfer();
    dt.setData('text/html', '<h1 style="color:red">Blog title</h1><h2 style="font-size:12px;color:red;font-family:Comic Sans MS" class="blog-h">Section</h2>'
      + '<p style="color:blue;font-size:22px" class="lead">Text <a href="https://x.test" style="color:green" class="btn">link</a> and <span style="color:red;font-weight:bold">red</span></p>');
    e.content.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
    const doc = new DOMParser().parseFromString(e.getHTML(), 'text/html');
    const attrs = el => Object.fromEntries([...el.attributes].map(a => [a.name, a.value]));
    return { tags: [...doc.body.children].map(x => x.tagName), h2: attrs(doc.querySelector('h2')), p: attrs(doc.querySelector('p')),
      a: attrs(doc.querySelector('a')), strong: !!doc.querySelector('strong'), span: !!doc.querySelector('span'), firstText: doc.body.firstElementChild.textContent,
      blocks: [...e.blockSelect.options].map(o => o.value) };
  });
  assert.deepEqual(r.tags, ['P', 'H2', 'P'], 'h1 is not allowed, so it becomes a paragraph');
  assert.equal(r.firstText, 'Blog title');
  assert.deepEqual(r.h2, { style: 'font-size: 30px; color: rgb(10, 20, 30);', class: 'title' });
  assert.deepEqual(r.p, { style: 'font-size: 16px;' });
  assert.deepEqual(r.a, { href: 'https://x.test', class: 'link', rel: 'nofollow' });
  assert.equal(r.strong, true, 'bold is kept as <strong>');
  assert.equal(r.span, false, 'pasted colours are removed');
  assert.equal(r.blocks.includes('h1'), false);
  // typed content gets the same format, live in the editor
  await p.evaluate(() => { house.setHTML('<p>x</p>'); house.caretInto(house.content.querySelector('p')); house.exec('block', 'h2'); });
  const live = await p.evaluate(() => { const h = house.content.querySelector('h2'); return { cls: h.className, size: getComputedStyle(h).fontSize }; });
  assert.deepEqual(live, { cls: 'title', size: '30px' });
  await p.close();
});

async function pasteInto(p, html) {
  return p.evaluate(h => {
    const e = window.lists || (window.lists = new GE('#second'));
    e.setHTML(''); e.focus();
    const dt = new DataTransfer();
    dt.setData('text/html', h);
    e.content.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
    return e.getHTML();
  }, html);
}

test('pasted lists always use the editor markers', async () => {
  const p = await newPage('/test/fixture.html');
  assert.equal(await pasteInto(p, '<ul style="list-style-type:square"><li style="list-style:none">• One</li><li>✓ Two</li><li><img src="https://x.test/bullet.png" width="12"> Three</li><li><i class="fa fa-check"></i> Four</li><li>➤Five</li><li>✅ Six</li><li><span>–</span> Seven</li></ul>'),
    '<ul><li>One</li><li>Two</li><li>Three</li><li>Four</li><li>Five</li><li>Six</li><li>Seven</li></ul>');
  assert.equal(await pasteInto(p, '<p>• Alpha</p><p>• Beta</p><p>Normal paragraph</p>'), '<ul><li>Alpha</li><li>Beta</li></ul><p>Normal paragraph</p>');
  assert.equal(await pasteInto(p, '<p>1. First<br>2. Second</p>'), '<ol><li>First</li><li>Second</li></ol>');
  assert.equal(await pasteInto(p, '<ul><li>1. a</li><li>2. b</li></ul>'), '<ol><li>a</li><li>b</li></ol>');
  assert.equal(await pasteInto(p, '<ol type="a" start="1"><li value="3">(a) one</li><li>b) two</li></ol>'), '<ol start="1"><li>one</li><li>two</li></ol>');
  const word = '<p class=MsoListParagraphCxSpFirst style="text-indent:-.25in;mso-list:l0 level1 lfo1"><![if !supportLists]><span style="font-family:Symbol"><span style="mso-list:Ignore">·<span style="font:7.0pt Times">&nbsp;&nbsp;&nbsp;</span></span></span><![endif]>Apple</p>'
    + '<p class=MsoListParagraphCxSpMiddle style="mso-list:l0 level2 lfo1"><span style="mso-list:Ignore">o<span>&nbsp;</span></span>Green</p>'
    + '<p class=MsoListParagraphCxSpLast style="mso-list:l0 level1 lfo1"><span style="mso-list:Ignore">·<span>&nbsp;</span></span>Pear</p><p class=MsoNormal>After</p>';
  assert.equal(await pasteInto(p, word), '<ul><li>Apple<ul><li>Green</li></ul></li><li>Pear</li></ul><p>After</p>');
  assert.equal(await pasteInto(p, '<p>-5 degrees outside</p><p>1. Introduction</p>'), '<p>-5 degrees outside</p><p>1. Introduction</p>', 'normal text is left alone');
  assert.deepEqual(p.errors, []);
  await p.close();
});

test('no errors on the page', async () => {
  assert.deepEqual(page.errors, []);
  await page.close();
});
