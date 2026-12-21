import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { Kind, Unit } from './sim'

export const colors = [0x2353ae, 0xb03026]
const wood = 0x68422c,
  white = 0xf8e8c1,
  black = 0x282529,
  gold = 0xfbc45d
// Assemble each reusable model once, then batch copies using instance matrices.
class Parts {
  geometries: T.BufferGeometry[] = []
  add(g: T.BufferGeometry, c: number, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) {
    if (g.index) g = g.toNonIndexed()
    g.deleteAttribute('uv')
    const col = new T.Color(c),
      a = []
    for (let i = 0; i < g.attributes.position.count; i++) a.push(col.r, col.g, col.b)
    g.setAttribute('color', new T.Float32BufferAttribute(a, 3))
    g.rotateX(rx)
    g.rotateY(ry)
    g.rotateZ(rz)
    g.translate(x, y, z)
    this.geometries.push(g)
  }
  box(c: number, x: number, y: number, z: number, w: number, h: number, d: number, rx = 0, ry = 0, rz = 0) {
    this.add(new T.BoxGeometry(w, h, d), c, x, y, z, rx, ry, rz)
  }
  taper(c: number, x: number, y: number, z: number, bottom: number, top: number, h: number, n = 8) {
    this.add(new T.CylinderGeometry(top, bottom, h, n), c, x, y, z)
  }
  ball(c: number, x: number, y: number, z: number, w: number, h: number, d: number, detail = 0) {
    this.add(new T.IcosahedronGeometry(1, detail).scale(w, h, d), c, x, y, z)
  }
  finish() {
    return mergeGeometries(this.geometries)
  }
}
export function soldier(side: number, pose: number, low = false, unit: Unit = 'line') {
  const p = new Parts(),
    blue =
      unit === 'light'
        ? 0x365735
        : unit === 'grenadier'
          ? 0x3e344c
          : unit === 'worker'
            ? 0xbd9261
            : unit === 'officer'
              ? 0x1e2736
              : colors[side]
  if (unit === 'gun') {
    for (const a of [-1, 1]) {
      const rim = new T.TorusGeometry(0.61, 0.092, 5, 16)
      p.add(rim, wood, a * 0.72, 0.68, 0, 0, Math.PI / 2)
      for (let j = 0; j < 4; j++) p.box(wood, a * 0.72, 0.68, 0, 0.085, 1.21, 0.06, j * 0.785)
      p.box(wood, a * 0.27, 0.49, -0.57, 0.21, 0.23, 2.1, -0.38)
    }
    p.add(new T.CylinderGeometry(0.21, 0.29, 2.3, 12), 0xa17737, 0, 1.04, 0.61, 1.46)
    p.add(new T.CylinderGeometry(0.16, 0.16, 0.03, 10), black, 0, 1.17, 1.76, 1.46)
    p.box(black, 0, 0.66, 0, 1.66, 0.14, 0.14)
    return p.finish()
  }
  if (low && ['line', 'light', 'grenadier'].includes(unit)) {
    // Distant troops are only a few pixels high. Omit hidden end caps and accessories.
    for (const a of [-1, 1])
      p.add(new T.CylinderGeometry(0.104, 0.086, 0.81, 4, 1, true), white, a * 0.109, 0.405, 0)
    p.add(new T.CylinderGeometry(0.32, 0.23, 0.69, 5, 1, true), blue, 0, 1.1, 0)
    p.add(new T.OctahedronGeometry(0.2), 0xe5ac76, 0, 1.55, 0)
    p.taper(black, 0, 1.82, 0, 0.165, 0.19, 0.3, 4)
    p.add(new T.CylinderGeometry(0.028, 0.039, 1.64, 3, 1, true), wood, 0.292, 1.55, 0.18, -0.21)
    return p.finish()
  }
  for (const s of [-1, 1]) {
    const a = pose >= 2 ? 0 : s * pose * 0.41
    p.box(white, s * 0.104, 0.57, -a * 0.23, 0.17, 0.48, 0.19, a)
    p.box(black, s * 0.104, 0.21, -a * 0.52, 0.16, 0.37, 0.18, a * 0.65)
    if (!low) p.box(black, s * 0.104, 0.072, -a * 0.61 + 0.04, 0.17, 0.14, 0.27)
  }
  p.taper(blue, 0, 1.08, 0, 0.225, 0.264, 0.64)
  p.taper(white, 0, 0.92, 0, 0.23, 0.23, 0.076)
  p.ball(0xe3aa7a, 0, 1.55, 0, 0.159, 0.195, 0.162, 1)
  p.taper(black, 0, 1.8, 0, 0.16, 0.193, 0.31)
  p.box(black, 0, 1.65, 0.135, 0.32, 0.034, 0.18)
  for (const s of [-1, 1]) {
    p.box(
      blue,
      s * 0.272,
      1.19,
      0.08,
      0.134,
      0.45,
      0.17,
      pose === 4 ? -1.7 : pose === 3 ? -0.95 : pose === 2 ? -1.35 : -0.42,
    )
    if (!low) {
      p.box(gold, s * 0.259, 1.39, 0, 0.15, 0.06, 0.24)
      p.box(white, s * 0.02, 1.167, 0.229, 0.065, 0.58, 0.027, 0, 0, s * 0.63)
      p.ball(0xe6a57d, s * 0.254, 1.06, 0.21, 0.08, 0.09, 0.08)
    }
  }
  if (!low) {
    p.taper(gold, 0, 1.93, 0, 0.196, 0.195, 0.026)
    p.ball(0xd73520, -0.111, 2.035, 0, 0.079, 0.119, 0.076)
    p.box(wood, 0, 1.2, -0.26, 0.34, 0.39, 0.16)
    p.box(white, 0, 1.415, -0.253, 0.42, 0.108, 0.13)
    p.box(0xc43924, 0, 1.41, 0.1, 0.325, 0.075, 0.165)
  }
  if (unit === 'worker') {
    p.taper(wood, 0, 1.77, 0, 0.32, 0.29, 0.07)
    p.box(wood, 0.34, 1, 0.22, 0.07, 1.4, 0.07, 0.45)
    p.box(black, 0.34, 1.57, 0.51, 0.1, 0.18, 0.38)
    return p.finish()
  }
  if (unit === 'grenadier') p.taper(black, 0, 2.03, 0, 0.21, 0.17, 0.37)
  if (unit === 'banner') {
    p.taper(wood, 0.36, 1.95, 0, 0.04, 0.04, 3.8)
    p.box(colors[side], 1.22, 3.24, 0, 1.72, 1.08, 0.04)
    p.box(gold, 1.22, 3.24, 0.03, 0.44, 0.44, 0.04, 0, 0, 0.78)
    return p.finish()
  }
  if (unit === 'officer' || unit === 'horse') {
    p.ball(black, 0, 1.88, 0, 0.38, 0.2, 0.13)
    p.box(gold, 0, 1.96, 0.14, 0.42, 0.055, 0.05)
    p.box(0xdcdad3, 0.32, 1.63, 0.37, 0.045, 1.28, 0.045, pose === 4 ? 1.26 : 0.36)
    if (unit === 'officer') return p.finish()
    const rider = p.finish().translate(0, 0.76, 0)
    p.geometries = []
    p.ball(wood, 0, 1.22, 0, 0.48, 0.56, 1.13, 1)
    p.ball(wood, 0, 1.73, 0.78, 0.28, 0.7, 0.41, 1)
    p.box(wood, 0, 2.04, 1.14, 0.42, 0.4, 0.72, 0.44)
    for (const a of [-1, 1])
      for (const z of [-1, 1]) {
        p.box(wood, a * 0.24, 0.62, z * 0.68, 0.18, 1.16, 0.22, pose < 2 ? a * z * pose * 0.3 : 0)
        p.taper(black, a * 0.24, 0.14, z * 0.68, 0.11, 0.115, 0.24)
      }
    p.box(black, 0, 1, -1.03, 0.15, 1, 0.17, 0.3)
    return mergeGeometries([rider, p.finish()])
  }
  if (pose === 3) {
    p.box(wood, 0.27, 1.31, 0.43, 0.09, 1.8, 0.08, 0.23)
    return p.finish()
  }
  const fire = pose === 2 || pose === 4
  p.box(wood, 0.313, fire ? 1.32 : 1.32, 0.24, 0.082, 0.85, 0.084, fire ? Math.PI / 2 : -0.23)
  p.box(black, 0.313, fire ? 1.32 : 1.97, fire ? 0.88 : 0.09, 0.05, 0.79, 0.05, fire ? Math.PI / 2 : -0.23)
  if (!low)
    p.box(
      0xdad7c8,
      0.313,
      fire ? 1.32 : 2.48,
      fire ? 1.42 : -0.026,
      0.028,
      0.32,
      0.028,
      fire ? Math.PI / 2 : -0.23,
    )
  return p.finish()
}
export function house(kind: Kind, side: number) {
  const p = new Parts(),
    town = kind === 'town',
    farm = kind === 'farm',
    mill = kind === 'mill'
  const roof = town ? 0x435169 : mill ? 0x795133 : farm ? 0xb86737 : 0x9a4930
  const plaster = mill ? 0xbc8455 : town ? 0xf9dfaa : 0xe9c392
  const w = town ? 10 : 7,
    h = town ? 5.4 : 3.3,
    d = town ? 6 : 5
  p.box(0x887f70, 0, 0.03, 0, w + 0.55, 1.1, d + 0.66)
  p.box(plaster, 0, h / 2 + 0.24, 0, w, h - 0.48, d)
  for (const s of [-1, 1]) {
    p.box(wood, 0, h - 0.18, (s * d) / 2, w + 0.33, 0.16, 0.25)
    p.box(wood, (s * w) / 2, h / 2, 0, 0.18, h, d + 0.07)
    for (const z of [-1, 1]) p.box(wood, (s * w) / 2, h / 2, (z * d) / 2, 0.27, h, 0.28)
    for (let i = -1; i <= 1; i++) p.box(0x293133, s * (w / 2 + 0.01), 1.81, i * 1.52, 0.1, 1.14, 0.72)
    for (let i = 0; i < (town ? 2 : 1); i++) {
      const y = 1.63 + i * 2.19
      for (let j = -(town ? 3 : 2); j <= (town ? 3 : 2); j++) {
        if (!i && !j) continue
        const x = j * 1.36
        p.box(wood, x, y, s * (d / 2 + 0.03), 0.9, 1.46, 0.11)
        p.box(0x293641, x, y, s * (d / 2 + 0.1), 0.7, 1.21, 0.06)
        p.box(white, x, y, s * (d / 2 + 0.14), 0.063, 1.2, 0.03)
        p.box(white, x, y + 0.08, s * (d / 2 + 0.14), 0.7, 0.063, 0.03)
        p.box(white, x, y - 0.7, s * (d / 2 + 0.15), 1.02, 0.1, 0.25)
      }
    }
    p.box(wood, 0, 1.33, s * (d / 2 + 0.14), 1.35, 2.27, 0.24)
    for (let i = 0; i < 3; i++)
      p.box(0xb1a491, 0, 0.1 + i * 0.15, s * (d / 2 + 0.82 - i * 0.2), 2.3, 0.28, 0.66)
    const angle = 0.62,
      L = (d / 2 + 0.55) / Math.cos(angle)
    p.box(roof, 0, h + L * 0.29 - 0.35, s * (d / 4 + 0.275), w + 0.85, 0.25, L, -0 + angle * s)
    for (let i = 0; i < 10; i++) {
      const t = i / 10
      p.box(
        town ? 0x536178 : 0x88442b,
        0,
        h + L * 0.58 * (1 - t) - 0.23,
        s * (d / 2 + 0.55) * t,
        w + 0.92,
        0.07,
        0.095,
      )
    }
    const g = new T.Shape()
    g.moveTo(-d / 2, 0)
    g.lineTo(d / 2, 0)
    g.lineTo(0, d * 0.36)
    g.closePath()
    p.add(
      new T.ExtrudeGeometry(g, { depth: 0.08, bevelEnabled: false }),
      plaster,
      (s * w) / 2,
      h - 0.05,
      0,
      0,
      (Math.PI * s) / 2,
    )
  }
  p.box(roof, 0, h + d * 0.36, 0, w + 0.93, 0.22, 0.28)
  p.box(0x944e36, -w * 0.31, h + 1.3, -1, 0.76, 3.55, 0.8)
  p.box(0x644334, -w * 0.31, h + 3.1, -1, 0.94, 0.24, 1)
  if (town) {
    p.box(white, 0, h + 2, 0, 2.5, 3.3, 2.5)
    for (const i of [-1, 1]) {
      p.add(new T.CircleGeometry(0.65, 20), black, 0, h + 2.86, 1.27 * i, 0, i === 1 ? 0 : Math.PI)
      p.box(gold, 0, h + 3, 0.205 * i + 1.08 * i, 0.06, 0.39, 0.03)
      p.box(gold, 0.17, h + 2.83, 1.285 * i, 0.36, 0.06, 0.03)
      for (const a of [-1, 1]) p.taper(white, a * 1.2, 2.7, i * 3.54, 0.21, 0.18, 4.7)
      p.box(white, 0, 5, i * 3.48, 3.67, 0.42, 1.05)
    }
    p.add(new T.ConeGeometry(2.33, 2.7, 4), roof, 0, h + 5, 0, 0, Math.PI / 4)
    p.ball(gold, 0, h + 6.32, 0, 0.26, 0.26, 0.26)
  }
  const fx = town ? 0 : w * 0.34,
    fy = town ? h + 6 : h + 1
  p.taper(wood, fx, fy + 1.7, 0, 0.073, 0.065, 4.2)
  p.box(colors[side], fx + 1.22, fy + 2.98, 0, 2.44, 1.48, 0.08)
  p.box(gold, fx + 1.22, fy + 2.98, 0.06, 0.61, 0.61, 0.075, 0, 0, 0.785)
  p.box(gold, fx + 1.22, fy + 2.25, 0, 2.45, 0.09, 0.12)
  if (mill) {
    for (let i = 0; i < 6; i++)
      p.add(
        new T.CylinderGeometry(0.31, 0.31, 4, 9),
        wood,
        (i % 3) * 0.65 - 2,
        0.39 + Math.floor(i / 3) * 0.56,
        4.1,
        0,
        0,
        Math.PI / 2,
      )
  }
  if (kind === 'barracks') {
    for (const s of [-1, 1]) {
      p.box(colors[side], s * 2.7, 2.4, 2.84, 0.77, 2.1, 0.08)
      p.box(gold, s * 2.7, 2.4, 2.91, 0.37, 0.37, 0.06, 0, 0, 0.785)
      for (let j = 0; j < 4; j++)
        p.box(wood, s * (1.85 + j * 0.5), 0.82, 3.8, 0.086, 1.96, 0.09, 0.13, 0, 0.18 * s)
      p.box(wood, s * 2.62, 1.13, 3.84, 2.1, 0.095, 0.1)
    }
  }
  if (farm) {
    for (const side of [-1, 1]) {
      for (let j = 0; j < 8; j++) {
        p.taper(wood, side * 4.8, 0.46, j * 1.35 - 4.6, 0.083, 0.073, 1.46, 5)
      }
      for (let j = 0; j < 2; j++) p.box(0x986942, side * 4.8, 0.47 + j * 0.45, 0.12, 0.12, 0.125, 9.65)
    }
    for (let i = 0; i < 4; i++) p.taper(0xe8b244, 3 + (i % 2), 1, 3 + Math.floor(i / 2), 0.59, 0.23, 2)
  }
  if (kind === 'stable' || kind === 'store') {
    for (const a of [-1, 1]) {
      p.box(wood, a * 1.52, 1.42, 2.74, 2.93, 2.73, 0.16)
      for (const j of [-1, 1]) p.box(0xab8151, a * 1.52, 1.42, 2.87, 0.15, 3.84, 0.12, 0, 0, j * 0.82)
      if (kind === 'stable') p.taper(0xc39538, a * 3.1, 0.64, 3.9, 0.8, 0.67, 1.28)
      else p.box(0x875733, a * 2, 1, 3.96, 1.46, 1.9, 1.5)
    }
  }
  if (kind === 'foundry') {
    for (const a of [-1, 1]) p.taper(0x884735, a * 2.35, 3.6, -1, 0.78, 0.52, 8)
    p.box(0x362925, 0, 1.4, 2.9, 3.6, 2.9, 0.37)
    p.box(0xf47931, 0, 1.22, 3.1, 2.2, 1.55, 0.14)
  }
  if (kind === 'windmill') {
    p.taper(white, 0, 3.7, 0, 2.6, 1.45, 7.8, 12)
    p.taper(roof, 0, 8.35, 0, 2.1, 0, 2)
    p.box(wood, 0, 6.1, 1.6, 0.24, 0.24, 3.8)
    for (let j = 0; j < 4; j++) {
      const a = (j * Math.PI) / 2 + 0.59
      p.box(wood, 0, 6.1, 3.54, 0.12, 8.6, 0.12, 0, 0, a)
      p.box(white, -Math.sin(a) * 2.78, 6.1 + Math.cos(a) * 2.78, 3.55, 0.78, 2.98, 0.09, 0, 0, a)
    }
  }
  if (kind === 'mine')
    for (let i = 0; i < 7; i++) p.ball(0x666569, (i % 3) - 4, 0.5, 2 + Math.floor(i / 3), 1, 1.2, 1)
  return p.finish()
}
export function tree(i: number) {
  const p = new Parts()
  p.taper(0x62452c, 0, 1.8, 0, 0.28, 0.12, 3.7, 6)
  if (i < 2) {
    for (let j = 0; j < 4; j++)
      p.taper([0x214633, 0x285636, 0x32603f, 0x417045][j], 0, 2 + j * 1.15, 0, 2.05 - j * 0.315, 0, 3.8, 8)
  } else {
    const c = [0x627a31, 0x7d913a, 0x436228, 0x9c932f][i - 2]
    for (let j = 0; j < 6; j++)
      p.ball(c, Math.sin(j * 4) * 1.13, 3.4 + j * 0.44, Math.cos(j * 4), 1.8, 2, 1.7, 0)
  }
  return p.finish()
}
