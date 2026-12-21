'use strict';
const fs = require('node:fs'),
  path = require('node:path');
const root = path.resolve(__dirname, '..'),
  read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
let html = read('src/shell.html');
for (const [slot, file] of [
  ['STYLE', 'style.css'],
  ['CORE', 'core.js'],
  ['APP', 'app.js'],
]) {
  const marker = '/*__' + slot + '__*/';
  if (html.split(marker).length !== 2) throw new Error('Missing or duplicated slot ' + marker);
  html = html.replace(marker, () => read('src/' + file));
}
fs.mkdirSync(path.join(root, 'dist'), { recursive: true });
fs.writeFileSync(path.join(root, 'dist/Rallyweft.html'), html);
console.log('Built dist/Rallyweft.html (' + Buffer.byteLength(html) + ' bytes).');
