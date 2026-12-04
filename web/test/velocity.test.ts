// Velocity (#107): the last-3 average, completed ÷ available, the next sprint, which sprints the chart shows, and the
// chart's scale.
import { describe, expect, test } from 'bun:test';
import { niceStep, velocity } from '../src/model/velocity';

const sprint = (n: number, planned: number, available: number, completed: number) => {
  const start = `2027-${String(n).padStart(2, '0')}-01`, end = `2027-${String(n).padStart(2, '0')}-12`;
  return { name: `Sprint ${n}`, start, end, totals: { planned_sp: planned, available_sp: available, completed_sp: completed } };
};
const ten = Array.from({ length: 10 }, (_, i) => sprint(i + 1, 50, 45 + i, 40 + i));

describe('velocity', () => {
  test('averages the last 3 ended sprints and plans against the first that has not ended', () => {
    // Sprints 1 to 9 have ended by Sep 20; 7, 8 and 9 completed 46, 47 and 48
    const v = velocity(ten, '2027-09-20');
    expect([v.average, v.over, v.next?.name]).toEqual([47, 3, 'Sprint 10']);
    expect(v.ratio).toBeCloseTo((46 + 47 + 48) / (51 + 52 + 53));
  });

  test('the chart shows the last 8 ended sprints, oldest first', () => {
    expect(velocity(ten, '2027-12-31').shown.map(s => s.name)).toEqual([3, 4, 5, 6, 7, 8, 9, 10].map(n => `Sprint ${n}`));
    expect(velocity(ten, '2027-12-31').next).toBeNull();
  });

  test('a sprint counts only once it has ended, and early on the average is over fewer', () => {
    const v = velocity(ten, '2027-02-12');
    expect([v.shown.length, v.average, v.over, v.next?.name]).toEqual([1, 40, 1, 'Sprint 2']);
    expect(velocity(ten, '2027-01-05')).toMatchObject({ shown: [], average: null, ratio: null, over: 0 });
  });

  test('averages keep one decimal; nothing available leaves the ratio out', () => {
    const v = velocity([sprint(1, 10, 0, 10), sprint(2, 10, 0, 11), sprint(3, 10, 0, 11)], '2027-12-31');
    expect([v.average, v.ratio]).toEqual([10.7, null]);
  });

  test('the scale steps are round', () => {
    expect([niceStep(62), niceStep(9), niceStep(180), niceStep(0)]).toEqual([20, 5, 50, 1]);
  });
});
