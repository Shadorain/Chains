// Settings > Modules & Integrations, the modules half (#181): one row per module with its switch. Admins switch them;
// everyone else sees them read only. Modules are about people, so without a sign-in there is nothing to switch. The
// Calendar's card also holds its option, half-day PTO (#202).
import { useState } from 'react';
import { useStore } from '../state/hooks';
import { people, setModule, setModuleOption, type Module } from '../state/team';
import { CheckRow } from '../ui/controls';
import { Checkbox } from '../ui/fields';

const OPT_HINT: Record<string, string> = {
  half_day_pto: 'A PTO day can be a morning or an afternoon: 4 h of PTO and half a day (0.5 SP) off capacity. Holidays stay whole days.',
  owner_out: 'Tasks due or in progress while their owner has PTO or a Holiday show Owner out on the map, the grid and the Gantt. Each plan can turn it off in Plan settings.',
};

function Row({ m, admin, onSay }: { m: Module; admin: boolean; onSay: (s: string) => void }) {
  const flip = (on: boolean) => { onSay(''); setModule(m.id, on).catch((e: Error) => onSay(`Couldn't turn ${on ? 'on' : 'off'} the ${m.name}: ${e.message}`)) };
  return <div className={'icard' + (m.on ? '' : ' off')} data-mod={m.id}>
    <div className="icard-hd"><h4>{m.name}</h4><span className="grow"></span>
      <Checkbox role="switch" className="tgl" data-mon="" aria-label={'Use the ' + m.name} checked={m.on} disabled={!admin || m.locked} onChange={flip} /></div>
    <p className="hint">{m.description}{m.locked ? <> <b>Turned off on this server.</b></> : null}</p>
    {m.options.map(o => <CheckRow key={o.id} cls="ckf" data-mopt={o.id} checked={o.on} disabled={!admin || !m.on}
      onChange={on => { onSay(''); setModuleOption(m.id, o.id, on).catch((e: Error) => onSay(`Couldn't change "${o.name}": ${e.message}`)) }}
      inner={<span>{o.name}{OPT_HINT[o.id] ? <span className="hint">{OPT_HINT[o.id]}</span> : null}</span>} />)}
  </div>;
}

export function Modules() {
  const ps = people.use(), signin = useStore(s => s.signin) !== null, [say, setSay] = useState('');
  let body;
  if (!signin) body = <p className="hint">Modules such as the Calendar are about people, so they need a sign-in. This server has none, so there is nothing to switch here.</p>;
  else if (!ps) body = <p className="hint">Loading…</p>;
  else {
    const admin = ps.me.role === 'admin';
    body = <>
      <p className="hint">{admin ? 'Turning a module off hides it for everyone. Its data is kept, and is back as it was when you turn it on again.'
        : 'Only an admin can turn modules on or off.'}</p>
      {ps.modules.map(m => <Row key={m.id} m={m} admin={admin} onSay={setSay} />)}
      {say ? <p className="hint ferr" role="alert">{say}</p> : null}
    </>;
  }
  return <div id="ap-modb">{body}</div>;
}
