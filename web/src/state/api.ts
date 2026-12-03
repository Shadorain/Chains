// The server's HTTP API, unchanged from the classic page (store.js db.api). Absolute /api paths: the app is served at /
// by the server, or at /next by web/scripts/dev.ts, which forwards /api.
import { K, LS } from './prefs';
import type { Plan } from '../model/types';

/** A failed request: the HTTP status (0 when the server can't be reached) and the server's JSON body. */
export class ApiError extends Error {
  constructor(message: string, readonly status: number, readonly body: Record<string, unknown>) { super(message) }
}
/** Behind a sign-in proxy (--trust-user-header) the server's name for this browser; null otherwise. */
let signinWho: string | null = null;
export const setSignin = (who: string | null) => { signinWho = who };
export const user = () => signinWho ?? ((LS.get(K.user) || '').trim() || 'me');

export async function api<T = Record<string, unknown>>(method: string, url: string, body?: unknown, hdr?: Record<string, string>): Promise<T> {
  let r: Response;
  try {
    r = await fetch(url, { method, headers: { 'Content-Type': 'application/json', 'X-User': encodeURIComponent(user()), ...hdr }, body: body === undefined ? undefined : JSON.stringify(body), cache: 'no-store' });
  } catch (e) { throw new ApiError((e as Error).message || 'cannot reach the server', 0, {}) }
  let j: Record<string, unknown> = {};
  try { j = await r.json() } catch { /* empty or non-JSON body */ }
  if (!r.ok) throw new ApiError(typeof j.error === 'string' ? j.error : 'HTTP ' + r.status, r.status, j);
  return j as T;
}

/** A plan in the list (GET /api/plans). */
export interface PlanMeta { id: string; name: string; created?: number; updated: number; updated_by?: string; rev: number; archived?: boolean }
export interface PlanDoc extends PlanMeta { data: unknown }
export interface Saved { rev: number; updated?: number; unchanged?: boolean }

export const db = {
  async health() { return api<{ ok: boolean; version?: string; signin?: boolean; user?: string }>('GET', '/api/health') },
  list: (arch?: boolean) => api<PlanMeta[]>('GET', '/api/plans' + (arch ? '?archived=1' : '')),
  get: (id: string) => api<PlanDoc>('GET', '/api/plans/' + encodeURIComponent(id)),
  create: (name: string | null, data: Plan | null, copyFrom?: string) => api<PlanDoc>('POST', '/api/plans', { name, data, copy_from: copyFrom }),
  save: (id: string, data: Plan, rev: number, force: boolean) => api<Saved>('PUT', '/api/plans/' + encodeURIComponent(id), { data, base_rev: rev, force }),
  patch: (id: string, b: { archived?: boolean }) => api<PlanMeta>('PATCH', '/api/plans/' + encodeURIComponent(id), b),
  exportAll: () => api('GET', '/api/export'),
};

/** A browser download of text (CSV gets a UTF-8 BOM so Excel reads non-ASCII names correctly). */
export function download(name: string, text: string, type?: string) {
  const body = /csv/.test(type || '') ? '\ufeff' + text : text;
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([body], { type: type || 'application/json' })); a.download = name; document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove() }, 500);
}
export const fileSafe = (s: string) => String(s || 'plan').replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-').slice(0, 60) || 'plan';
