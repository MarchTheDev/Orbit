import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

const read = (file) => readFileSync(file, 'utf8');

/** Every stylesheet, in the order `src/index.css` brings them in. */
export function cssText() {
  return read('src/index.css').replace(/@import\s+['"](\.[^'"]+)['"];/g, (_, file) => read(path.join('src', file)));
}

/** `App.tsx` and the hooks that hold its parts. */
export function appText() {
  const app = read('src/App.tsx');
  const hooks = [...app.matchAll(/from '\.\/(hooks\/\w+)'/g)].map((match) => read(`src/${match[1]}.ts`));
  return [app, ...hooks].join('\n');
}

/** Every component in one or more folders of `src/components`. */
export function componentText(...folders) {
  return folders
    .flatMap((folder) => readdirSync(path.join('src/components', folder)).sort().map((file) => read(path.join('src/components', folder, file))))
    .join('\n');
}

/** One file or several, joined: a path under `src`, or a component folder ending in `/`. */
export function sourceText(...parts) {
  return parts.map((part) => (part.endsWith('/') ? componentText(part.slice(0, -1)) : read(path.join('src', part)))).join('\n');
}
