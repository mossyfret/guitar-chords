// Writes sw.js with the list of files to keep offline. The version changes when any file does.
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const root = new URL('../', import.meta.url);
const list = (dir) => readdirSync(new URL(dir, root)).sort().map((f) => dir + f);

export function buildSw() {
  const files = ['index.html', 'manifest.webmanifest', 'vendor/svguitar.umd.js',
    ...list('css/'), ...list('data/'), ...list('icons/'), ...list('js/')];
  const hash = createHash('sha256');
  for (const f of files) hash.update(f).update(readFileSync(new URL(f, root)));
  const template = readFileSync(new URL('scripts/sw-template.js', root), 'utf8');
  return template
    .replace('__VERSION__', hash.digest('hex').slice(0, 12))
    .replace('__FILES__', JSON.stringify(files.map((f) => (f === 'index.html' ? './' : f)), null, 2));
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  writeFileSync(new URL('sw.js', root), buildSw());
  console.log('Wrote sw.js');
}
