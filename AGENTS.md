# AGENTS.md: ghostEditor

Notes for AI coding agents. If you are working in a project that uses `@white_ghost/ghost-editor`, read "Using ghostEditor". If you are working on this repository, read "Working on this repo".

## Using ghostEditor

A rich text editor with strict control over tags, attributes, paste and images, and HTML, Markdown and JSON output. No dependencies. Full reference: `README.md` in this package; types: `types/index.d.ts`.

```js
import GhostEditor from '@white_ghost/ghost-editor';
const editor = new GhostEditor('#body', { toolbar: 'basic' });
editor.on('change', ed => {});           // ed.getHTML(), ed.getMarkdown(), ed.getJSON()
```

Or, without a build step, load `dist/ghost-editor.min.js` and add `data-ghost-editor` to a `<textarea>` or `<div>`. Options can be set as `data-*` attributes (`data-toolbar`, `data-theme`, `data-placeholder`, `data-required`, `data-max-html-length`, `data-error`, …).

Rules of thumb:

- Put it on the form's `<textarea name="…">`; the form then posts clean HTML. Don't copy the HTML into a hidden input yourself.
- Give `images.upload(file)` so images go to your storage instead of the database as data URLs.
- Limit what can be saved with `sanitize` and `elements`, not by cleaning HTML after the fact.
- Set `maxHtmlLength` to the size of the database column.
- Read content with `getHTML()`, `getMarkdown()` or `getJSON()`, not from the DOM.
- Theme with `theme` or the `--ge-*` CSS variables, not by overriding internal classes.

## Working on this repo

- `npm install`, then `npm run build` (writes `dist/`), `npm test` (Playwright browser tests), `npm run site` (demo site in `www/`).
- Source is in `src/`; types in `types/index.d.ts`.
- Add a test for every behaviour change, and keep the types and README in step.
