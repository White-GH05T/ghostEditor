// Type definitions for @white_ghost/ghost-editor

export type ToolbarItemName =
  | 'undo' | 'redo' | 'block' | 'bold' | 'italic' | 'underline' | 'strike' | 'code' | 'subscript' | 'superscript'
  | 'color' | 'highlight' | 'link' | 'image' | 'table' | 'hr' | 'bulletList' | 'orderedList' | 'indent' | 'outdent'
  | 'blockquote' | 'codeBlock' | 'align' | 'clear' | 'source' | 'fullscreen' | '|';

export interface CustomButton {
  /** Unique name, used as data-name on the button. */
  name: string;
  /** Tooltip and accessible label. */
  title: string;
  /** SVG markup, a built-in icon name, or text. */
  icon?: string;
  run(editor: GhostEditor, button: HTMLButtonElement): void;
  /** Return true to show the button as pressed. */
  active?(editor: GhostEditor): boolean;
}

export type ToolbarItem = ToolbarItemName | CustomButton;
export type Theme = 'light' | 'dark' | 'auto' | 'paper' | 'ocean' | 'contrast' | 'minimal' | 'midnight' | (string & {});
export type BlockTag = 'p' | 'h1' | 'h2' | 'h3' | 'h4' | 'h5' | 'h6' | 'blockquote' | 'pre';

export interface SanitizeRules {
  /** Allowed tags. Anything else is unwrapped (its text is kept); scripts, styles and frames are removed. */
  tags?: string[];
  /** Allowed attributes per tag; '*' applies to every tag. */
  attributes?: Record<string, string[]>;
  /** Allowed CSS properties in style="" per tag; '*' applies to every tag. */
  styles?: Record<string, string[]>;
  /** Class names to keep (strings or patterns). All others are removed. */
  classes?: Array<string | RegExp>;
  /** Allowed link protocols. Default: http, https, mailto, tel. */
  protocols?: string[];
  /** Allow data:image URLs in img src. */
  allowDataImages?: boolean;
  /** Per-tag hooks to change or remove elements; '*' runs for all. Return false to remove the element. */
  transform?: Record<string, (el: HTMLElement) => HTMLElement | false | void>;
}

export interface PasteEvent {
  html: string;
  text: string;
  files: File[];
  source: 'paste' | 'drop';
  editor: GhostEditor;
  /** Stop the editor from inserting anything. */
  preventDefault(): void;
}

export interface PasteOptions {
  /** 'clean' keeps structure and basic formatting, 'plain' keeps text only, 'keep' keeps everything the rules allow. */
  mode?: 'clean' | 'plain' | 'keep';
  /** Pasted images: keep them, remove them, or send them through images.upload. */
  images?: 'keep' | 'remove' | 'upload';
  keepStyles?: boolean;
  keepClasses?: boolean;
  keepLinks?: boolean;
  keepHeadings?: boolean;
  keepTables?: boolean;
  keepLists?: boolean;
  /** Turn pasted plain-text URLs into links. */
  autoLink?: boolean;
  /** Change the cleaned HTML before it is inserted. */
  transform?: (html: string, context: { text: string; editor: GhostEditor }) => string;
  /** Remove pasted bullet characters, emoji and icon images from lists; turn Word lists and "• item" lines into lists. Default true. */
  normalizeLists?: boolean;
}

/** A fixed format for an element: a style string or object, classes and attributes. */
export interface ElementFormat {
  style?: string | Record<string, string | number>;
  class?: string | string[];
  attrs?: Record<string, string>;
}

export interface UploadResult { src: string; alt?: string; width?: number | string }

export interface ImageOptions {
  enabled?: boolean;
  /** Upload a file and return its URL (or { src, alt, width }). Without it, images are stored as data URLs. */
  upload?: ((file: File, context: { editor: GhostEditor }) => Promise<string | UploadResult>) | null;
  allowDataUrl?: boolean;
  /** Allow inserting images by URL. */
  allowUrl?: boolean;
  /** Maximum file size in bytes. Default 5 MB. */
  maxSize?: number;
  accept?: string;
}

export interface Labels { [key: string]: string | ((...args: any[]) => string) }

export interface ValidationError {
  rule: 'required' | 'minLength' | 'maxLength' | 'maxHtmlLength' | 'minWords' | 'maxWords' | 'custom' | 'server';
  message: string;
}

export interface ValidationResult {
  valid: boolean;
  errors: ValidationError[];
  /** The first error message, or '' when valid. */
  message: string;
  words: number;
  characters: number;
  /** Length of the HTML that getHTML() returns. */
  html: number;
  empty: boolean;
}

export interface EditorEvents {
  validate: ValidationResult;
  valid: ValidationResult;
  invalid: ValidationResult;
  ready: GhostEditor;
  input: GhostEditor;
  change: GhostEditor;
  focus: GhostEditor;
  blur: GhostEditor;
  selectionchange: GhostEditor;
  paste: PasteEvent;
  imageUpload: { file: File; editor: GhostEditor };
  error: { message: string; error?: unknown; file?: File };
  source: boolean;
  fullscreen: boolean;
  destroy: GhostEditor;
}

export interface GhostEditorOptions {
  /** Starting HTML. Defaults to the textarea value or the element's HTML. */
  value?: string | null;
  placeholder?: string | null;
  theme?: Theme;
  /** A preset ('full', 'basic', 'minimal', 'none') or your own list of items. */
  toolbar?: 'full' | 'basic' | 'minimal' | 'none' | ToolbarItem[];
  /** Block types offered in the style menu. Removing one also removes it from pasted content. */
  blocks?: BlockTag[];
  minHeight?: number | string | null;
  maxHeight?: number | string | null;
  height?: number | string | null;
  stickyToolbar?: boolean;
  stickyOffset?: number;
  dir?: 'ltr' | 'rtl' | 'auto' | null;
  lang?: 'en' | 'ar' | (string & {});
  labels?: Labels;
  /** Replace built-in icons by name with your own SVG markup. */
  icons?: Record<string, string>;
  readOnly?: boolean;
  spellcheck?: boolean;
  autofocus?: boolean;
  /** Maximum number of characters of text (typing stops at the limit). */
  maxLength?: number | null;
  /** Maximum length of the saved HTML, e.g. your database column size. A textarea's maxlength sets this. */
  maxHtmlLength?: number | null;
  /** Minimum number of characters, once something is entered. Read from a textarea's minlength too. */
  minLength?: number | null;
  minWords?: number | null;
  maxWords?: number | null;
  /** Content must not be empty (spaces and empty lines count as empty). Read from a textarea's required too. */
  required?: boolean;
  /** Your own rule: return true, false, or an error message. */
  validate?: ((editor: GhostEditor, info: { words: number; characters: number; html: number; empty: boolean }) => boolean | string) | null;
  /** When errors appear: after leaving the editor ('blur', then live), while typing ('input') or on submit only. */
  validateOn?: 'blur' | 'input' | 'submit';
  /** Corner counter: true shows characters and HTML size; or pick from 'characters', 'html', 'words'; false hides it. */
  counter?: boolean | 'characters' | 'html' | 'words' | Array<'characters' | 'html' | 'words'>;
  /** Typing # , - , 1. , > , ``` and --- at the start of a line formats it; **bold**, _italic_ and `code` work inline. */
  markdownShortcuts?: boolean;
  /** Milliseconds to wait before firing 'change'. */
  changeDelay?: number;
  /** What a <textarea> target receives: 'html' (default), 'markdown', 'json' or 'text'. */
  textareaFormat?: 'html' | 'markdown' | 'json' | 'text';
  colors?: string[];
  highlights?: string[];
  images?: ImageOptions | false;
  links?: { newTab?: boolean; autoLink?: boolean };
  tables?: boolean;
  /** Paste options, or just the mode. */
  paste?: PasteOptions | 'clean' | 'plain' | 'keep';
  /** Change the sanitizer rules (merged with the defaults). */
  sanitize?: SanitizeRules;
  /**
   * Fixed format per element (keys can list several tags: 'p, li'). Typed, pasted and loaded content gets exactly this;
   * other styles and classes are removed. A string is a style. false removes the element (its text is kept).
   */
  elements?: Record<string, ElementFormat | string | false>;
  /** Add the CSS to the page when no stylesheet is loaded. Default true. */
  injectStyles?: boolean;
  /** Nonce for the injected <style>, for a strict Content-Security-Policy. */
  nonce?: string | null;
  /** Event handlers, same as editor.on(). */
  on?: { [K in keyof EditorEvents]?: (payload: EditorEvents[K], editor: GhostEditor) => void };
}

export type JsonNode =
  | { type: 'text'; text: string }
  | { type: 'element'; tag: string; attrs?: Record<string, string>; children?: JsonNode[] };
export interface JsonDoc { type: 'doc'; version: 1; content: JsonNode[] }

export type CommandName =
  | 'undo' | 'redo' | 'bold' | 'italic' | 'underline' | 'strike' | 'code' | 'subscript' | 'superscript'
  | 'block' | 'blockquote' | 'codeBlock' | 'bulletList' | 'orderedList' | 'indent' | 'outdent' | 'align'
  | 'color' | 'highlight' | 'link' | 'unlink' | 'image' | 'table' | 'hr' | 'clear' | 'source' | 'fullscreen';

export declare class GhostEditor {
  constructor(target: string | HTMLElement, options?: GhostEditorOptions);
  readonly options: Required<GhostEditorOptions>;
  readonly wrap: HTMLDivElement;
  readonly toolbar: HTMLDivElement;
  readonly content: HTMLDivElement;
  readonly sourceArea: HTMLTextAreaElement;
  /** The error message area under the editor. */
  readonly message: HTMLDivElement;
  /** The counter in the corner. */
  readonly countEl: HTMLDivElement;
  readonly state: { source: boolean; fullscreen: boolean; readOnly: boolean };

  getHTML(): string;
  setHTML(html: string, options?: { silent?: boolean }): this;
  getMarkdown(): string;
  setMarkdown(markdown: string, options?: { silent?: boolean }): this;
  getJSON(): JsonDoc;
  setJSON(json: JsonDoc | string, options?: { silent?: boolean }): this;
  getText(): string;
  /** True when there is no visible text and no image. Spaces, empty lines and invisible characters don't count. */
  isEmpty(): boolean;
  /** Checks the rules and shows the first error under the editor (unless show is false). */
  validate(options?: { show?: boolean }): ValidationResult;
  /** Checks the rules without showing anything. */
  isValid(): boolean;
  /** Shows an error from your server, such as a Laravel validation message. It clears when the user edits. */
  setError(message: string | null): this;
  clearError(): this;
  /** Characters and words of the text, and the length of the HTML that will be saved. */
  count(): { words: number; characters: number; html: number };
  clear(): this;
  insertHTML(html: string): this;
  insertText(text: string): this;
  insertImageFile(file: File): Promise<HTMLImageElement | null>;

  exec(command: CommandName | string, value?: unknown, extra?: Record<string, unknown>): boolean;
  isActive(command: CommandName | string, value?: string): boolean;

  focus(): this;
  blur(): this;
  setReadOnly(readOnly?: boolean): this;
  setTheme(theme: Theme): this;
  setOptions(options: Pick<GhostEditorOptions, 'theme' | 'readOnly' | 'dir' | 'placeholder' | 'paste' | 'toolbar'>): this;
  addButton(button: CustomButton, options?: { at?: number }): this;
  toggleSource(force?: boolean): boolean;
  toggleFullscreen(force?: boolean): boolean;

  on<K extends keyof EditorEvents>(event: K, handler: (payload: EditorEvents[K], editor: GhostEditor) => void): this;
  off<K extends keyof EditorEvents>(event: K, handler: (payload: EditorEvents[K], editor: GhostEditor) => void): this;
  destroy(): void;

  static VERSION: string;
  static DEFAULTS: GhostEditorOptions;
  static PRESETS: Record<string, ToolbarItem[]>;
  static ICONS: Record<string, string>;
  static LANGS: Record<string, Labels>;
  static RULES: SanitizeRules;
  /** The editor's CSS as a string. */
  static css: string;
  static create(target: string | HTMLElement, options?: GhostEditorOptions): GhostEditor;
  static autoInit(selector?: string, options?: GhostEditorOptions): GhostEditor[];
  static get(element: string | HTMLElement): GhostEditor | null;
  static sanitize(html: string, rules?: SanitizeRules): string;
  static htmlToMarkdown(html: string): string;
  static markdownToHtml(markdown: string): string;
  static htmlToJson(html: string): JsonDoc;
  static jsonToHtml(json: JsonDoc): string;
  static htmlToText(html: string): string;
}

export declare const VERSION: string;
/** The editor's CSS as a string. */
export declare const CSS: string;
export declare const DEFAULTS: GhostEditorOptions;
export declare const PRESETS: Record<string, ToolbarItem[]>;
export declare const ICONS: Record<string, string>;
export declare const LANGS: Record<string, Labels>;
export declare const DEFAULT_RULES: SanitizeRules;
export declare function createEditor(target: string | HTMLElement, options?: GhostEditorOptions): GhostEditor;
export declare function autoInit(selector?: string, options?: GhostEditorOptions): GhostEditor[];
export declare function sanitize(html: string, rules?: SanitizeRules): string;
export declare function htmlToMarkdown(html: string): string;
export declare function markdownToHtml(markdown: string): string;
export declare function htmlToJson(html: string): JsonDoc;
export declare function jsonToHtml(json: JsonDoc): string;
export declare function htmlToText(html: string): string;
export default GhostEditor;

declare global {
  interface Window { GhostEditor: typeof GhostEditor }
  interface HTMLElement { ghostEditor?: GhostEditor }
}
