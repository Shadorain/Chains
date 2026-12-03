// The stylesheet's generated and data parts: radix.css matches @radix-ui/colors, and a plan saved with an earlier
// palette's colour shows today's.
import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { radixCss } from '../scripts/radix';
import { PAL, PAL_OLD, palNow } from '../src/styles/palette';

test('radix.css is the generated file (run bun scripts/radix.ts)', () => {
  expect(readFileSync(join(import.meta.dir, '..', 'src', 'styles', 'radix.css'), 'utf8')).toBe(radixCss());
});

test('earlier palettes map slot for slot onto PAL; other colours are kept', () => {
  for (const p of PAL_OLD) p.forEach((c, i) => expect(palNow(c)).toBe(PAL[i]!));
  expect(palNow('#123456')).toBe('#123456');
});
