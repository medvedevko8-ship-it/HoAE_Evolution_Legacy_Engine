import type { Battle } from './sim'
import { dist, hill, road, STEP, clamp } from './sim'
import { units, flank, ranks, type Point, type Squad, type Building } from './rules'
type Target = Squad | Building
type Hit = { damage: number; shock: number; wounds: Map<number, number> }
function march(b: Battle, t: Squad) {
  const p = t.path[0]
  if (!p) return
  if (!b.free(p)) {
    t.path = b.path(t, t.path.at(-1)!)
    return
  }
  const paved = road(t.z, b.config.map)
  const speed =
    (paved ? 5 : 3.6) *
    units[t.arm].speed *
    (t.form === 'column' ? 1.25 : t.form === 'square' ? 0.7 : 1) *
    (t.stamina < 12 ? 0.68 : 1) *
    (t.panic ? 1.35 : 1)
  const slope = Math.abs(hill(p.x, p.z, b.config.map) - hill(t.x, t.z, b.config.map))
  const f = Math.min(1, (speed * STEP) / (dist(t, p) + 0.001 + slope * 2))
  t.angle = Math.atan2(p.x - t.x, p.z - t.z)
  t.x += (p.x - t.x) * f
  t.z += (p.z - t.z) * f
  t.walking = true
  t.stamina = Math.max(0, t.stamina - (paved ? 0.043 : 0.087) * (t.charge ? 1.45 : 1))
  if (t.stamina < 5 && t.morale > 35) t.morale -= 0.05
  if (f === 1) t.path.shift()
}
export function fallBack(b: Battle, t: Squad) {
  t.retiring = true
  t.charge = false
  t.manual = false
  t.rank = undefined
  t.path = b.path(t, { x: t.side ? 88 : -88, z: t.z < 0 ? -6 : 6 })
  if (!t.path.length) t.path = b.path(t, { x: t.side ? 90 : -90, z: 0 })
}
function closest(t: Squad, targets: Target[], range: number) {
  let pick: Target | undefined
  for (const u of targets) {
    if (t.side === u.side || u.hp <= 0) continue
    const d = dist(u, t)
    if (d <= range) {
      range = d
      pick = u
    }
  }
  return pick
}
function support(b: Battle, t: Squad, arm: 'banner' | 'officer') {
  return b.troops.some((u) => u.arm === arm && u.side === t.side && !u.panic && dist(t, u) < 16)
}
function aim(t: Squad, u: Point) {
  const a = Math.atan2(u.x - t.x, u.z - t.z)
  t.angle += clamp(Math.atan2(Math.sin(a - t.angle), Math.cos(a - t.angle)), -0.12, 0.12)
}
// Plan all strikes against the pre-damage state. A fatal counter-volley still lands.
export function fight(b: Battle) {
  const hits = new Map<Target, Hit>()
  const tick = b.tick
  for (const t of b.troops) {
    const stats = units[t.arm]
    const was = t.contact
    t.contact = t.walking = false
    t.aim = undefined
    if (t.regroup) t.regroup--
    if (was) for (const m of t.men) m.opponent = undefined
    const nearest = closest(t, b.troops, Math.max(7, stats.range))
    const enemy = nearest ?? closest(t, b.buildings, Math.max(9, stats.range))
    const distance = enemy ? dist(t, enemy) : Infinity
    const melee = distance <= (nearest ? 4.5 : 9)
    const advancing = t.path.length && (t.path.at(-1)!.x - t.x) * (t.side ? -1 : 1) > 0
    if (t.retiring || t.panic) {
      if (was) t.regroup = 24
      if (t.path.length) march(b, t)
      else {
        t.stamina = Math.min(100, t.stamina + 0.18)
        t.morale = Math.min(100, t.morale + 0.14)
        if (!t.panic || t.morale >= 48) {
          t.retiring = t.panic = false
          t.regroup = 30
        }
      }
      continue
    }
    if (t.path.length && (!advancing || (!melee && (t.charge || !nearest || distance > stats.range - 1)))) {
      if (was) t.regroup = 24
      t.rank = undefined
      march(b, t)
      continue
    }
    if (was && !melee) t.regroup = 24
    if (!enemy || (!melee && distance > stats.range)) {
      t.stamina = Math.min(100, t.stamina + 0.17)
      if (tick - t.lastHit > 80)
        t.morale = Math.min(100, t.morale + (support(b, t, 'banner') ? 0.16 : 0.05))
      t.rank = undefined
      continue
    }
    t.contact = melee
    t.aim = enemy
    if (melee && t.charge) {
      t.charge = false
      t.path = []
    }
    aim(t, enemy)
    if (t.regroup && !melee) {
      t.rank = undefined
      continue
    }
    const fatigue = t.stamina < 15 ? 0.7 : 1
    const strikes: number[] = []
    let damage = 0,
      fired = 0
    for (const [i, soldier] of t.men.entries()) {
      if (melee) {
        if ('arm' in enemy) {
          // Two ranks can engage. Extra attackers wait for a gap in the opposing front.
          const reach = Math.min(enemy.men.length * 2, 2 * ranks(t))
          if (i >= reach) continue
          soldier.opponent = i % enemy.men.length
        }
        if (tick < soldier.swing) continue
        soldier.swing = tick + 20 + (i % 5)
        if (soldier.opponent !== undefined) strikes.push(soldier.opponent)
        damage += stats.melee
      } else {
        if (tick < soldier.ready || (t.manual && Math.floor(i / ranks(t)) !== t.rank)) continue
        soldier.ready = tick + stats.delay
        damage += stats.power
        fired++
      }
    }
    t.rank = undefined
    if (!damage) continue
    t.stamina = Math.max(0, t.stamina - (melee ? 0.36 : 1.9))
    if (fired)
      b.shots.push({
        from: { x: t.x, z: t.z },
        to: { x: enemy.x, z: enemy.z },
        tick,
        gun: t.arm === 'gun',
        fired,
      })
    const bonus = 'arm' in enemy ? flank(enemy, t) : t.arm === 'gun' ? 2 : 1
    const versusHorse = 'arm' in enemy && enemy.form === 'square' && t.arm === 'horse' ? 0.45 : 1
    const hit = hits.get(enemy) ?? { damage: 0, shock: 0, wounds: new Map<number, number>() }
    const amount =
      damage *
      fatigue *
      bonus *
      versusHorse *
      (melee || t.form === 'line' ? 1 : t.form === 'square' ? 0.85 : 0.65)
    if (strikes.length) {
      for (const i of strikes) hit.wounds.set(i, (hit.wounds.get(i) ?? 0) + amount / strikes.length)
    } else hit.damage += amount
    hit.shock += amount * bonus * 0.115
    hits.set(enemy, hit)
  }
  for (const [target, hit] of hits) {
    if (!('arm' in target)) {
      target.hp = Math.max(0, target.hp - Math.ceil(hit.damage))
      continue
    }
    const t = target,
      before = t.men.length
    // Melee hits go to the actual opponent. Volley losses fill gaps from the rear.
    for (const [index, wound] of hit.wounds) {
      const victim = t.men[index]
      victim.life = Math.max(0, victim.life - Math.round(wound))
    }
    let remaining = Math.ceil(hit.damage)
    for (let i = before - 1; i >= 0 && remaining > 0; i--) {
      const man = t.men[i],
        loss = Math.min(remaining, man.life)
      man.life -= loss
      remaining -= loss
    }
    t.men = t.men.filter((m) => m.life > 0)
    const n = t.men.length
    t.hp = t.men.reduce((sum, m) => sum + m.life, 0)
    t.lastHit = tick
    const threshold = units[t.arm].size * 0.7
    const loss = hit.shock + (before - n) * 1.25 + (before >= threshold && n < threshold ? 13 : 0)
    t.morale = Math.max(0, t.morale - loss * (support(b, t, 'officer') ? 0.65 : 1))
    if (t.hp && t.morale < 25 && !t.panic) {
      t.panic = true
      fallBack(b, t)
      if (!t.side) b.notice = 'Паника! Отряд отходит к поселению'
    }
  }
}
