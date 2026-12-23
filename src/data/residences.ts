import plans from './plans.json';

export type Status = 'available' | 'reserved' | 'sold';
export type PlanId = 'residence' | 'penthouse';
export interface Room { id: string; name: string; note: string; eye: number[]; heading: number; area: number[]; n: number }
export interface Residence {
  id: string; tower: 'A' | 'B'; level: number; index: number; name: string; plan: PlanId;
  interior: number; terrace: number; beds: number; extra: string; height: number; status: Status; rooms: Room[];
}

export const BRAND = { name: 'Solstice', line: 'Residences', place: 'The Links' };
export const PODIUM = 9;
export const FH = plans.floorHeight;
export const GLASS = plans.glass;
export const SLAB = plans.slab;
export const EYE_PLANS = plans.plans as any;
/** towers: x of the centre, number of floors; tower A uses the plan mirrored */
export const TOWERS = { A: { x: -14.6, floors: 15, mirror: -1 }, B: { x: 14.6, floors: 18, mirror: 1 } } as const;

// level: name, status. Made-up data: change it here and the whole site follows.
const B: [string, Status][] = [
  ['The Fern', 'sold'], ['The Heron', 'sold'], ['The Willow', 'available'], ['The Alder', 'reserved'], ['The Finch', 'sold'], ['The Larch', 'available'],
  ['The Swift', 'available'], ['The Hazel', 'available'], ['The Kestrel', 'reserved'], ['The Rowan', 'available'], ['The Linden', 'available'], ['The Osprey', 'sold'],
  ['The Juniper', 'available'], ['The Falcon', 'available'], ['The Cedar', 'reserved'], ['The Equinox', 'available'], ['The Meridian', 'reserved'], ['The Solstice', 'available'],
];
const A: [string, Status][] = [
  ['The Reed', 'sold'], ['The Teal', 'available'], ['The Birch', 'sold'], ['The Wren', 'available'], ['The Aspen', 'reserved'], ['The Curlew', 'available'], ['The Maple', 'available'],
  ['The Plover', 'sold'], ['The Elm', 'available'], ['The Lark', 'available'], ['The Sorrel', 'reserved'], ['The Harrier', 'available'], ['The Acacia', 'available'], ['The Egret', 'sold'], ['The Olive', 'available'],
];
const make = (tower: 'A' | 'B', list: [string, Status][]): Residence[] => list.map(([name, status], index) => {
  const level = index + 3, ph = tower === 'B' && level >= 18, top = tower === 'B' && level === 20;
  const plan: PlanId = ph ? 'penthouse' : 'residence';
  return {
    id: top ? 'PH 20' : `${level}${tower}`, tower, level, index, name, status, plan,
    interior: 366, terrace: 118, beds: 2, extra: ph ? 'sky spa' : 'spa bath',
    height: Math.round(PODIUM + index * FH),
    rooms: EYE_PLANS[plan].rooms.map((r: any, i: number) => ({ ...r, n: i + 1 })),
  };
});
export const RESIDENCES: Residence[] = [...make('B', B), ...make('A', A)];
export const byId = (id: string) => RESIDENCES.find(r => r.id === id);
