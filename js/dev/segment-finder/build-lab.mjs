import { readFile, mkdir, cp } from 'node:fs/promises';
import { rollup } from 'rollup';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

const here = fileURLToPath(new URL('.', import.meta.url));
const dest = resolve(here, '../../../.context/segment-install');
const markup = (await readFile(resolve(here, 'optical-fixture.html'), 'utf8')).match(
  /<main>[^]*?<\/main>/
)[0];
const styles = (await readFile(resolve(here, 'style.css'), 'utf8')).replace(
  'body {',
  ':host { display:block;'
);
const bundle = await rollup({
  input: resolve(here, 'live.js'),
  plugins: [
    {
      name: 'lab-template',
      resolveId: (id) => (id === 'lab-template' ? id : null),
      load: (id) =>
        id === 'lab-template'
          ? 'export const markup=' + JSON.stringify(markup) + ', styles=' + JSON.stringify(styles)
          : null,
    },
  ],
});
if (process.argv.includes('--stdout')) {
  const { output } = await bundle.generate({ format: 'es' });
  process.stdout.write(output[0].code);
} else {
  await mkdir(resolve(dest, 'www'), { recursive: true });
  await bundle.write({ format: 'es', file: resolve(dest, 'www/lightener-segment-lab.js') });
  for (const name of ['__init__.py', 'manifest.json', 'pulse.py']) {
    await cp(
      resolve(here, 'lightener_segment_lab', name),
      resolve(dest, 'custom_components/lightener_segment_lab', name)
    );
  }
  console.log(dest);
}
await bundle.close();
