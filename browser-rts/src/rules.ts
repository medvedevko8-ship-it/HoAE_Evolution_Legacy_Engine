export type Point = { x: number; z: number }
export type Form = 'line' | 'column' | 'square'
export type Side = 0 | 1
export const names = {
  town: 'Ратуша',
  mill: 'Лесопилка',
  farm: 'Ферма',
  mine: 'Рудник',
  barracks: 'Казарма',
  stable: 'Конюшня',
  foundry: 'Арт. мастерская',
  windmill: 'Мельница',
  store: 'Склад',
}
export type Kind = keyof typeof names
export const prices = {
  farm: [60, 10],
  mill: [40, 30],
  mine: [70, 20],
  barracks: [120, 70],
  stable: [100, 50],
  foundry: [160, 95],
  windmill: [90, 30],
  store: [80, 40],
}
export const gain = {
  town: [2, 1, 1, 1, 1, 2],
  farm: [0, 0, 0, 0, 0, 8],
  mill: [7, 0, 0, 0, 0, 0],
  mine: [0, 4, 2, 2, 2, 0],
  barracks: [0, 0, 0, 0, 0, 0],
  stable: [0, 0, 0, 0, 0, 0],
  foundry: [0, 0, 0, 0, 0, 0],
  windmill: [0, 0, 0, 0, 0, 5],
  store: [1, 1, 1, 1, 1, 1],
}
function spec(
  name: string,
  role: string,
  site: Kind,
  size: number,
  range: number,
  power: number,
  melee: number,
  speed: number,
  delay: number,
  time: number,
  cost: number[],
) {
  return { name, role, site, size, range, power, melee, speed, delay, time, cost }
}
// Costs follow the same resource order as the treasury.
export const units = {
  line: spec(
    'Пехота',
    'Линейная пехота • три шеренги',
    'barracks',
    36,
    23,
    1.6,
    1.8,
    1,
    62,
    200,
    [0, 0, 20, 15, 35, 100],
  ),
  grenadier: spec(
    'Гренадеры',
    'Штурм и ближний бой',
    'barracks',
    24,
    20,
    2.4,
    4,
    0.93,
    58,
    240,
    [0, 0, 28, 21, 50, 115],
  ),
  light: spec(
    'Егеря',
    'Дальний огонь и манёвр',
    'barracks',
    24,
    30,
    1.65,
    1.4,
    1.25,
    52,
    170,
    [0, 0, 15, 12, 30, 75],
  ),
  horse: spec('Кавалерия', 'Удар с фланга', 'stable', 12, 0, 0, 6, 1.94, 0, 250, [0, 0, 30, 0, 60, 150]),
  gun: spec(
    'Артиллерия',
    'Осадные орудия • двойной урон зданиям',
    'foundry',
    3,
    45,
    20,
    0.7,
    0.62,
    99,
    300,
    [65, 0, 50, 40, 70, 0],
  ),
  officer: spec(
    'Офицер',
    'Снижает потери морали союзников в радиусе 16 м',
    'town',
    1,
    14,
    4,
    4,
    1.15,
    45,
    120,
    [0, 0, 5, 0, 30, 25],
  ),
  banner: spec(
    'Знаменосец',
    'Ускоряет восстановление духа в радиусе 16 м',
    'barracks',
    1,
    0,
    0,
    1.5,
    1.1,
    0,
    100,
    [10, 0, 0, 0, 20, 25],
  ),
  worker: spec('Крестьянин', 'Добыча, стройка и ремонт', 'town', 1, 0, 0, 0, 1, 0, 80, [0, 0, 0, 0, 0, 35]),
}
export type Unit = keyof typeof units
export type Arm = Exclude<Unit, 'worker'>
export type Job = 'idle' | 'build' | 'repair' | number
export type Worker = Point & {
  id: number
  side: Side
  job: Job
  site: number
  goal: Point
  arrived: boolean
}
export type Order =
  | { type: 'build'; kind: Exclude<Kind, 'town'>; at: Point }
  | { type: 'train'; unit?: Unit }
  | { type: 'work'; id: number; job: Job; site?: number; at?: Point }
  | { type: 'move'; ids: number[]; at: Point; append: boolean }
  | { type: 'form'; ids: number[]; form: Form }
  | { type: 'fire'; ids: number[]; rank: 0 | 1 | 2 | 'auto' | 'hold' }
  | { type: 'stop' | 'charge' | 'retreat'; ids: number[] }
export type Command = { side: Side; order: Order }
export type Building = Point & { side: Side; kind: Kind; hp: number; progress: number }
export type Fighter = { life: number; ready: number; swing: number; opponent?: number }
export type Squad = Point & {
  side: Side
  id: number
  form: Form
  angle: number
  hp: number
  path: Point[]
  walking: boolean
  aim?: Point
  arm: Arm
  men: Fighter[]
  morale: number
  stamina: number
  panic: boolean
  retiring: boolean
  charge: boolean
  contact: boolean
  regroup: number
  manual: boolean
  rank?: number
  lastHit: number
}
export function flank(t: Squad, attacker: Point) {
  if (t.form === 'square') return 1
  const a = Math.atan2(attacker.x - t.x, attacker.z - t.z)
  const dot = Math.cos(a - t.angle)
  return dot < -0.55 ? 1.65 : dot < 0.5 ? 1.32 : 1
}
export function ranks(t: Squad) {
  return Math.ceil(units[t.arm].size / 3)
}
