export type Point = { x: number; z: number }
export type Form = 'line' | 'column' | 'square'
export type Kind = 'town' | 'mill' | 'farm' | 'mine' | 'barracks'
export type Side = 0 | 1
export type Settings = { map: number; difficulty: number; rich: number }
export type Building = Point & { side: Side; kind: Kind; hp: number; progress: number }
export type Squad = Point & {
  side: Side
  id: number
  form: Form
  angle: number
  hp: number
  path: Point[]
  reload: number
  walking: boolean
  aim?: Point
}
export type Order =
  | { type: 'build'; kind: Exclude<Kind, 'town'>; at: Point }
  | { type: 'train' }
  | { type: 'move'; ids: number[]; at: Point; append: boolean }
  | { type: 'form'; ids: number[]; form: Form }
  | { type: 'stop'; ids: number[] }
export type Command = { side: Side; order: Order }
export const STEP = 0.05,
  SIZE = 36
export const names = {
  town: 'Ратуша',
  mill: 'Лесопилка',
  farm: 'Ферма',
  mine: 'Рудник',
  barracks: 'Казарма',
}
export const prices = { farm: [60, 10], mill: [40, 30], mine: [70, 20], barracks: [120, 70] }
export const gain = {
  town: [2, 1, 1, 1, 1, 2],
  farm: [0, 0, 0, 0, 0, 8],
  mill: [7, 0, 0, 0, 0, 0],
  mine: [0, 4, 2, 2, 2, 0],
  barracks: [0, 0, 0, 0, 0, 0],
}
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
      const w = form === 'column' ? 4 : 12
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
  shots: { from: Point; to: Point; tick: number }[] = []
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
      this.spawn(side, -8)
      this.spawn(side, 8)
    }
  }
  spawn(side: Side, z: number) {
    this.troops.push({
      side,
      x: side ? 47 : -47,
      z,
      form: 'line',
      angle: side ? -Math.PI / 2 : Math.PI / 2,
      id: ++this.serial,
      hp: SIZE * 10,
      path: [],
      reload: 0,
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
    return rates
  }
  issue(side: Side, order: Order) {
    this.queue.push({ side, order })
  }
  private apply({ side, order: o }: Command) {
    const r = this.stock[side]
    if (o.type === 'build') {
      if (!this.canBuild(side, o.at)) return 'Выберите свободное место рядом с ратушей, вне дороги'
      const [w, s] = prices[o.kind]
      if (r[0] < w || r[1] < s) return 'Не хватает дерева или камня'
      r[0] -= w
      r[1] -= s
      this.buildings.push({ ...o.at, kind: o.kind, side, hp: 250, progress: 0 })
      return ''
    }
    if (o.type === 'train') {
      if (this.training[side]) return 'Набор уже идёт'
      if (
        !this.buildings.some((b) => b.hp > 0 && b.kind === 'barracks' && b.side === side && b.progress >= 1)
      )
        return 'Постройте казарму'
      if (this.troops.filter((t) => t.side === side).length >= 12) return 'Достигнут предел в 12 отрядов'
      if (r[5] < 100 || r[4] < 35 || r[2] < 20 || r[3] < 15) return 'Не хватает ресурсов на пехоту'
      r[5] -= 100
      r[4] -= 35
      r[2] -= 20
      r[3] -= 15
      this.training[side] = 200
      return ''
    }
    const group = this.troops.filter((t) => t.side === side && o.ids.includes(t.id))
    let error = ''
    group.forEach((t, i) => {
      if (o.type === 'form') {
        t.form = o.form
        return
      }
      if (o.type === 'stop') {
        t.path = []
        return
      }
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
  private bot() {
    const period = [2200, 1400, 850][this.config.difficulty]
    if (this.tick % 10 === 0) {
      for (const t of this.troops) {
        if (!t.side || t.path.length) continue
        if (
          t.x < 1 &&
          !this.troops.some((u) => !u.side && dist(u, t) < 23) &&
          dist(t, this.buildings[0]) > 20
        )
          this.issue(1, { type: 'move', ids: [t.id], at: { x: -58, z: t.z < 0 ? -8 : 8 }, append: false })
      }
    }
    if (this.tick === 120) this.issue(1, { type: 'build', kind: 'mine', at: { x: 81, z: -16 } })
    if (this.tick % Math.floor(period * 0.47) === 0) this.issue(1, { type: 'train' })
    if (this.tick % period === 0) {
      const troops = this.troops.filter((t) => t.side === 1 && t.x > 0)
      this.issue(1, {
        type: 'move',
        ids: troops.slice(0, 3).map((t) => t.id),
        at: { x: -60, z: 0 },
        append: false,
      })
    }
  }
  step() {
    if (this.winner !== -1) return
    this.tick++
    this.bot()
    for (const c of this.queue) {
      const err = this.apply(c)
      if (!c.side && err) this.notice = err
    }
    this.queue = []
    for (const b of this.buildings)
      if (b.progress < 1) b.progress = Math.min(1, b.progress + 1 / 120 + Number.EPSILON)
    for (const side of [0, 1] as const) {
      if (this.tick % 20 === 0) this.income(side).forEach((n, i) => (this.stock[side][i] += n))
      if (this.training[side] && !--this.training[side]) {
        this.spawn(side, 0)
        const t = this.troops.at(-1)!
        const spawnPoints = [47, 39, 55, 31].flatMap((x) =>
          [24, -24, 0, 9, -9, 32, -32].map((z) => ({ x: side ? x : -x, z })),
        )
        const free = spawnPoints.find(
          (p) =>
            this.free(p) &&
            this.troops.every((o) => o === t || Math.abs(o.x - p.x) > 6 || Math.abs(o.z - p.z) > 13),
        )
        if (free) Object.assign(t, free)
      }
    }
    this.shots = this.shots.filter((s) => this.tick - s.tick < 16)
    const hits = new Map<Building | Squad, number>()
    for (const t of this.troops) {
      t.walking = false
      t.aim = undefined
      if (t.reload) t.reload--
      const p = t.path[0]
      const advancing = p && (t.path.at(-1)!.x - t.x) * (t.side ? -1 : 1) > 0
      if (p && !(advancing && this.troops.some((u) => u.side !== t.side && dist(u, t) < 22))) {
        if (!this.free(p)) {
          t.path = route(t, t.path.at(-1)!, (q) => this.free(q))
          continue
        }
        const d = dist(t, p)
        const speed =
          (road(t.z, this.config.map) ? 5 : 3.6) *
          (t.form === 'column' ? 1.25 : t.form === 'square' ? 0.7 : 1)
        const slope = Math.abs(hill(p.x, p.z, this.config.map) - hill(t.x, t.z, this.config.map))
        const f = Math.min(1, (speed * STEP) / (d + 0.001 + slope * 2))
        t.angle = Math.atan2(p.x - t.x, p.z - t.z)
        t.x += (p.x - t.x) * f
        t.z += (p.z - t.z) * f
        t.walking = true
        if (f === 1) t.path.shift()
        continue
      }
      let enemy: Squad | Building | undefined,
        range = 23
      for (const u of this.troops)
        if (u.side !== t.side && dist(u, t) < range) {
          enemy = u
          range = dist(u, t)
        }
      if (!enemy)
        for (const u of this.buildings)
          if (u.hp > 0 && u.side !== t.side && dist(u, t) < range) {
            enemy = u
            range = dist(u, t)
          }
      if (enemy) {
        t.angle = Math.atan2(enemy.x - t.x, enemy.z - t.z)
        t.aim = enemy
        if (!t.reload) {
          const n = Math.ceil(t.hp / 10)
          const factor = t.form === 'line' ? 1 : t.form === 'square' ? 0.85 : 0.65
          hits.set(enemy, (hits.get(enemy) ?? 0) + Math.ceil(n * factor * 1.6))
          this.shots.push({ from: { x: t.x, z: t.z }, to: { x: enemy.x, z: enemy.z }, tick: this.tick })
          t.reload = 62
        }
      }
    }
    for (const [u, damage] of hits) u.hp = Math.max(0, u.hp - damage)
    this.troops = this.troops.filter((t) => t.hp > 0)
    if (!this.buildings[0].hp) this.winner = 1
    else if (!this.buildings[4].hp) this.winner = 0
  }
}
