// Velocity (#107): the last-3 average over sprints with completed SP entered, completed ÷ available, the sprint to plan
// against, which sprints the chart shows, the chart's scale and its labels.
import { describe, expect, test } from 'bun:test';
import { chartLabel, niceStep, velocity } from '../src/model/velocity';

const sprint = (n: number, planned: number, available: number, completed: number, entered = 4) => {
  const start = `2027-${String(n).padStart(2, '0')}-01`, end = `2027-${String(n).padStart(2, '0')}-12`;
  return { name: `Sprint ${n}`, start, end, totals: { planned_sp: planned, available_sp: available, completed_sp: completed, completed_n: entered } };
};
const ten = Array.from({ length: 10 }, (_, i) => sprint(i + 1, 50, 45 + i, 40 + i));

describe('velocity', () => {
  test('averages the last 3 ended sprints and plans against the next one not started', () => {
    // On Sep 20, sprints 1 to 9 have ended; 7, 8 and 9 completed 46, 47 and 48; Sprint 10 starts Oct 1
    const v = velocity(ten, '2027-09-20');
    expect([v.average, v.over, v.next?.name, v.current]).toEqual([47, 3, 'Sprint 10', false]);
    expect(v.ratio).toBeCloseTo((46 + 47 + 48) / (51 + 52 + 53));
  });

  test('with nothing after it, the sprint in progress is the one to plan against', () => {
    const v = velocity(ten, '2027-10-05');
    expect([v.next?.name, v.current]).toEqual(['Sprint 10', true]);
    // in progress, but a later one exists: that later one
    expect(velocity(ten, '2027-09-05').next?.name).toBe('Sprint 10');
  });

  test('an ended sprint without completed SP entered stays out of the average until it is in', () => {
    const s = [...ten.slice(0, 8), sprint(9, 50, 53, 0, 0), ten[9]!];
    const v = velocity(s, '2027-09-20');
    // 6, 7 and 8 (45, 46, 47), not a 0 for Sprint 9
    expect([v.average, v.over, v.shown.at(-1)?.name]).toEqual([46, 3, 'Sprint 9']);
    expect(v.ratio).toBeCloseTo((45 + 46 + 47) / (50 + 51 + 52));
    expect(velocity([sprint(1, 10, 10, 0, 0)], '2027-12-31')).toMatchObject({ average: null, ratio: null, over: 0, shown: [{ name: 'Sprint 1' }] });
  });

  test('the chart shows the last 8 ended sprints, oldest first', () => {
    expect(velocity(ten, '2027-12-31').shown.map(s => s.name)).toEqual([3, 4, 5, 6, 7, 8, 9, 10].map(n => `Sprint ${n}`));
    expect(velocity(ten, '2027-12-31').next).toBeNull();
  });

  test('early on the average is over fewer sprints; averages keep one decimal', () => {
    expect(velocity(ten, '2027-02-12')).toMatchObject({ average: 40, over: 1 });
    expect(velocity(ten, '2027-01-05')).toMatchObject({ shown: [], average: null, ratio: null, over: 0 });
    const v = velocity([sprint(1, 10, 0, 10), sprint(2, 10, 0, 11), sprint(3, 10, 0, 11)], '2027-12-31');
    expect([v.average, v.ratio]).toEqual([10.7, null]);
  });

  test('the scale steps are round', () => {
    expect([niceStep(62), niceStep(9), niceStep(180), niceStep(0)]).toEqual([20, 5, 50, 1]);
  });

  test('labels fit their band: "Sprint N" as "#N", long names cut', () => {
    // 8 sprints in the chart's 604 units leave about 75 units, 10 characters, each
    const names = Array.from({ length: 8 }, (_, i) => `Platform hardening ${i + 1}`).map(n => chartLabel(n, 10));
    expect(names.every(n => n.length <= 10)).toBe(true);
    expect(names.slice(0, 2)).toEqual(['Platfor… 1', 'Platfor… 2']);
    expect(new Set(names).size).toBe(8);
    expect(chartLabel('Infrastructure', 10)).toBe('Infrastru…');
    expect([chartLabel('Sprint 14', 10), chartLabel('Hardening', 10)]).toEqual(['#14', 'Hardening']);
  });
});
