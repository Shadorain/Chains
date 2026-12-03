// The Gantt view (views.js renderGantt): the timeline at full height, scrolling sideways with the page's scrollbar.
import { useLayoutEffect, useRef, useState } from 'react';
import { rowsVisible } from '../model/compute';
import { usePlan, useView } from '../state/hooks';
import { Hsb, hsFit, hsSet, useHScroll } from '../state/hscroll';
import { tl, Timeline, tlLayout } from './Timeline';

/** The width of a view's box, kept up to date (wiring.js re-rendered the views on resize). */
export function useBoxWidth(id: string, on: boolean) {
  const [w, setW] = useState(0);
  useLayoutEffect(() => {
    const el = document.getElementById(id); if (!el || !on) return;
    // Measuring the box needs it laid out; the first width lands before paint.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setW(el.clientWidth);
    const o = new ResizeObserver(() => setW(el.clientWidth)); o.observe(el);
    return () => o.disconnect();
  }, [id, on]);
  return w;
}

export function Gantt() {
  const { S, C } = usePlan(), v = useView(), on = v.view === 'gantt', bw = useBoxWidth('ganttv', on);
  const W = bw || 1000, LW = W < 700 ? 190 : 320, rows = on ? rowsVisible(S, C) : [];
  useHScroll('gantt');
  const was = useRef(false);
  // Opening the view puts today in the middle of the dates; after that a redraw keeps the sideways place.
  useLayoutEffect(() => {
    if (on && !was.current) tl.reset = true;
    was.current = on;
    if (!on) return;
    hsFit('gantt');
    if (bw && tl.reset && document.querySelector('#ganttv .tlb')) { hsSet('gantt', tlLayout(S, C, rows, W, LW, true).tx - LW - (W - LW) / 2); tl.reset = false }
  });
  return <div id="ganttv" className="ganttv" hidden={!on} role="tabpanel" aria-labelledby="tab-gantt">
    {on ? <Timeline rows={rows} W={W} LW={LW} full /> : null}
    <Hsb />
  </div>;
}
