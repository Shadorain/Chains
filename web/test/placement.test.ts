// Milestones and externals on any row (#175): the row order, the codes and steps that stay, and what happens when the
// rows next to a placed one move or go.
import { describe, expect, test } from 'bun:test';
import { norm, sample } from '../src/model/core';
import { recalc, ROOT, rowsVisible } from '../src/model/compute';
import { delApply, delPlan, placeItem, placeMark } from '../src/model/items';
import type { Computed, Plan, ViewCtx } from '../src/model/types';

const V: ViewCtx = { sel: null, selRel: null, focus: null, flt: { hide: [], compact: true }, view: 'map', relHide: null, relPage: null };
const calc = (S: Plan) => recalc(S, V).C;
const edit = (S: Plan, f: (S: Plan, C: Computed) => void) => f(S, calc(S));
/** The sample with its codes fixed as ids: S.id('M6') is M6's id now, whatever its code becomes. */
function plan() {
  const S = norm(sample())!, C = calc(S), ids = Object.fromEntries(Object.entries(C.code).map(([i, c]) => [c, i]));
  const code = Object.fromEntries(Object.entries(ids).map(([c, i]) => [i, c]));
  return { S, id: (c: string) => ids[c]!, rows: () => rowsVisible(S, calc(S)).map(r => code[r.id] ?? r.id) };
}
const around = (l: string[], c: string) => l.slice(l.indexOf(c) - 1, l.indexOf(c) + 2);

describe('placing milestones and externals (#175)', () => {
  test('a plan from before shows a placed one at the end of its group', () => {
    const { rows } = plan();
    expect(around(rows(), 'X5')).toEqual(['1.2.3', 'X5', '1.3']);
  });

  test('placing one after a task changes no code, step or gate', () => {
    const { S, id, rows } = plan(), C0 = calc(S);
    edit(S, (S, C) => placeMark(S, C, id('M6'), id('1.2'), 2));
    const C = calc(S);
    expect(around(rows(), 'M6')).toEqual(['1.2.2', 'M6', '1.2.3']);
    expect([C.code, C.step]).toEqual([C0.code, C0.step]);
  });

  test('several placed after one row keep the order they were dropped in', () => {
    const { S, id, rows } = plan();
    edit(S, (S, C) => placeMark(S, C, id('M6'), id('1.2'), 2));
    edit(S, (S, C) => placeMark(S, C, id('M4'), id('1.2'), 2));
    edit(S, (S, C) => placeMark(S, C, id('M3'), id('1.2'), 3));
    const r = rows();
    expect(r.slice(r.indexOf('1.2.2'), r.indexOf('1.2.3') + 1)).toEqual(['1.2.2', 'M4', 'M3', 'M6', '1.2.3']);
    edit(S, (S, C) => placeMark(S, C, id('M4'), id('1.2'), 5));
    expect(around(rows(), 'M3')).toEqual(['1.2.2', 'M3', 'M6']);
    expect(rows().slice(rows().indexOf('1.2.3'), rows().indexOf('1.3'))).toEqual(['1.2.3', 'M4', 'X5']);
  });

  test('when the task before it moves away or is deleted, the row above becomes its neighbour', () => {
    const { S, id, rows } = plan();
    edit(S, (S, C) => placeMark(S, C, id('M6'), id('1.2'), 2));
    edit(S, (S, C) => placeItem(S, C, id('1.2.2'), id('1.3'), null));
    expect(around(rows(), 'M6')).toEqual(['1.2.1', 'M6', '1.2.3']);
    const { gone, back } = delPlan(S, id('1.2.1')); delApply(S, gone, back);
    expect(around(rows(), 'M6')).toEqual(['1.2', 'M6', '1.2.3']);
  });

  test('deleting its feature puts it back in its top section', () => {
    const { S, id, rows } = plan();
    edit(S, (S, C) => placeMark(S, C, id('M6'), id('1.2'), 2));
    const { gone, back } = delPlan(S, id('1.2')); delApply(S, gone, back);
    expect(rows().indexOf('M6')).toBeLessThan(rows().indexOf('1'));
    expect(S.items.find(i => i.id === id('M6'))!.after).toBeUndefined();
  });

  test('between objectives it sits at the top level, and collapsing an objective keeps it', () => {
    const { S, id, rows } = plan();
    edit(S, (S, C) => placeMark(S, C, id('M1'), ROOT, 1));
    expect(around(rows(), 'M1')).toEqual(['1.3.4', 'M1', '2']);
    S.items.find(i => i.id === id('1'))!.collapsed = true;
    expect(around(rows(), 'M1')).toEqual(['1', 'M1', '2']);
    expect(rowsVisible(S, calc(S), { prio: true }).findIndex(r => r.id === id('M1'))).toBe(1);
  });
});
