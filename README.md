# ghostEditor

[![test](https://github.com/White-GH05T/ghostEditor/actions/workflows/test.yml/badge.svg)](https://github.com/White-GH05T/ghostEditor/actions/workflows/test.yml)
[![npm](https://img.shields.io/npm/v/@white_ghost/ghost-editor.svg)](https://www.npmjs.com/package/@white_ghost/ghost-editor)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

A rich text editor you can shape to any app. You set the rules for every tag, attribute and paste. You can add your own buttons, upload images your way, switch themes, and get the content back as HTML, Markdown or JSON.

**Live playground:** [my-ghosteditor.vercel.app](https://my-ghosteditor.vercel.app)

- **No dependencies.** About 33 KB gzipped, with the CSS included.
- **Works with any CSS.** It has its own CSS, so no Bootstrap or Tailwind is needed. It holds up when Tailwind, Bootstrap, Bulma or global resets are on the page, and it never styles anything outside the editor. You can load the CSS as a file, import it, or let the script add it.
- **Control every element.** Allowed tags, attributes, styles, classes and link protocols, plus a hook to change or remove any element.
- **Your format only.** Give headings, paragraphs, links and other elements a fixed style or class. Pasted and typed content then uses exactly that, and every other style is removed.
- **Paste control.** Choose to clean up, keep text only, or keep formatting. Pasted images can be removed, kept or uploaded, and links, headings, tables and lists can each be dropped. Word and Google Docs markup is converted to clean tags. Lists always use the editor's markers: bullets like `•`, `✓`, `➤`, emoji and icon images are removed, and Word lists and "• item" lines become real lists. You can inspect or cancel every paste.
- **Images.** Use your own upload function, set a size limit, insert by URL, resize, align and add alt text, or turn images off entirely.
- **Tables.** Insert with a grid picker, add or remove rows and columns, toggle the header row, and move between cells with Tab.
- **Formatting.** Headings, quotes, code blocks, lists, links, colours, highlight, alignment, sub and superscript, an HTML source view and full screen.
- **Markdown shortcuts.** Type `## `, `- `, `1. `, `> `, ` ``` ` or `---` at the start of a line, and `**bold**`, `_italic_` or `` `code` `` anywhere.
- **Output formats.** Get and set HTML, Markdown and JSON, or read plain text.
- **Validation.** `required`, min and max characters, a maximum HTML size for your database column, min and max words, and your own rules. Spaces and empty lines count as empty. Errors show under the editor, and an invalid form submit is blocked. Server errors (Laravel `$errors`) can be shown too.
- **Counter.** The corner shows the number of characters and the size of the HTML that will be saved, as in the code view.
- **Themes and languages.** 8 themes made from CSS variables. English and Arabic with right-to-left support, and every label can be replaced.
- **Forms.** Point it at a `<textarea>` and the form posts clean HTML. It works with Laravel, Livewire, Alpine and Vue `v-model`.
- **Accessible.** Real buttons with labels and pressed states, keyboard shortcuts, and keyboard-friendly panels.
- **TypeScript types included.**

## Install

### npm

```bash
npm install @white_ghost/ghost-editor
```

```js
import GhostEditor from '@white_ghost/ghost-editor';
import '@white_ghost/ghost-editor/css';

const editor = new GhostEditor('#editor', { placeholder: 'Write something…' });
editor.on('change', () => save(editor.getHTML()));
```

### Script tag

```html
<script src="https://cdn.jsdelivr.net/npm/@white_ghost/ghost-editor@1/dist/ghost-editor.min.js"></script>
```

That's all you need, because the script adds its CSS when no stylesheet is loaded. To load the CSS yourself (for caching, or a strict Content-Security-Policy), add the stylesheet:

```html
<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/@white_ghost/ghost-editor@1/dist/ghost-editor.min.css">
<script src="https://cdn.jsdelivr.net/npm/@white_ghost/ghost-editor@1/dist/ghost-editor.min.js"></script>

<div data-ghost-editor data-theme="auto"></div>
```

Every element with `data-ghost-editor` becomes an editor when the page loads. You can set options with `data-toolbar`, `data-theme`, `data-placeholder`, `data-lang`, `data-dir`, `data-paste`, `data-images="false"`, `data-min-height` and `data-format`, plus `data-counter` and validation with `data-required`, `data-min-length`, `data-max-html-length`, `data-min-words`, `data-max-words`, `data-validate-on` and `data-error`, or pass JSON: `data-ghost-editor='{"toolbar":"basic"}'`. To create one yourself, use `new GhostEditor(el, options)` or `GhostEditor.create(el, options)`.

### Laravel (Blade, Livewire)

```blade
<form method="POST" action="{{ route('posts.store') }}">
    @csrf
    <textarea name="body" data-ghost-editor data-toolbar="basic">{{ old('body', $post->body) }}</textarea>
    <button>Save</button>
</form>
```

The textarea stays in sync, so the form posts clean HTML. It also fires `input` events, so `wire:model` works with Livewire. Wrap the editor in `wire:ignore` so Livewire doesn't redraw it:

```blade
<div wire:ignore>
    <textarea wire:model="body" data-ghost-editor></textarea>
</div>
```

Image uploads to Laravel storage:

```js
new GhostEditor('#body', {
  images: {
    upload: async file => {
      const body = new FormData();
      body.append('image', file);
      const res = await fetch('/editor/images', {
        method: 'POST',
        body,
        headers: { 'X-CSRF-TOKEN': document.querySelector('meta[name="csrf-token"]').content },
      });
      if (!res.ok) throw new Error('Upload failed');
      return (await res.json()).url;
    },
  },
});
```

```php
Route::post('/editor/images', function (Request $request) {
    $path = $request->validate(['image' => 'required|image|max:5120'])['image']->store('editor', 'public');
    return ['url' => Storage::url($path)];
})->middleware('auth');
```

Show Laravel's validation error under the editor with `data-error`:

```blade
<textarea name="body" required minlength="20" maxlength="65535" data-ghost-editor
          data-error="{{ $errors->first('body') }}">{{ old('body') }}</textarea>
```

Always sanitize HTML again on the server before you show it to other people, for example with [mews/purifier](https://github.com/mewebstudio/Purifier). The editor's sanitizer protects the editor, but anyone can send any HTML to your server.

## Options

```js
new GhostEditor('#editor', {
  value: '<p>Hello</p>',          // starting HTML (default: the textarea value or element HTML)
  placeholder: 'Write something…',
  theme: 'light',                 // light, dark, auto, paper, ocean, contrast, minimal, midnight
  toolbar: 'full',                // 'full', 'basic', 'minimal', 'none' or your own list
  blocks: ['p', 'h1', 'h2', 'h3', 'h4', 'blockquote', 'pre'],
  minHeight: 200, maxHeight: null, height: null,
  stickyToolbar: true, stickyOffset: 0,
  lang: 'en',                     // 'en' or 'ar'
  labels: {},                     // replace any label: { bold: 'Strong' }
  icons: {},                      // replace any icon with your SVG: { bold: '<svg…>' }
  dir: null,                      // 'ltr', 'rtl' or 'auto' (Arabic sets rtl)
  readOnly: false, spellcheck: true, autofocus: false,
  required: false, minLength: null, maxLength: null, maxHtmlLength: null, minWords: null, maxWords: null,
  validate: null, validateOn: 'blur',   // see Validation
  counter: true,                  // characters + HTML size; or ['characters', 'html', 'words']; or false
  markdownShortcuts: true,
  changeDelay: 150,               // ms before 'change' fires
  textareaFormat: 'html',         // what a textarea receives: html, markdown, json, text
  colors: [/* text colours */], highlights: [/* highlight colours */],
  images: { enabled: true, upload: null, allowDataUrl: true, allowUrl: true, maxSize: 5 * 1024 * 1024, accept: 'image/*' },
  links: { newTab: false, autoLink: true },
  tables: true,
  paste: { mode: 'clean', images: 'upload', keepLinks: true, keepHeadings: true, keepTables: true, keepLists: true, keepStyles: false, keepClasses: false, autoLink: true, transform: null },
  sanitize: {},                   // see below
  elements: {},                   // fixed format per element, see below
  injectStyles: true, nonce: null,   // add the CSS automatically when it isn't loaded
  on: { change: editor => {}, paste: event => {}, error: e => {} },
});
```

### Toolbar

Use a preset, or list the items you want in any order. `'|'` adds a separator.

```js
toolbar: ['undo', 'redo', '|', 'block', '|', 'bold', 'italic', 'underline', 'strike', 'code', '|',
          'color', 'highlight', '|', 'link', 'image', 'table', 'hr', '|', 'bulletList', 'orderedList',
          'indent', 'outdent', 'blockquote', 'codeBlock', '|', 'align', 'subscript', 'superscript',
          'clear', '|', 'source', 'fullscreen']
```

Custom buttons can go anywhere in the list, or be added later:

```js
const signature = {
  name: 'signature',
  title: 'Insert signature',
  icon: '<svg viewBox="0 0 20 20" width="18" height="18">…</svg>',   // or text, or a built-in icon name
  run: editor => editor.insertHTML('<p>Regards,<br>Abdul</p>'),
  active: editor => false,                                               // optional pressed state
};
new GhostEditor('#editor', { toolbar: ['bold', 'italic', '|', signature] });
editor.addButton(signature);
```

### Your format for every element

Give elements a fixed style, classes or attributes. Typed, pasted and loaded content gets exactly this format, and the styles and classes it came with are removed. You see it while editing, and it's in the saved HTML.

```js
new GhostEditor('#editor', {
  elements: {
    h2: { style: 'font-size: 26px; color: #1a1a2e; font-weight: 800' },
    h3: { style: { fontSize: '20px', color: '#1a1a2e' } },        // an object works too
    'p, li': 'font-size: 16px; line-height: 1.7',                 // a string is a style
    a: { class: 'text-blue-700 underline', attrs: { rel: 'nofollow noopener' } },
    blockquote: { class: 'border-l-4 pl-4 italic' },             // Tailwind or Bootstrap classes
    h1: false,                                                   // not allowed: becomes a paragraph
  },
});
```

When an element has a class, the editor's own look for it steps aside, so your framework classes show as they will on your site. `paste: { mode: 'clean' }` (the default) also removes pasted colours and fonts.

### Controlling elements (sanitize)

Everything that enters the editor (typed, pasted, set by code) and everything you read out goes through the same rules. Disallowed tags are unwrapped, so their text is kept. Scripts, styles, frames, forms and event handlers are always removed, as are `javascript:` links.

```js
sanitize: {
  tags: ['p', 'br', 'h2', 'h3', 'strong', 'em', 'a', 'ul', 'ol', 'li', 'img'],   // only these
  attributes: { a: ['href', 'title', 'target', 'rel'], img: ['src', 'alt'] },
  styles: { '*': ['text-align'] },        // CSS properties kept in style=""
  classes: ['lead', /^align-/],           // classes kept (others removed)
  protocols: ['https', 'mailto'],         // allowed link protocols
  transform: {
    a: el => { if (!el.href.startsWith(location.origin)) el.rel = 'nofollow noopener'; return el; },
    h1: el => { const h = document.createElement('h2'); h.append(...el.childNodes); return h; },   // h1 becomes h2
    img: el => (el.src.startsWith('https://cdn.myapp.com/') ? el : false),                       // only our images
  },
}
```

`blocks`, `images: false` and `tables: false` also remove those elements from pasted and loaded content. The sanitizer is available on its own as `GhostEditor.sanitize(html, rules)`.

### Paste

```js
paste: {
  mode: 'clean',        // 'clean' keeps structure and basic formatting, 'plain' keeps text only, 'keep' keeps everything allowed
  images: 'remove',     // 'keep', 'remove' or 'upload' (through images.upload)
  keepLinks: false,     // also keepHeadings, keepTables, keepLists, keepStyles, keepClasses
  normalizeLists: true, // remove pasted bullet characters, emoji and icons; turn Word lists and "• item" lines into lists
  transform: (html, { text }) => html.replace(/Confidential/g, ''),
}

editor.on('paste', e => {
  // e.html, e.text, e.files, e.source ('paste' or 'drop')
  if (e.text.length > 10000) e.preventDefault();   // block it
  e.html = e.html.replace(/foo/g, 'bar');          // or change it
});
```

## Validation

```js
new GhostEditor('#body', {
  required: true,
  minLength: 20,          // characters, once something is entered
  maxLength: 2000,        // characters of text; typing stops at the limit
  maxHtmlLength: 65535,   // size of the saved HTML, e.g. a MySQL TEXT column
  minWords: 5,
  maxWords: 300,
  validate: (editor, { words, characters, empty }) =>
    /lorem ipsum/i.test(editor.getText()) ? 'Replace the placeholder text.' : true,
  validateOn: 'blur',     // 'blur' (default), 'input' or 'submit'
  labels: { required: 'Please write your message.' },   // change any message
});
```

- **Empty means empty.** Spaces, Enter presses, non-breaking spaces and zero-width characters are not content. An empty editor gives `''` from `getHTML()`, a count of 0, and an empty textarea value, so Laravel's `required` rule works on the server too.
- **The counter in the corner** shows the number of characters and the size of the saved HTML, for example `9 characters · HTML 24`. With limits it reads `9 / 2000 characters · HTML 24 / 65535`, and it adds `(min 20)` until `minLength` is reached. Each part turns red when it's over its limit. Choose what to show with `counter: ['characters', 'html', 'words']`, or hide it with `counter: false`.
- **Errors** appear under the editor after the user leaves it. They update while typing and disappear as soon as the problem is fixed. The editor gets `aria-invalid` and a red border.
- **Forms.** On a `<textarea>`, the editor reads `required` and `minlength`. It reads `maxlength` as `maxHtmlLength`, because the textarea submits HTML. It blocks the submit while invalid, including Livewire's `wire:submit`. Add `novalidate` to the form to turn this off.
- **In code:** `editor.validate()` returns `{ valid, errors, message, words, characters, html, empty }` and shows the error. `editor.isValid()` checks without showing anything. `editor.setError('…')` shows a server error, which clears when the user edits. You can also listen for the `validate`, `valid` and `invalid` events.

`characters` counts the visible text. `html` is the length of what `getHTML()` saves, so it matches Laravel's `max:` rule and your column size.

## Methods

| Method | Description |
| --- | --- |
| `getHTML()` / `setHTML(html)` | Clean HTML out and in (`''` when empty) |
| `getMarkdown()` / `setMarkdown(md)` | Markdown out and in, including tables and fenced code |
| `getJSON()` / `setJSON(json)` | A JSON tree: `{ type: 'doc', content: [...] }` |
| `getText()`, `count()`, `isEmpty()` | Plain text, `{ characters, words, html }`, empty check |
| `validate()`, `isValid()`, `setError(msg)`, `clearError()` | Validation (see above) |
| `insertHTML(html)`, `insertText(text)` | Insert at the caret (sanitized) |
| `insertImageFile(file)` | Insert and upload an image file |
| `exec(command, value)` | Run a command: `bold`, `italic`, `underline`, `strike`, `code`, `subscript`, `superscript`, `block` (`'h2'`…), `blockquote`, `codeBlock`, `bulletList`, `orderedList`, `indent`, `outdent`, `align` (`'center'`…), `color`, `highlight`, `link` (url), `unlink`, `image` (src), `table` (`{ rows, cols }`), `hr`, `clear`, `undo`, `redo`, `source`, `fullscreen` |
| `isActive(command)` | Whether a format is active at the caret |
| `setTheme(name)`, `setReadOnly(bool)`, `setOptions({...})` | Change things live |
| `addButton(button)` | Add a custom toolbar button |
| `focus()`, `blur()`, `clear()`, `destroy()` | `destroy()` puts the original element back |
| `on(event, fn)`, `off(event, fn)` | Events: `ready`, `input`, `change`, `focus`, `blur`, `selectionchange`, `paste`, `imageUpload`, `error`, `validate`, `valid`, `invalid`, `source`, `fullscreen`, `destroy` |

Static helpers: `GhostEditor.autoInit()`, `GhostEditor.get(el)`, `GhostEditor.sanitize()`, `htmlToMarkdown()`, `markdownToHtml()`, `htmlToJson()`, `jsonToHtml()`, `htmlToText()`.

## CSS frameworks

The editor has its own CSS: every class starts with `ge-`, and it never styles anything outside the editor. Framework resets do reach inside, though. Tailwind's preflight removes list bullets and heading sizes, Bootstrap's reboot changes margins, and Bulma recolours `<strong>`. So the editor sets everything it relies on itself. It's tested with resets of that kind loaded after its CSS, and its buttons and inputs keep their look under forms plugins too.

- **External:** `<link rel="stylesheet" href=".../ghost-editor.min.css">`, or `import '@white_ghost/ghost-editor/css'`.
- **Internal:** nothing to add. If the stylesheet isn't on the page, the editor adds a `<style id="ghost-editor-styles">` at the top of `<head>`, so your CSS can still override it. Pass `nonce` for a strict Content-Security-Policy, or `injectStyles: false` to turn this off.
- **As a string:** `GhostEditor.css` (or `import { CSS }`) holds the same CSS, for shadow DOM, server rendering or your own `<style>`.
- **Your classes win:** content elements with a class (from `elements` or your HTML) skip the editor's default look, so Tailwind utilities or Bootstrap classes apply as written.

## Themes

`theme` sets `data-ge-theme` on the editor. Each theme is a set of CSS variables, so you can tweak one or write your own:

```css
.ge[data-ge-theme="brand"] {
  --ge-bg: #fff; --ge-fg: #222; --ge-border: #e5e5e5; --ge-toolbar-bg: #fafafa;
  --ge-accent: #e4572e; --ge-focus: #e4572e; --ge-active: #fde3da; --ge-active-fg: #9c2f10;
  --ge-radius: 4px; --ge-content-font: Georgia, serif; --ge-content-size: 18px;
}
```

You can find every variable at the top of `dist/ghost-editor.css`.

## Keyboard

| Keys | Action |
| --- | --- |
| Ctrl/⌘ + B, I, U | Bold, italic, underline |
| Ctrl/⌘ + Shift + X | Strikethrough |
| Ctrl/⌘ + E | Inline code |
| Ctrl/⌘ + K | Link |
| Ctrl/⌘ + Alt + 1–4, 0 | Heading 1–4, paragraph |
| Ctrl/⌘ + Shift + 7 / 8 | Numbered / bulleted list |
| Ctrl/⌘ + Z, Ctrl + Y or ⌘ + Shift + Z | Undo, redo |
| Tab / Shift + Tab | Next / previous table cell, or indent / outdent a list |
| Enter twice in a code block | Leave the code block |
| Ctrl/⌘ + click a link | Open it |

## Browser support

Current Chrome, Edge, Firefox and Safari, on desktop and mobile.

## Use with AI assistants

- **Skill:** `npx skills add White-GH05T/ghostEditor` installs a skill that tells Claude Code, Cursor and other coding agents when and how to use ghostEditor.
- **In your project:** the package ships an `AGENTS.md`, so agents read the real API from `node_modules/@white_ghost/ghost-editor/AGENTS.md` instead of guessing.
- **Docs for AI tools:** [my-ghosteditor.vercel.app/llms.txt](https://my-ghosteditor.vercel.app/llms.txt).

## Development

```bash
npm install
npm run build      # dist/
npm test           # browser tests with Playwright
npm run site       # demo site in www/
```

## License

MIT © [Abdul Rahman M](https://www.abdrahman.in)
