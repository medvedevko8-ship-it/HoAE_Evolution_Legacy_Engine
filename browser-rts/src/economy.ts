import type { Battle } from './sim'
import { dist } from './sim'
import { units, prices, names, type Worker, type Order, type Side, type Unit } from './rules'
export function addWorker(b: Battle, side: Side) {
  const x = side ? 72 : -72
  const z = 5 + b.workers.filter((w) => w.side === side).length * 1.35
  b.workers.push({ x, z, side, id: b.workers.length, job: 'idle', goal: { x, z }, site: -1, arrived: true })
}
export function ready(b: Battle, side: Side, unit: Unit) {
  return b.buildings.some((o) => o.side === side && o.hp && o.progress === 1 && o.kind === units[unit].site)
}
export function economyOrder(
  b: Battle,
  side: Side,
  o: Extract<Order, { type: 'work' | 'build' | 'train' }>,
) {
  const r = b.stock[side]
  if (o.type === 'work') {
    const w = b.workers.find((a) => a.side === side && a.id === o.id)
    if (!w) return 'Нет такого работника'
    const site = o.site ?? -1,
      building = b.buildings[site]
    if (o.job === 'build' || o.job === 'repair') {
      if (!building?.hp || building.side !== side) return 'Выберите свою постройку'
      if (o.job === 'repair' && building.hp >= (building.kind === 'town' ? 800 : 250))
        return 'Ремонт не нужен'
      w.goal = { x: building.x, z: building.z + 4 }
    } else if (typeof o.job === 'number') {
      if (!Number.isInteger(o.job) || o.job < 0 || o.job > 5) return 'Нет такого ресурса'
      const goal =
        b.buildings.find(
          (a) =>
            a.hp && a.side === side && a.kind === (o.job === 0 ? 'mill' : o.job === 5 ? 'farm' : 'mine'),
        ) ?? b.buildings[side * 4]
      w.goal = { x: goal.x + 5, z: goal.z + 2 + (w.id % 4) }
    } else if (o.at) {
      if (!b.free(o.at) || dist(o.at, b.buildings[side * 4]) > 38)
        return 'Выберите свободную землю у своей базы'
      w.goal = { ...o.at }
    } else w.goal = { x: w.x, z: w.z }
    w.job = o.job
    w.site = site
    w.arrived = false
    return ''
  }
  if (o.type === 'build') {
    if (!b.canBuild(side, o.at)) return 'Выберите свободное место рядом с ратушей, вне дороги'
    const [wood, stone] = prices[o.kind]
    if (r[0] < wood || r[1] < stone) return 'Не хватает дерева или камня'
    r[0] -= wood
    r[1] -= stone
    b.buildings.push({ ...o.at, kind: o.kind, side, hp: 250, progress: 0 })
    return ''
  }
  const unit = o.unit ?? 'line',
    spec = units[unit],
    q = b.production[side]
  if (!ready(b, side, unit)) return 'Требуется здание «' + names[spec.site] + '»'
  if (q.length >= 6) return 'Очередь заполнена'
  if (
    unit === 'worker'
      ? b.workers.filter((w) => w.side === side).length + q.filter((u) => u === 'worker').length >= 12
      : b.troops.filter((t) => t.side === side).length + q.filter((u) => u !== 'worker').length >= 18
  )
    return 'Достигнут предел найма'
  if (spec.cost.some((v, i) => r[i] < v)) return 'Не хватает ресурсов'
  spec.cost.forEach((v, i) => (r[i] -= v))
  if (!q.length) b.training[side] = spec.time
  q.push(unit)
  return ''
}
function labor(b: Battle, w: Worker) {
  const d = dist(w, w.goal)
  if (d > 0.22) {
    w.x += ((w.goal.x - w.x) * 0.22) / d
    w.z += ((w.goal.z - w.z) * 0.22) / d
    return
  }
  w.arrived = true
  if (w.job !== 'build' && w.job !== 'repair') return
  const target = b.buildings[w.site]
  const cap = target.kind === 'town' ? 800 : 250
  if (!target.hp || (w.job === 'build' ? target.progress === 1 : target.hp >= cap)) {
    w.job = 'idle'
    return
  }
  if (w.job === 'build') target.progress = Math.min(1, target.progress + 1 / 100)
  else if (b.tick % 10 === 0 && b.stock[w.side][0] > 0) {
    b.stock[w.side][0]--
    target.hp = Math.min(cap, target.hp + 2)
  }
}
export function economy(b: Battle) {
  for (const w of b.workers) labor(b, w)
  for (const house of b.buildings)
    if (house.progress < 1) house.progress = Math.min(1, house.progress + 1 / 120 + Number.EPSILON)
  for (const side of [0, 1] as const) {
    if (b.tick % 20 === 0) b.income(side).forEach((n, i) => (b.stock[side][i] += n))
    const q = b.production[side],
      unit = q[0]
    if (!unit || !ready(b, side, unit) || --b.training[side]) continue
    q.shift()
    b.training[side] = q.length ? units[q[0]].time : 0
    if (unit === 'worker') {
      addWorker(b, side)
      continue
    }
    b.spawn(side, 0, unit)
    const t = b.troops.at(-1)!
    const spawnPoints = [47, 39, 55, 31].flatMap((x) =>
      [24, -24, 0, 9, -9, 32, -32].map((z) => ({ x: side ? x : -x, z })),
    )
    const free = spawnPoints.find(
      (p) =>
        b.free(p) && b.troops.every((o) => o === t || Math.abs(o.x - p.x) > 6 || Math.abs(o.z - p.z) > 13),
    )
    if (free) Object.assign(t, free)
  }
}
