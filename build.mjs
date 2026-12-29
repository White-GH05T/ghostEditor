// Builds the package into dist/:
//   ghost-editor.js       ES module for bundlers and <script type="module">
//   ghost-editor.min.js   script-tag build: window.GhostEditor + auto-init of [data-ghost-editor]
//   ghost-editor.css      styles and themes (also minified as ghost-editor.min.css)
import { build } from 'esbuild';
import { copyFile, mkdir, rm } from 'node:fs/promises';
import { readFileSync } from 'node:fs';

const pkg = JSON.parse(readFileSync('package.json', 'utf8'));
const banner = { js: `/*! ghostEditor v${pkg.version} | MIT | https://github.com/White-GH05T/ghostEditor */`, css: `/*! ghostEditor v${pkg.version} | MIT */` };

await rm('dist', { recursive: true, force: true });
await mkdir('dist', { recursive: true });

// the minified CSS is also bundled into the JS, so it can add its own styles when no stylesheet is loaded
const cssBuild = await build({ entryPoints: ['src/ghost-editor.css'], bundle: true, minify: true, write: false, legalComments: 'none' });
const define = { __GE_CSS__: JSON.stringify(cssBuild.outputFiles[0].text.trim()) };

await Promise.all([
  build({ define, entryPoints: ['src/index.js'], bundle: true, format: 'esm', target: 'es2020', outfile: 'dist/ghost-editor.js', banner, legalComments: 'none' }),
  build({ define, entryPoints: ['src/index.js'], bundle: true, format: 'esm', target: 'es2020', minify: true, outfile: 'dist/ghost-editor.esm.min.js', banner, legalComments: 'none' }),
  build({ define, entryPoints: ['src/browser.js'], bundle: true, format: 'iife', target: 'es2020', minify: true, outfile: 'dist/ghost-editor.min.js', banner, legalComments: 'none' }),
  build({ entryPoints: ['src/ghost-editor.css'], bundle: true, minify: true, outfile: 'dist/ghost-editor.min.css', banner, legalComments: 'none' }),
]);
await copyFile('src/ghost-editor.css', 'dist/ghost-editor.css');
console.log('built dist/');
