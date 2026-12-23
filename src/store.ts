import { byId, RESIDENCES, type Residence } from './data/residences';
export type View = 'tower' | 'floor' | 'room' | 'arrival';
export interface State { view: View; residence: string; room: number; spot: number; time: number; hover: string | null; booking: boolean; list: boolean; ready: boolean }
const s: State = { view: 'tower', residence: '13B', room: 0, spot: 1, time: 19.75, hover: null, booking: false, list: false, ready: false };
type Fn = (s: State, prev: State) => void;
const subs = new Set<Fn>();
export const get = () => s;
export const on = (f: Fn) => { subs.add(f); return () => subs.delete(f); };
export const set = (p: Partial<State>) => {
  if (Object.entries(p).every(([k, v]) => (s as any)[k] === v)) return;
  const prev = { ...s }; Object.assign(s, p); subs.forEach(f => f(s, prev));
};
export const current = (): Residence => byId(s.residence)!;
/** every way in (click, list, menu, keys) ends in one of these */
export const go = {
  tower: () => set({ view: 'tower', hover: null, list: false }),
  floor: (id: string) => set({ view: 'floor', residence: id, room: 0, hover: null, list: false }),
  room: (i: number) => set({ view: 'room', room: i, hover: null, list: false }),
  step: (d: number) => { const n = current().rooms.length; set({ room: (s.room + d + n) % n }); },
  arrival: (i = 1) => set({ view: 'arrival', spot: i, hover: null, list: false }),
  next: (d: number) => { const t = RESIDENCES.filter(r => r.tower === current().tower); const i = t.indexOf(current()) + d; if (t[i]) go.floor(t[i].id); },
};
