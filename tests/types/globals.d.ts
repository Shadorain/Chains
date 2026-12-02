// Dev-only declarations for `npm run typecheck` (tests/types). Never served: static/ holds only what the page loads.
// The model's shapes, as Core.norm() leaves them, and loosened DOM typings for the page's querySelector habits.

type ItemType = 'obj' | 'feat' | 'task' | 'ms' | 'ext';
type LinkType = 'FS' | 'SS' | 'FF' | 'SF';

/** A link's hand-moved route, per piece, in pixels at 100% zoom (Core.normNudge). */
interface Nudge { x?: number; a?: number; b?: number; y?: number; s?: number; e?: number }

/** One dependency: the item depended on (id), its type, lag in steps and state. */
interface Link { id: string; type: LinkType | string; lag: number; st: 'auto' | 'blocked' | string; note: string; nudge?: Nudge }

/** An objective, feature, task, milestone or external; every field Core.norm() and Core.mk() default. */
interface Item {
  id: string; type: ItemType; parent: string | null; name: string; owner: string;
  /** todo/doing/done/blocked; for ext pending/committed/atrisk/blocked/delivered. */
  status: string;
  deps: Link[]; blocker: string; earliest: number | null; gate: number | null; collapsed: boolean; notes: string;
  /** Release id; '-' opts a task out of its feature's release. */
  rel: string;
  target: string; due: string; startBy: string; startedOn: string; doneOn: string;
  team: string; ref: string; color: string; key: string; url: string;
  /** Import only: a group the import made up rather than read from a row. */
  auto?: boolean;
}

interface Release { id: string; name: string; target: string; status: 'planned' | 'active' | 'released' | string; notes: string;
  /** Absent on a release just added in the page, until the plan is next loaded through Core.norm(). */
  due?: string;
  gate?: number | null;
}

/** A section header row from Core.rowsVisible(): milestones, externals, or the "Not prioritized" divider. */
interface HeadRow extends Partial<Record<Exclude<keyof Item, 'id' | 'type'>, never>> { id: string; type: string }

/** The plan (S), as Core.norm() returns it. Core.sample() and Core.blank() leave some optional fields out. */
interface Plan {
  title: string; view?: string; relOpen?: boolean; sample?: boolean;
  msCollapsed: boolean; extCollapsed?: boolean; relCollapsed?: boolean;
  itemIds?: 'outline' | 'key'; ticketUrl?: string;
  /** Step widths at 100% zoom, keyed by step number. */
  stepW?: Record<string, number>;
  taskW?: number | null; taskLabel?: 'full' | 'key';
  cal: { asof: string };
  tl: { open: boolean; zoom: string; only: boolean };
  releases: Release[];
  /** Task ids, highest priority first. */
  prio: string[];
  /** Both set when linked; optional so `S.sync||{}` reads cleanly. */
  sync?: { int?: string; scope?: string } | null;
  items: Item[];
}

/** One task's, milestone's or external's dates and lateness (Core.calc()). */
interface DateFlags {
  due?: number | null; sb?: number | null; ls?: number; od?: number; fl?: number; sl?: number; rk?: number; their?: boolean;
  rkBy?: { id: string; pd: number; d: number; kind: 'start' | 'due' }[];
}

/** A release's progress (Core.relStats()), with calc()'s dates added. */
interface RelStat {
  r: Release; ts: Item[]; ids: Set<string>; todo: string[]; up: string[]; ms: string[]; xt: string[]; need: Set<string>;
  done: number; blk: number; land: number; at: number; feats: string[];
  due?: number | null; after?: Item[]; xlate?: string[]; od?: number; rk?: number;
}

/** Computed results (C): compute(), then recalc() and calc() add the rest. */
interface Computed {
  code: Record<string, string>; lbl: Record<string, string>; order: Item[]; feats: Item[]; mss: Item[]; exts: Item[];
  step: Record<string, number>; succ: Record<string, string[]>; succL: Record<string, { n: Item; l: Link }[]>;
  eff: Record<string, string>; warn: Record<string, Link[]>; chain: Record<string, boolean>; N: number;
  crit: Set<string>; critE: Set<string>;
  isT(id: string): boolean; isM(id: string): boolean; isX(id: string): boolean; isP(id: string): boolean; isN(id: string): boolean;
  done(id: string): boolean; started(id: string): boolean; sat(l: Link): boolean;
  links(n: Item): Link[]; own(n: Item): Link[];
  relOf: Record<string, string>; rank: Record<string, number>;
  minOf(id: string): number; whyMin(id: string): string;
  refC: Map<string, Item>; refK: Map<string, Item>;
  rel?: RelStat[]; fs?: Set<string> | null; hr?: Set<string> | null;
  T?: number; df?: Record<string, DateFlags>; endOf?(id: string): number | null; lateUp?: Record<string, string[]>;
}

/** What the page treats any element it looks up as: fields, buttons, <details> and the rest. */
type El = HTMLElement & HTMLInputElement & HTMLDetailsElement;
/** An event from a listener on the document or a container, whose target and currentTarget are elements. */
type ElEvent<E extends Event = Event> = E & { target: El; currentTarget: El };

// The page reads elements through querySelector by class and data attribute and treats them as HTML elements;
// these overloads say so once instead of a cast at every call.
interface ParentNode {
  querySelector(selectors: string): El;
  querySelectorAll(selectors: string): NodeListOf<El>;
}
interface Element {
  closest(selectors: string): El;
  /** Browsers coerce the value to a string. */
  setAttribute(name: string, value: string | number | boolean): void;
}
interface Document { readonly activeElement: El }

/** fetch failures from Store.api() carry the HTTP status and the server's JSON body. */
interface Error { status?: number; body?: unknown }

/** A file's namespace type. tsc treats a JS object literal's type as open (reading any property is allowed), so each
 * file returns its namespace cast to this mapped copy, which is closed: a misspelt or removed Ns.name is an error. */
type Closed<T> = { [K in keyof T]: T[K] };
