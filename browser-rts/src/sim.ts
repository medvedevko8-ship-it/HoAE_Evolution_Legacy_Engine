import { fight, fallBack } from './combat'
import { addWorker, economy, economyOrder } from './economy'
import { bot } from './bot'
import {
  gain,
  units,
  type Arm,
  type Unit,
  type Worker,
  type Form,
  type Building,
  type Point,
  type Command,
  type Side,
  type Order,
  type Squad,
} from './rules'
export * from './rules'
export type Settings = {
  map: number
  difficulty: number
  rich: number
  strategy?: 'balanced' | 'rush' | 'guard'
  humanOpponent?: boolean
}
export const STEP = 0.05,
  SIZE = 36
export const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z)
export const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n))
export const river = (z: number, map: number) => (map ? 10 : 5) * Math.sin(z * 0.09)
export const bridges = (map: number) => (map ? [-23, 23] : [-42, 0, 42])
export const road = (z: number, map: number) => bridges(map).some((r) => Math.abs(r - z) < 3.5)
export function hill(x: number, z: number, map: number) {
  const d = Math.abs(x - river(z, map))
  return (
    Math.min(1, d / 10) *
    (1.55 +
      0.45 * Math.sin(x * 0.12) * Math.sin(z * 0.12) +
      (0.45 + map * 0.9) * Math.cos(0.08 * z) * Math.cos(0.09 * x))
  )
}
export function ground(x: number, z: number, map: number) {
  const d = Math.abs(x - river(z, map))
  return hill(x, z, map) - Math.max(0, Math.min(1, (5.5 - d) / 2)) * 1.45
}
export function surface(x: number, z: number, map: number) {
  return road(z, map) && Math.abs(x - river(z, map)) < 7
    ? Math.max(0.32, ground(x, z, map))
    : ground(x, z, map)
}
export function slots(form: Form, n = SIZE) {
  const out: Point[] = []
  for (let i = 0; i < n; i++) {
    if (form === 'square') {
      const k = Math.ceil(n / 4),
        a = (Math.floor(i / k) * Math.PI) / 2,
        u = ((i % k) - k / 2) * 1.12,
        v = k * 0.56
      out.push({ x: u * Math.cos(a) - v * Math.sin(a), z: u * Math.sin(a) + v * Math.cos(a) })
    } else {
      const w = form === 'column' ? Math.min(4, n) : Math.ceil(n / 3)
      out.push({
        x: ((i % w) - (w - 1) / 2) * 1.1,
        z: ((Math.ceil(n / w) - 1) / 2 - Math.floor(i / w)) * 1.18,
      })
    }
  }
  return out
}
// Grid A* for a squad's centre. Diagonal steps cannot cut blocked corners.
export function route(start: Point, end: Point, free: (p: Point) => boolean) {
  const cell = (p: Point) => Math.round(p.x / 2) + 50 + 101 * (Math.round(p.z / 2) + 38)
  const pt = (i: number) => ({ x: ((i % 101) - 50) * 2, z: (Math.floor(i / 101) - 38) * 2 })
  const src = cell(start),
    dest = cell(end)
  if (!free(pt(dest))) return []
  const prev = new Map<number, number>(),
    cost = new Map([[src, 0]])
  const open = new Map([[src, 0]])
  while (open.size) {
    let i = 0,
      best = Infinity
    for (const [key, f] of open)
      if (f < best) {
        best = f
        i = key
      }
    open.delete(i)
    if (i === dest) {
      const path: Point[] = []
      while (i !== src) {
        path.push(pt(i))
        i = prev.get(i)!
      }
      return path.reverse()
    }
    for (const dx of [-1, 0, 1])
      for (const dz of [-101, 0, 101]) {
        const j = i + dx + dz
        const c = cost.get(i)! + (dx && dz ? 14 : 10)
        if (c >= (cost.get(j) ?? Infinity) || !free(pt(j))) continue
        if (dx && dz && (!free(pt(i + dx)) || !free(pt(i + dz)))) continue
        prev.set(j, i)
        cost.set(j, c)
        open.set(j, c + dist(pt(j), pt(dest)) * 4.9)
      }
  }
  return []
}
export class Battle {
  tick = 0
  winner: Side | -1 = -1
  queue: Command[] = []
  buildings: Building[] = []
  troops: Squad[] = []
  stock: number[][] = []
  training = [0, 0]
  workers: Worker[] = []
  production: Unit[][] = [[], []]
  shots: { gun: boolean; fired: number; from: Point; to: Point; tick: number }[] = []
  notice = ''
  serial = 0
  constructor(public config: Settings) {
    for (const side of [0, 1] as const) {
      const s = side ? 1 : -1
      this.stock.push([200, 130, 50, 45, 65, 150].map((n) => Math.floor(n * config.rich)))
      for (const [kind, x, z] of [
        ['town', 72, 0],
        ['farm', 62, -17],
        ['mill', 80, 15],
        ['barracks', 62, 16],
      ] as const)
        this.buildings.push({ x: x * s, z, side, kind, hp: kind === 'town' ? 800 : 250, progress: 1 })
      for (let i = 0; i < 4; i++) addWorker(this, side)
      this.spawn(side, -8)
      this.spawn(side, 8)
    }
  }
  spawn(side: Side, z: number, arm: Arm = 'line') {
    this.troops.push({
      side,
      x: side ? 47 : -47,
      z,
      form: 'line',
      angle: side ? -Math.PI / 2 : Math.PI / 2,
      id: ++this.serial,
      hp: units[arm].size * 10,
      path: [],
      arm,
      men: Array.from({ length: units[arm].size }, () => ({ life: 10, ready: 0, swing: 0 })),
      morale: 100,
      stamina: 100,
      panic: false,
      retiring: false,
      charge: false,
      contact: false,
      regroup: 0,
      manual: false,
      lastHit: 0,
      walking: false,
    })
  }
  free(p: Point) {
    return (
      Math.abs(p.x) < 98 &&
      Math.abs(p.z) < 74 &&
      (Math.abs(p.x - river(p.z, this.config.map)) > 5 || road(p.z, this.config.map)) &&
      this.buildings.every((b) => b.hp <= 0 || dist(b, p) > (b.kind === 'town' ? 7 : 5))
    )
  }
  canBuild(side: Side, p: Point) {
    return (
      this.free(p) &&
      Math.abs(p.x - river(p.z, this.config.map)) > 12 &&
      dist(p, this.buildings[side * 4]) < 35 &&
      !road(p.z, this.config.map) &&
      this.buildings.every((b) => b.hp <= 0 || dist(b, p) > 13) &&
      this.troops.every((t) => dist(t, p) > 9)
    )
  }
  income(side: Side) {
    const rates = [0, 0, 0, 0, 0, 0]
    for (const b of this.buildings)
      if (b.side === side && b.hp > 0 && b.progress >= 1) gain[b.kind].forEach((v, i) => (rates[i] += v))
    for (const w of this.workers)
      if (w.side === side && w.arrived && typeof w.job === 'number') rates[w.job] += 2
    return rates
  }
  issue(side: Side, order: Order) {
    this.queue.push({ side, order })
  }
  path(from: Point, to: Point) {
    return route(from, to, (p) => this.free(p))
  }
  private apply({ side, order: o }: Command) {
    if (o.type === 'build' || o.type === 'work' || o.type === 'train') return economyOrder(this, side, o)
    const group = this.troops.filter((t) => t.side === side && o.ids.includes(t.id))
    let error = ''
    group.forEach((t, i) => {
      if (t.panic) {
        error = 'Отряд в панике'
        return
      }
      if (o.type === 'retreat') {
        fallBack(this, t)
        return
      }
      if (o.type === 'fire') {
        t.manual = o.rank !== 'auto'
        t.rank = typeof o.rank === 'number' ? o.rank : undefined
        return
      }
      if (o.type === 'charge') {
        const foe = this.troops
          .filter((u) => u.side !== side && !u.panic)
          .sort((a, b) => dist(t, a) - dist(t, b))[0]
        if (!foe) {
          error = 'Нет противника'
          return
        }
        t.retiring = false
        t.charge = true
        t.path = this.path(t, foe)
        return
      }
      if (o.type === 'form') {
        t.form = o.form
        return
      }
      t.charge = t.retiring = false
      if (o.type === 'stop') {
        t.path = []
        return
      }
      if (o.type !== 'move') return
      const start = o.append ? (t.path.at(-1) ?? t) : t
      let path: Point[] = []
      const enemyTown = this.buildings[side ? 0 : 4]
      const dest = dist(o.at, enemyTown) < 9 ? { x: side ? -56 : 56, z: 0 } : o.at
      const row = Math.floor(i / 3)
      const z = dest.z + ((i % 3) - (Math.min(3, group.length - row * 3) - 1) / 2) * 14
      for (const shift of [0, 8, -8, 14, -14, 22, -22]) {
        const target = { x: clamp(dest.x + row * (side ? 6 : -6), -94, 94), z: clamp(z + shift, -70, 70) }
        path = route(start, target, (p) => this.free(p))
        if (path.length) break
      }
      if (path.length) t.path = o.append ? [...t.path, ...path] : path
      else error = 'Нет пути к выбранной точке'
    })
    return error
  }
  step() {
    if (this.winner !== -1) return
    this.tick++
    if (!this.config.humanOpponent) bot(this)
    for (const c of this.queue) {
      const err = this.apply(c)
      if (!c.side && err) this.notice = err
    }
    this.queue = []
    economy(this)
    this.shots = this.shots.filter((s) => this.tick - s.tick < 16)
    fight(this)
    this.troops = this.troops.filter((t) => t.hp > 0)
    if (!this.buildings[0].hp) this.winner = 1
    else if (!this.buildings[4].hp) this.winner = 0
  }
}
