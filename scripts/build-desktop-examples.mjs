import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const check = process.argv.includes('--check');
const sdk = fileURLToPath(new URL('./desktop-examples/desktop-sdk.ts', import.meta.url));
const pages = [
  ['session-records', 'records'],
  ['sidebar-workbench', 'workbench'],
];

for (const [directory, name] of pages) {
  const plugin = new URL('../plugins/' + directory + '/', import.meta.url);
  const template = await readFile(new URL(name + '.template.html', plugin), 'utf8');
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL(name + '.ts', plugin))],
    alias: { '@vykor/plugins/desktop-sdk': sdk },
    bundle: true,
    platform: 'browser',
    format: 'iife',
    target: 'es2022',
    charset: 'utf8',
    tsconfigRaw: { compilerOptions: { alwaysStrict: true } },
    minify: true,
    write: false,
  });
  const html = template.replace('<!-- OFFLINE_SCRIPT -->', () =>
    '<script>' + outputFiles[0].text.replace(/<\/script/gi, '<\\/script') + '</script>');
  const output = new URL('ui/' + name + '.html', plugin);
  if (check) {
    if (html !== await readFile(output, 'utf8')) {
      throw new Error(directory + ': generated HTML differs. Run npm run build:desktop-examples.');
    }
  } else {
    await writeFile(output, html);
  }
  console.log(directory + ': ' + (check ? 'verified' : 'rebuilt'));
}
