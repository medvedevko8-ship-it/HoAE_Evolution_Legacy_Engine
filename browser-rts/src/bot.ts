import type { Battle } from './sim'
import { dist } from './sim'
import { units, type Unit, type Kind } from './rules'
export function bot(b: Battle) {
  if (b.tick % 10) return
  const strategy = b.config.strategy ?? 'balanced'
  const period =
    [2200, 1400, 850][b.config.difficulty] + (strategy === 'rush' ? -300 : strategy === 'guard' ? 400 : 0)
  const r = b.stock[1]
  const army = b.troops.filter((t) => t.side === 1)
  const invaders = b.troops.filter((t) => !t.side && t.x > 37 && !t.panic)
  const active = army.filter((t) => !t.panic && !t.retiring && t.morale > 35 && t.stamina > 16)
  if (b.tick === 120) b.issue(1, { type: 'build', kind: 'mine', at: { x: 81, z: -16 } })
  if (b.tick === 600 && strategy !== 'balanced')
    b.issue(1, { type: 'build', kind: strategy === 'rush' ? 'stable' : 'foundry', at: { x: 64, z: 31 } })
  if (b.tick % 200 === 0) {
    const damaged = b.buildings.findIndex(
      (o) => o.side === 1 && o.hp > 0 && o.hp < (o.kind === 'town' ? 800 : 250),
    )
    b.workers
      .filter((w) => w.side === 1)
      .forEach((w, i) => {
        if (!i && damaged !== -1) b.issue(1, { type: 'work', id: w.id, job: 'repair', site: damaged })
        else if (w.job === 'idle' || r[4] < 60)
          b.issue(1, { type: 'work', id: w.id, job: r[5] < 120 ? 5 : r[4] < 60 ? 4 : i + 1 })
      })
  }
  if (b.tick % (Math.round(period * 0.047) * 10) === 0) {
    const has = (k: Kind) => b.buildings.some((o) => o.side && o.hp && o.progress === 1 && o.kind === k)
    const unit: Unit = has('foundry')
      ? 'gun'
      : has('stable')
        ? 'horse'
        : army.length > 3
          ? 'grenadier'
          : 'line'
    if (!b.production[1].length)
      b.issue(1, { type: 'train', unit: units[unit].cost.every((v, i) => v <= r[i]) ? unit : 'line' })
  }
  for (const t of army) {
    if (t.retiring || t.panic) continue
    if (t.morale < 32 || t.stamina < 9) {
      b.issue(1, { type: 'retreat', ids: [t.id] })
      continue
    }
    const threat = invaders.find((e) => e.arm === 'horse' && dist(t, e) < 20)
    const form = threat ? 'square' : t.stamina < 38 && t.path.length ? 'column' : 'line'
    if (t.form !== form) b.issue(1, { type: 'form', ids: [t.id], form })
    if (!t.path.length && t.arm === 'horse' && invaders.length && dist(t, invaders[0]) < 25)
      b.issue(1, { type: 'charge', ids: [t.id] })
    else if (
      invaders.length &&
      t.x > 25 &&
      b.tick % 80 === 0 &&
      dist(t, invaders[0]) > units[t.arm].range
    ) {
      b.issue(1, { type: 'move', ids: [t.id], at: { x: invaders[0].x, z: invaders[0].z }, append: false })
    } else if (!t.path.length && t.x < 1 && !t.aim && dist(t, b.buildings[0]) > 20)
      b.issue(1, { type: 'move', ids: [t.id], at: { x: -58, z: t.z < 0 ? -8 : 8 }, append: false })
  }
  if (b.tick % period === 0 && !invaders.length) {
    const reserve = strategy === 'guard' ? 1 : 0
    const attacking = active.filter((t) => t.x > 0).slice(reserve, reserve + (strategy === 'rush' ? 4 : 3))
    if (attacking.length)
      b.issue(1, { type: 'move', ids: attacking.map((t) => t.id), at: { x: -60, z: 0 }, append: false })
  }
}
