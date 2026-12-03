// Side-by-side server for R2: the React build at /next/, everything else (the classic page at /, and /api) forwarded to
// a running planner server (server.py today, the Bun server after R1). Dev-only.
//   python3 server.py --port 8730 --data .data-next &
//   bun scripts/dev.ts --port 8731 --api http://127.0.0.1:8730 [--watch]
// --watch rebuilds web/dist when web/src, web/index.html or static/app.css changes; reload the page to see it.
import { watch } from 'node:fs';
import { join, normalize } from 'node:path';
import { parseArgs } from 'node:util';
import { build } from './build';

const { values: o } = parseArgs({ options: { port: { type: 'string', default: '8731' }, api: { type: 'string', default: 'http://127.0.0.1:8730' }, watch: { type: 'boolean', default: false } } });
const WEB = join(import.meta.dir, '..'), DIST = join(WEB, 'dist'), API = o.api!.replace(/\/$/, '');

await build();
if (o.watch) {
  let t: ReturnType<typeof setTimeout> | undefined;
  const again = () => { clearTimeout(t); t = setTimeout(() => build().then(() => console.log('rebuilt'), e => console.error(String(e))), 80) };
  for (const p of [join(WEB, 'src'), join(WEB, 'index.html'), join(WEB, '..', 'static', 'app.css')]) watch(p, { recursive: true }, again);
}

const server = Bun.serve({
  port: +o.port!, hostname: '127.0.0.1',
  async fetch(req) {
    const u = new URL(req.url);
    if (u.pathname === '/next') return Response.redirect('/next/' + u.search, 302);
    if (u.pathname.startsWith('/next/')) {
      const rel = normalize(u.pathname.slice('/next/'.length) || 'index.html');
      if (rel.startsWith('..')) return new Response('Not found', { status: 404 });
      const f = Bun.file(join(DIST, rel));
      return (await f.exists()) ? new Response(f, { headers: { 'Cache-Control': 'no-store' } }) : new Response('Not found', { status: 404 });
    }
    // Forward as is; the planner server checks Host and Origin itself (localhost and loopback addresses pass).
    const h = new Headers(req.headers); h.delete('host');
    const r = await fetch(API + u.pathname + u.search, { method: req.method, headers: h, body: req.method === 'GET' || req.method === 'HEAD' ? undefined : await req.arrayBuffer(), redirect: 'manual' });
    const rh = new Headers(r.headers); rh.delete('content-encoding'); rh.delete('content-length');
    return new Response(r.body, { status: r.status, headers: rh });
  },
});
console.log(`/next on http://127.0.0.1:${server.port}/next/, everything else from ${API}`);
