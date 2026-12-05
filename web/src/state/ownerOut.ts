// Tasks whose owner is out (#200): GET /api/ooo/out, loaded with the people lists (on sign-in, a demo switch and when
// the team change counter moves, #135) and after the user's own OOO changes reload the calendar. Null without a
// sign-in or the Calendar module, so nothing is flagged.
import type { OwnerOutData } from '../model/ownerout';
import { api } from './api';
import { calendar } from './ooo';
import { setOwnerOut, toast } from './store';
import { moduleOn, people } from './team';

let asked = 0;
async function load() {
  const n = ++asked;
  if (!moduleOn(people.get(), 'calendar')) { setOwnerOut(null); return }
  const d = await api<OwnerOutData>('GET', '/api/ooo/out');
  if (n === asked) setOwnerOut(d);
}
const reload = () => { load().catch((e: Error) => toast('Couldn\'t load who is out: ' + e.message)) };
people.subscribe(reload);
calendar.subscribe(reload);
