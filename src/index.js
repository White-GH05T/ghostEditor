// ghostEditor: a customizable rich text editor. https://github.com/White-GH05T/ghostEditor
import { GhostEditor, DEFAULTS, CSS } from './editor.js';
import { sanitize, DEFAULT_RULES } from './sanitize.js';
import { htmlToMarkdown, markdownToHtml, htmlToJson, jsonToHtml, htmlToText } from './formats.js';
import { PRESETS } from './toolbar.js';
import { ICONS } from './icons.js';
import { LANGS } from './i18n.js';

export const VERSION = '1.0.0';

/** Creates an editor. Same as new GhostEditor(target, options). */
export function createEditor(target, options) { return new GhostEditor(target, options); }

const parseAttr = v => { if (!v) return {}; try { return JSON.parse(v); } catch { return {}; } };

/**
 * Turns every element with data-ghost-editor into an editor. Options come from the attribute's JSON value
 * and from data-* attributes: data-toolbar, data-theme, data-placeholder, data-lang, data-dir,
 * data-paste, data-images="false", data-min-height, data-format, and validation: data-required,
 * data-min-length, data-max-length, data-max-html-length, data-counter, data-min-words, data-max-words, data-validate-on, data-error.
 */
export function autoInit(selector = '[data-ghost-editor]', base = {}) {
  return [...document.querySelectorAll(selector)].filter(el => !el.ghostEditor).map(el => {
    const d = el.dataset;
    const o = { ...base, ...parseAttr(d.ghostEditor) };
    if (d.toolbar) o.toolbar = d.toolbar.includes(',') ? d.toolbar.split(',').map(s => s.trim()) : d.toolbar;
    if (d.theme) o.theme = d.theme;
    if (d.placeholder) o.placeholder = d.placeholder;
    if (d.lang) o.lang = d.lang;
    if (d.dir) o.dir = d.dir;
    if (d.paste) o.paste = d.paste;
    if (d.images === 'false') o.images = false;
    if (d.minHeight) o.minHeight = +d.minHeight || d.minHeight;
    if (d.maxLength) o.maxLength = +d.maxLength;
    if (d.format) o.textareaFormat = d.format;
    if (d.required != null && d.required !== 'false') o.required = true;
    if (d.minLength) o.minLength = +d.minLength;
    if (d.maxHtmlLength) o.maxHtmlLength = +d.maxHtmlLength;
    if (d.counter) o.counter = d.counter === 'false' ? false : d.counter.includes(',') ? d.counter.split(',').map(x => x.trim()) : d.counter;
    if (d.minWords) o.minWords = +d.minWords;
    if (d.maxWords) o.maxWords = +d.maxWords;
    if (d.validateOn) o.validateOn = d.validateOn;
    const editor = new GhostEditor(el, o);
    if (d.error) editor.setError(d.error);   // e.g. data-error="{{ $errors->first('body') }}"
    return editor;
  });
}

Object.assign(GhostEditor, {
  VERSION, DEFAULTS, PRESETS, ICONS, LANGS, RULES: DEFAULT_RULES, css: CSS,
  create: createEditor, autoInit, sanitize,
  get: el => (typeof el === 'string' ? document.querySelector(el) : el)?.ghostEditor || null,
  htmlToMarkdown, markdownToHtml, htmlToJson, jsonToHtml, htmlToText,
});

export { CSS, GhostEditor, DEFAULTS, PRESETS, ICONS, LANGS, DEFAULT_RULES, sanitize, htmlToMarkdown, markdownToHtml, htmlToJson, jsonToHtml, htmlToText };
export default GhostEditor;
