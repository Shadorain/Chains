// The feature palette: the colours a feature can take, stored on the item as a hex (so plans keep them), which is why
// they live here as values and not as CSS tokens. tokens.css mirrors them as --pal-1 … --pal-10 for the legend and
// the custom-colour swatch. Earlier palettes stay listed so a plan saved with one of their colours shows today's.
export const PAL = ['#3673cb', '#038586', '#725abd', '#b64466', '#cd9130', '#3b874a', '#708c34', '#93499e', '#4391b1', '#535c66'];
/** Earlier palettes, oldest first, each in PAL's order. */
export const PAL_OLD = [['#2f6fdb', '#0c8599', '#7048e8', '#c2255c', '#f59f00', '#2b8a3e', '#5c940d', '#9c36b5', '#1098ad', '#495057']];
/** A stored feature colour as shown: an earlier palette's colour becomes the same slot in PAL; any other is kept. */
export function palNow(c: string) {
  for (const p of PAL_OLD) { const i = p.indexOf(c); if (i >= 0) return PAL[i]! }
  return c;
}
