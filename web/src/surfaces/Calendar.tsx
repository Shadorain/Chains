// The Calendar (#101): shown in the main area instead of the plan when the sidebar's Calendar button is picked
// (view state `calendar`, never plan data); picking a plan switches back. Behind a sign-in only. Tabs: OOO (#103),
// Capacity later (#105).
import { calendar } from '../state/ooo';
import { setView } from '../state/store';
import { Ico } from '../ui/Icon';
import { Tip } from '../ui/Tip';
import { AppBarStart } from './Main';
import { Ooo } from './Ooo';

export function Calendar() {
  return <main className="main cal" id="calendar">
    <header className="appbar">
      <AppBarStart />
      <h2 className="cal-ttl"><Ico n="calendar" />Calendar</h2>
    </header>
    <div className="content">
      <div className="seg tabs cal-tabs" role="tablist" aria-label="Calendar">
        <button role="tab" id="cal-tab-ooo" aria-controls="cal-ooo" aria-selected="true" tabIndex={0}>OOO</button>
      </div>
      <div role="tabpanel" id="cal-ooo" aria-labelledby="cal-tab-ooo"><Ooo /></div>
    </div>
  </main>;
}

/** The sidebar's Calendar button, directly above your name; its tooltip says how many of your team are out today. */
export function CalendarButton({ on }: { on: boolean }) {
  const n = calendar.use()?.out_today ?? 0, tip = `${n} out today`;
  return <Tip tip={tip} side="right"><button className={'rli rail-cal' + (on ? ' on' : '')} id="cal-btn" aria-current={on ? 'page' : undefined} aria-label={`Calendar, ${tip}`}
    onClick={() => setView({ calendar: true, railOpen: false, sel: null, selRel: null, qe: null, msel: [], histOpen: false, calOpen: false })}>
    <Ico n="calendar" /><span className="rln">Calendar</span><span className="rlt">{n ? `${n} out` : ''}</span>
  </button></Tip>;
}
