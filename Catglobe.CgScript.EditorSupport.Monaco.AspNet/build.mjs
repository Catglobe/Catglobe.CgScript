import { build } from 'esbuild';
import { readFile, writeFile, rm } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname } from 'node:path';

const root = fileURLToPath(new URL('.', import.meta.url));
const output = fileURLToPath(new URL('wwwroot/', import.meta.url));
await rm(output, { recursive: true, force: true });
const options = {
  absWorkingDir: root,
  bundle: true,
  minify: true,
  legalComments: 'inline',
  target: 'es2022'
};

const workers = {
  'monaco-worker': 'editor/editor.worker.js',
  'typescript-worker': 'src/typescript-worker.js',
  'css-worker': 'language/css/css.worker.js',
  'html-worker': 'language/html/html.worker.js'
};

await Promise.all(Object.entries(workers).map(([name, entry]) => build({
  ...options,
  entryPoints: [entry.startsWith('src/') ? entry : `node_modules/monaco-editor/esm/vs/${entry}`],
  outfile: output + name + '.js',
  format: 'iife'
})));

const localization = {
  name: 'monaco-localization',
  setup(plugin) {
    plugin.onLoad({ filter: /[\\/]monaco-editor[\\/]esm[\\/]vs[\\/]nls\.js$/ }, async ({ path }) => {
      const source = await readFile(path, 'utf8');
      const localize = 'return _format(message, args);';
      const localize2 = 'const value = _format(message, args);';
      if (!source.includes(localize) || !source.includes(localize2)) {
        throw new Error('Monaco changed its localization functions. Update the localization hook.');
      }
      const localizationPath = fileURLToPath(new URL('src/localization.js', import.meta.url));
      return {
        contents: "import { translate } from " + JSON.stringify(localizationPath) + ";\n" + source
          .replace(localize, 'return _format(translate(message), args);')
          .replace(localize2, 'const value = _format(translate(message), args);'),
        resolveDir: dirname(path)
      };
    });
  }
};

await build({
  ...options,
  entryPoints: { 'monaco-editor': 'src/index.js' },
  outdir: output,
  plugins: [localization],
  format: 'esm',
  loader: { '.ttf': 'dataurl' }
});

const license = await readFile(new URL('node_modules/monaco-editor/LICENSE', import.meta.url), 'utf8');
const notices = await readFile(new URL('node_modules/monaco-editor/ThirdPartyNotices.txt', import.meta.url), 'utf8');
await writeFile(output + 'ThirdPartyNotices.txt', license + '\n' + notices);
