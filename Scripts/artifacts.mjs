import { readFile, readdir, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { gzipSync, brotliCompressSync } from 'node:zlib';

const pkg = JSON.parse(await readFile('package.json', 'utf8'));
const sizes = {};
const codeLanguages = ['javascript', 'typescript', 'json', 'css', 'html', 'xml', 'php', 'sql', 'python', 'yaml'];
for (const path of ['markian.min.js', 'markian.css', 'markdown-github.css', 'markian-viewer.min.js', 'markian-viewer.css', 'extensions/viewer-mermaid.min.js', 'extensions/viewer-mermaid.css', 'extensions/mermaid.min.js', 'extensions/mermaid.css', 'extensions/code.min.js', 'extensions/code.css', '../Translations/en.json', '../Translations/de.json', ...codeLanguages.map(language => `extensions/languages/${language}.min.js`)]) {
  const bytes = await readFile(`dist/${path}`);
  sizes[path] = { bytes: bytes.length, gzip: gzipSync(bytes, { level: 9 }).length, brotli: brotliCompressSync(bytes).length };
}
const total = paths => Object.fromEntries(['bytes', 'gzip', 'brotli'].map(key => [key, paths.reduce((sum, path) => sum + sizes[path][key], 0)]));
const editor = total(['markian.min.js', 'markian.css', 'markdown-github.css']);
const viewer = total(['markian-viewer.min.js', 'markian-viewer.css']);
const combined = Object.fromEntries(['bytes', 'gzip', 'brotli'].map(key => [key, editor[key] + viewer[key]]));
const budget = { javascript: { bytes: 250000, gzip: 80000, brotli: 70000 }, css: { bytes: 10000, gzip: 2600, brotli: 2200 }, maximumEditorRatio: 0.35 };
for (const key of ['bytes', 'gzip', 'brotli']) {
  if (sizes['markian-viewer.min.js'][key] > budget.javascript[key] || sizes['markian-viewer.css'][key] > budget.css[key] || viewer[key] / editor[key] > budget.maximumEditorRatio) throw new Error(`Viewer size budget exceeded for ${key}. Inspect the rendering dependency boundary.`);
}
const pele = await readFile('node_modules/pele/dist/pele.global.js');
await writeFile('dist/sizes.json', JSON.stringify({
  compression: 'Independent resources; gzip level 9, Brotli default quality 11. Bytes, not KiB. No editor or viewer optional features enabled in baseline totals.',
  assets: sizes, totals: { editor, viewer, combined }, budget,
  optionalDependencies: [{ name: 'pele', version: pkg.devDependencies.pele, external: true, bytes: pele.length, gzip: gzipSync(pele, { level: 9 }).length, brotli: brotliCompressSync(pele).length }],
}, null, 2) + '\n');
const assets = {};
async function collect(directory) {
  for (const entry of (await readdir(directory, { withFileTypes: true })).sort((first, second) => first.name.localeCompare(second.name, 'en'))) {
    const path = `${directory}/${entry.name}`;
    if (entry.isDirectory()) await collect(path);
    else if (entry.name !== 'manifest.json') {
      const bytes = await readFile(path);
      assets[path.slice(5)] = { sha256: createHash('sha256').update(bytes).digest('hex'), bytes: bytes.length };
    }
  }
}
await collect('dist');
await writeFile('dist/manifest.json', JSON.stringify({
  name: pkg.name, version: pkg.version, format: 'classic-script', sourceMaps: false,
  core: { script: 'markian.min.js', stylesheet: 'markian.css', contentStylesheet: 'markdown-github.css', types: 'types/index.d.ts' },
  translations: { englishEmbedded: true, files: { en: '../Translations/en.json', de: '../Translations/de.json' } },
  viewer: { script: 'markian-viewer.min.js', stylesheet: 'markian-viewer.css', types: 'types/viewer.d.ts', global: 'MarkianViewer', dependencies: [], measurements: 'sizes.json' },
  extensions: {
    code: { script: 'extensions/code.min.js', stylesheet: 'extensions/code.css', types: 'types/extensions/code.d.ts', global: 'MarkianCode.codeExtension', requires: pkg.version,
      dependencies: [{ name: 'highlight.js', version: pkg.devDependencies['highlight.js'], bundled: true, apiVersion: 1, loading: 'Only the selected fence language; no editing engines in language assets',
        languages: codeLanguages.map(language => ({ id: language, script: `extensions/languages/${language}.min.js`, global: `MarkianCodeLanguage_${language}.highlighter` })) }] },
    mermaid: { script: 'extensions/mermaid.min.js', stylesheet: 'extensions/mermaid.css', types: 'types/extensions/mermaid.d.ts', global: 'MarkianMermaid.mermaidExtension', requires: pkg.version,
      dependencies: [
        { name: 'highlight.js', version: pkg.devDependencies['highlight.js'], bundled: true, apiVersion: 1, loading: 'Bundled Mermaid grammar for workspace source and snippets; no Code extension required' },
        { name: 'pele', testedVersion: pkg.devDependencies.pele, requiredApi: ['render'], external: true, loading: 'host-configured Pele source URL or supplied renderer adapter' },
      ] },
    viewerMermaid: { script: 'extensions/viewer-mermaid.min.js', stylesheet: 'extensions/viewer-mermaid.css', types: 'types/viewer-mermaid.d.ts', global: 'MarkianViewerMermaid.createRenderer', requires: pkg.version,
      dependencies: [{ name: 'pele', testedVersion: pkg.devDependencies.pele, requiredApi: ['render'], external: true, loading: 'Explicit mermaid:true plus a matching fence and host-configured Pele source URL or supplied renderer' }] },
  },
  assets,
}, null, 2) + '\n');
console.log(`Manifest generated for ${Object.keys(assets).length} artifacts; bundled licenses are in includes.json.`);
console.log(`Viewer/editor JS+CSS gzip: ${viewer.gzip}/${editor.gzip} bytes (${(100 * viewer.gzip / editor.gzip).toFixed(1)}%). Size budgets passed.`);