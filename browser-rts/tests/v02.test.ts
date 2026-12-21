import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Battle, flank, units, type Arm } from '../src/sim'
import { Room } from '../src/room'
const options = { map: 0, difficulty: 1, rich: 1, humanOpponent: true }
function duel(x = -30) {
  const b = new Battle(options)
  b.troops = [b.troops[0], b.troops[2]]
  const [a, e] = b.troops
  e.x = x
  e.manual = true
  return { b, a, e }
}
function advance(b: Battle, n: number) {
  while (n--) b.step()
}
test('one rank, individual reload and no automatic second shot', () => {
  const { b, a } = duel()
  a.men[0].ready = 40
  b.issue(0, { type: 'fire', ids: [1], rank: 0 })
  b.step()
  assert.equal(b.shots[0].fired, 11)
  assert.equal(a.men[0].ready, 40)
  assert.equal(a.men[1].ready, 63)
  assert.equal(a.men[12].ready, 0)
  b.issue(0, { type: 'fire', ids: [1], rank: 1 })
  b.step()
  assert.equal(b.shots[1].fired, 12)
  advance(b, 80)
  assert.equal(b.shots.length, 0)
})
test('flank, rear and square', () => {
  const { a } = duel()
  assert.equal(flank(a, { x: -20, z: -8 }), 1)
  assert.equal(flank(a, { x: -47, z: 10 }), 1.32)
  assert.equal(flank(a, { x: -60, z: -8 }), 1.65)
  a.form = 'square'
  assert.equal(flank(a, { x: -60, z: -8 }), 1)
})
test('panic overrides commands until rally', () => {
  const { b, a, e } = duel()
  a.morale = 26
  e.manual = false
  b.step()
  assert(a.panic && a.retiring)
  b.issue(0, { type: 'stop', ids: [1] })
  b.step()
  assert(a.path.length)
  advance(b, 800)
  assert(!a.panic && a.morale >= 48)
})
test('charge, melee, retreat and restoration of saved formation', () => {
  const { b, a, e } = duel(-41)
  a.form = 'column'
  b.issue(0, { type: 'charge', ids: [1] })
  advance(b, 19)
  assert(a.contact && a.hp < 360 && e.hp < 360)
  assert.equal(b.shots.length, 0)
  assert(e.men[0].life < 10 && e.men.at(-1)!.life === 10)
  b.issue(1, { type: 'retreat', ids: [e.id] })
  advance(b, 30)
  assert(!a.contact)
  assert.equal(a.form, 'column')
})
test('roads cost less stamina and accelerate movement, rest restores it', () => {
  const b = new Battle(options)
  const [a, c] = b.troops
  a.z = 0
  for (const t of [a, c]) b.issue(0, { type: 'move', ids: [t.id], at: { x: -18, z: t.z }, append: false })
  advance(b, 60)
  assert(a.x > c.x && a.stamina > c.stamina)
  b.issue(0, { type: 'stop', ids: [1, 2] })
  advance(b, 60)
  assert.equal(c.stamina, 100)
})
test('workers gather, accelerate building, repair at a cost', () => {
  const b = new Battle(options)
  b.issue(0, { type: 'work', job: 4, id: 0 })
  advance(b, 50)
  assert.equal(b.income(0)[4], 3)
  b.issue(0, { type: 'build', kind: 'store', at: { x: -90, z: 5 } })
  for (let id = 0; id < 4; id++) b.issue(0, { type: 'work', id, job: 'build', site: 8 })
  advance(b, 105)
  assert.equal(b.buildings[8].progress, 1)
  b.buildings[8].hp = 220
  b.issue(0, { type: 'work', id: 0, job: 'repair', site: 8 })
  const before = b.stock[0][0]
  advance(b, 20)
  assert.equal(b.buildings[8].hp, 224)
  assert.equal(b.stock[0][0], before + b.income(0)[0] - 2)
})
test('queue is FIFO and site requirements apply', () => {
  const b = new Battle({ ...options, rich: 2 })
  b.issue(0, { type: 'train', unit: 'gun' })
  b.issue(0, { type: 'train', unit: 'worker' })
  b.issue(0, { type: 'train', unit: 'officer' })
  advance(b, 80)
  assert.equal(b.workers.length, 9)
  assert.deepEqual(b.production[0], ['officer'])
  advance(b, 120)
  assert.equal(b.troops.at(-1)?.arm, 'officer')
})
test('each arm recruits from its own site with its specified strength', () => {
  for (const key of Object.keys(units).filter((k) => k !== 'worker') as Arm[]) {
    const b = new Battle({ ...options, rich: 3 })
    b.buildings.push({ x: -84, z: -14, hp: 250, side: 0, kind: units[key].site, progress: 1 })
    b.issue(0, { type: 'train', unit: key })
    advance(b, units[key].time)
    assert.equal(b.troops.at(-1)?.men.length, units[key].size)
  }
})
test('room binds commands to members and rejects duplicates and invalid coordinates', () => {
  const room = new Room('test', options, [
    { player: 'a', side: 0, bot: false },
    { player: 'b', side: 1, bot: true },
  ])
  const order = { type: 'form', form: 'square', ids: [1, 3] } as const
  assert(!room.submit('b', 1, { type: 'train' }))
  assert(!room.submit('a', 1, { type: 'move', ids: [1], append: false, at: { x: NaN, z: 1 } }))
  assert(room.submit('a', 1, { ...order, ids: [1, 3] }))
  assert(!room.submit('a', 1, { type: 'train' }))
  room.advance()
  const snap = room.snapshot()
  assert.equal(snap.world.troops[0].form, 'square')
  assert.equal(snap.world.troops[2].form, 'line')
  snap.world.troops.length = 0
  assert.equal(room.world.troops.length, 4)
})
test('commander limits combat shock and banner accelerates recovery', () => {
  const base = duel(),
    supported = duel()
  supported.b.spawn(0, -10, 'officer')
  for (const d of [base, supported]) {
    d.e.manual = false
    d.b.step()
  }
  assert(supported.a.morale > base.a.morale)
  const rest = duel(50)
  rest.a.morale = 50
  advance(rest.b, 90)
  const before = rest.a.morale
  rest.b.spawn(0, -10, 'banner')
  advance(rest.b, 10)
  assert(rest.a.morale - before > 1)
})
test('bot strategies invest in specific facilities and gather supplies', () => {
  for (const [strategy, kind] of [
    ['rush', 'stable'],
    ['guard', 'foundry'],
  ] as const) {
    const b = new Battle({ ...options, strategy, humanOpponent: false })
    advance(b, 750)
    assert(b.buildings.some((o) => o.side === 1 && o.kind === kind && o.progress === 1))
    assert(b.workers.some((w) => w.side === 1 && typeof w.job === 'number'))
  }
})
test('a destroyed site pauses the training queue until rebuilt', () => {
  const b = new Battle(options)
  b.issue(0, { type: 'train' })
  b.step()
  b.buildings[3].hp = 0
  advance(b, 250)
  assert.equal(b.training[0], 199)
  b.issue(0, { type: 'build', kind: 'barracks', at: { x: -62, z: 16 } })
  advance(b, 320)
  assert.equal(b.troops.length, 5)
})
