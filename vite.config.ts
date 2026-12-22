import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { defineConfig, type Plugin } from 'vite';

const walk = (dir: string): string[] => readdirSync(dir).flatMap(f => { const p = join(dir, f); return statSync(p).isDirectory() ? walk(p) : [p]; });
/** Empreinte des données et des sons : le navigateur les garde tant qu'ils n'ont pas changé. */
const versions = () => Object.fromEntries(['data', 'audio'].flatMap(d => walk(join('public', d))).map(p => [
  relative('public', p).replaceAll('\\', '/'), createHash('sha256').update(readFileSync(p)).digest('hex').slice(0, 8),
]));

const offline = (files: Record<string, string>): Plugin => ({
  name: 'hors-connexion',
  apply: 'build',
  writeBundle(options, bundle) {
    const list = [...Object.keys(bundle).filter(f => f.startsWith('assets/')), ...Object.entries(files).map(([f, v]) => `${f}?v=${v}`)];
    writeFileSync(join(options.dir!, 'sw.js'), readFileSync('src/sw.js', 'utf8').replace('__FILES__', JSON.stringify(list)));
  },
});

export default defineConfig(({ command }) => {
  const files = command === 'build' ? versions() : {};
  return {
    base: './', server: { port: 5188 }, preview: { port: 5189 }, build: { chunkSizeWarningLimit: 2000 },
    define: { __VERSIONS__: JSON.stringify(files) }, plugins: [offline(files)],
  };
});
