// Builds the app into web/dist: index.html (with the icon sprite inline), app.js and app.css (static/app.css, verbatim).
//   bun run build
// One classic script (format iife), not an ES module: jsdom runs it for tests/ui/smoke-next.mjs, and the server
// embeds three plain files. Paths in index.html are relative, so the same build serves at / and at /next/.
import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const WEB = join(import.meta.dir, '..'), OUT = join(WEB, 'dist');
const CSS = join(WEB, '..', 'static', 'app.css');

export async function build() {
  rmSync(OUT, { recursive: true, force: true }); mkdirSync(OUT, { recursive: true });
  const r = await Bun.build({
    entrypoints: [join(WEB, 'src', 'main.tsx')], outdir: OUT, naming: 'app.js', target: 'browser', format: 'iife',
    minify: true, sourcemap: 'linked', define: { 'process.env.NODE_ENV': '"production"' },
  });
  if (!r.success) { for (const m of r.logs) console.error(m); throw new Error('build failed') }
  copyFileSync(CSS, join(OUT, 'app.css'));
  const page = readFileSync(join(WEB, 'index.html'), 'utf8').replace('<!--sprite-->', readFileSync(join(WEB, 'src', 'sprite.svg'), 'utf8').trim());
  writeFileSync(join(OUT, 'index.html'), page);
}
if (import.meta.main) { const t = performance.now(); await build(); console.log(`built web/dist in ${Math.round(performance.now() - t)} ms`) }
