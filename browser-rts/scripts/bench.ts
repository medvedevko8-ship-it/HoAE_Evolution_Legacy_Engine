import { Battle } from '../src/sim'
import { Field } from '../src/view'
const sizes = [240, 480, 864, 1200]
function populate(b: Battle, size: number) {
  b.troops = []
  for (const side of [0, 1] as const)
    for (let left = size / 2, i = 0; left > 0; left -= 36, i++) {
      b.spawn(side, -32 + (i % 5) * 16)
      const t = b.troops.at(-1)!
      t.x = (side ? 1 : -1) * (11 + Math.floor(i / 5) * 7)
      t.hp = Math.min(36, left) * 10
      t.men.length = t.hp / 10
      t.path = [{ x: t.x + (side ? 1 : -1) * 1.5, z: t.z }]
    }
}
function battle() {
  return new Battle({ map: 0, difficulty: 1, rich: 1, humanOpponent: true })
}
if (typeof window === 'undefined') {
  for (const size of sizes) {
    const b = battle(),
      ms: number[] = []
    for (let batch = 0; batch < 26; batch++) {
      populate(b, size)
      for (let j = 0; j < 60; j++) {
        const a = performance.now()
        b.step()
        if (batch) ms.push(performance.now() - a)
      }
    }
    ms.sort((a, b) => a - b)
    console.log({ size, p50: ms[750], p95: ms[1425], max: ms.at(-1) })
  }
} else {
  const b = battle(),
    field = new Field(b, 0)
  document.body.appendChild(field.renderer.domElement)
  field.center = { x: 0, z: 0 }
  field.span = 120
  const gl = field.renderer.getContext()
  for (const size of sizes) {
    populate(b, size)
    const ms = []
    for (let j = 0; j < 13; j++) {
      const a = performance.now()
      b.step()
      field.draw(0.05, [])
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4))
      if (j > 2) ms.push(performance.now() - a)
    }
    console.log(
      JSON.stringify({
        size,
        ms,
        triangles: field.renderer.info.render.triangles,
        fps: 10000 / ms.reduce((a, b) => a + b),
      }),
    )
  }
}
