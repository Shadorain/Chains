// Where quick edit opens (#179): the side of its item that covers least of the map's highlighted chain, so the links
// and items the item connects to stay in view. Measured once per opening, after the chain is drawn.
export type Side = 'bottom' | 'top' | 'right' | 'left';

/** In order of preference when sides cover the same. */
const SIDES: Side[] = ['bottom', 'top', 'right', 'left'];
/** The popover's sideOffset and collisionPadding (QuickEdit.tsx). */
export const GAP = 6, PAD = 8;
/** A chain link counts as a band this wide along its length. */
const BAND = 8;
/** Sample spacing along a link, in px. */
const STEP = 8;

interface Box { l: number; t: number; r: number; b: number }
const area = (a: Box, b: Box) => Math.max(0, Math.min(a.r, b.r) - Math.max(a.l, b.l)) * Math.max(0, Math.min(a.b, b.b) - Math.max(a.t, b.t));
const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));
export const inView = (x: number, y: number, w: number, h: number) =>
  ({ x: clamp(x, PAD, Math.max(PAD, innerWidth - PAD - w)), y: clamp(y, PAD, Math.max(PAD, innerHeight - PAD - h)) });

/** Where a w×h popover on `side` of `a` lands, with the cross-axis shift Radix applies; null where it doesn't fit. */
function boxAt(a: DOMRect, side: Side, w: number, h: number): Box | null {
  const v = side === 'bottom' || side === 'top';
  const x0 = v ? a.left : side === 'right' ? a.right + GAP : a.left - GAP - w, y0 = v ? side === 'bottom' ? a.bottom + GAP : a.top - GAP - h : a.top;
  if (x0 < PAD && !v || x0 + w > innerWidth - PAD && !v || y0 < PAD && v || y0 + h > innerHeight - PAD && v) return null;
  const { x, y } = inView(x0, y0, w, h);
  return { l: x, t: y, r: x + w, b: y + h };
}

/** The highlighted chain on screen, cut to the visible part of the map: link samples [x, y, length] and boxes. */
function chain(): { pts: number[][]; boxes: Box[] } {
  const pts: number[][] = [], boxes: Box[] = [], board = document.getElementById('board');
  if (!board || board.hidden) return { pts, boxes };
  const br = board.getBoundingClientRect(), clip = { l: Math.max(br.left, 0), t: Math.max(br.top, 0), r: Math.min(br.right, innerWidth), b: Math.min(br.bottom, innerHeight) };
  for (const p of board.querySelectorAll<SVGPathElement>('path.e.cl')) {
    // jsdom draws no SVG geometry.
    if (typeof p.getScreenCTM !== 'function' || typeof p.getTotalLength !== 'function') continue;
    const m = p.getScreenCTM(); if (!m) continue;
    const L = p.getTotalLength(), n = Math.max(1, Math.ceil(L / STEP));
    for (let i = 0; i <= n; i++) {
      const q = p.getPointAtLength(L * i / n).matrixTransform(m);
      if (q.x >= clip.l && q.x <= clip.r && q.y >= clip.t && q.y <= clip.b) pts.push([q.x, q.y, L / n]);
    }
  }
  for (const e of board.querySelectorAll('.lk.cl,:is(.b,.mk,.xk):is(.fup,.fdn)')) {
    const r = e.getBoundingClientRect(), b = { l: Math.max(r.left, clip.l), t: Math.max(r.top, clip.t), r: Math.min(r.right, clip.r), b: Math.min(r.bottom, clip.b) };
    if (b.r > b.l && b.b > b.t) boxes.push(b);
  }
  return { pts, boxes };
}

/**
 * The side of anchor `a` for a w×h popover that covers least of the chain: the first in SIDES order among equals,
 * never one over the item itself. Bottom when no side fits the window: Radix then flips it as before.
 */
export function bestSide(a: DOMRect, w: number, h: number): Side {
  const { pts, boxes } = chain(), own = { l: a.left, t: a.top, r: a.right, b: a.bottom };
  let best: Side = 'bottom', low = Infinity;
  for (const s of SIDES) {
    const q = boxAt(a, s, w, h); if (!q || area(q, own) > 0) continue;
    let c = 0;
    for (const b of boxes) c += area(q, b);
    for (const [x, y, l] of pts) if (x! >= q.l && x! <= q.r && y! >= q.t && y! <= q.b) c += l! * BAND;
    if (c < low) { low = c; best = s }
    if (!c) break;
  }
  return best;
}
