import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Battle, slots, river, road, route } from '../src/sim'
const make = (map = 0) => new Battle({ map, difficulty: 1, rich: 1 })
function run(b: Battle, n: number) {
  while (n--) b.step()
}
test('initial settlements and per-second resource rates', () => {
  const b = make()
  assert.equal(b.buildings.filter((x) => x.kind === 'town').length, 2)
  const before = b.stock[0].slice()
  run(b, 20)
  assert.deepEqual(
    b.stock[0],
    before.map((v, i) => v + b.income(0)[i]),
  )
})
test('building costs once, takes 120 ticks and generates income', () => {
  const b = make()
  for (let n = 0; n < 2; n++) b.issue(0, { type: 'build', kind: 'mine', at: { x: -81, z: -16 } })
  b.step()
  assert.equal(b.buildings.length, 9)
  assert.equal(b.stock[0][0], 130)
  assert.equal(b.stock[0][1], 110)
  run(b, 118)
  assert.equal(b.income(0)[1], 1)
  b.step()
  assert.equal(b.income(0)[1], 5)
})
test('no building on road, on occupied ground, out of range or without funds', () => {
  const b = make()
  for (const at of [
    { x: -50, z: 1 },
    { x: -62, z: -17 },
    { x: 0, z: 30 },
  ])
    assert(!b.canBuild(0, at))
  b.stock[0].fill(0)
  b.issue(0, { type: 'build', kind: 'farm', at: { x: -81, z: -16 } })
  b.step()
  assert.equal(b.buildings.length, 8)
})
test('queue, stop, ownership and formation geometry', () => {
  const b = make()
  for (const form of ['line', 'column', 'square'] as const) {
    const pos = slots(form)
    assert.equal(new Set(pos.map((v) => v.x.toFixed(2) + ':' + v.z.toFixed(2))).size, 36)
    b.issue(0, { type: 'form', form, ids: [1, 3] })
    b.step()
    assert.equal(b.troops[0].form, form)
    assert.equal(b.troops[2].form, 'line')
  }
  b.issue(0, { type: 'move', at: { x: -30, z: 0 }, ids: [1], append: false })
  b.issue(0, { type: 'move', at: { x: -24, z: 6 }, ids: [1], append: true })
  b.step()
  assert.deepEqual(b.troops[0].path.at(-1), { x: -24, z: 6 })
  assert(b.troops[0].path.some((p) => p.x === -30 && p.z === 0))
  b.issue(0, { type: 'stop', ids: [1] })
  b.step()
  assert.equal(b.troops[0].path.length, 0)
})
test('recruitment uses resources and finishes only once', () => {
  const b = make()
  b.issue(0, { type: 'train' })
  b.issue(0, { type: 'train' })
  run(b, 199)
  assert.equal(b.troops.length, 4)
  b.step()
  assert.equal(b.troops.length, 5)
  assert.equal(b.stock[0][4], 65 - 35 + 10)
})
test('blocked route and no cutting corners', () => {
  assert.deepEqual(
    route({ x: 0, z: 0 }, { x: 2, z: 2 }, (p) => p.x === p.z && p.x >= 0 && p.x <= 2),
    [],
  )
})
test('opposing volleys are simultaneous with cooldown', () => {
  const b = make()
  b.troops = [b.troops[0], b.troops[2]]
  b.troops[1].x = -30
  b.step()
  const hp = b.troops[0].hp
  assert(hp < 360)
  assert.equal(b.troops[1].hp, hp)
  run(b, 61)
  assert.equal(b.troops[0].hp, hp)
  b.step()
  assert(b.troops[0].hp < hp)
})
for (const map of [0, 1]) {
  test('path uses a bridge on map ' + map, () => {
    const b = make(map)
    const path = route({ x: -46, z: -12 }, { x: 46, z: -12 }, (p) => b.free(p))
    assert(path.length > 0)
    assert(path.every((p) => Math.abs(p.x - river(p.z, map)) > 5 || road(p.z, map)))
  })
  test('idle player loses to bot on map ' + map, () => {
    const b = make(map)
    run(b, 5000)
    assert.equal(b.winner, 1)
    const tick = b.tick
    b.step()
    assert.equal(b.tick, tick)
  })
  test('reinforce and take enemy settlement on map ' + map, () => {
    const b = make(map)
    for (let n = 0; n < 4; n++) {
      b.issue(0, { type: 'train' })
      run(b, 201)
    }
    b.issue(0, {
      type: 'move',
      ids: b.troops.filter((t) => !t.side).map((t) => t.id),
      at: { x: 72, z: 0 },
      append: false,
    })
    run(b, 5000)
    assert.equal(b.winner, 0)
  })
}
