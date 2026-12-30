// Builds the demo site into www/ (run after build.mjs).
import { cp, mkdir, rm } from 'node:fs/promises';

await rm('www', { recursive: true, force: true });
await mkdir('www', { recursive: true });
await cp('site/index.html', 'www/index.html');
await cp('site/site.css', 'www/site.css');
await cp('site/site.js', 'www/site.js');
await cp('site/llms.txt', 'www/llms.txt');
await cp('dist', 'www/dist', { recursive: true });
console.log('built www/');
