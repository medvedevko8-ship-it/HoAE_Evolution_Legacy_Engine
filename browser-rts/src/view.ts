import { units, type Unit } from './rules'
import * as T from 'three'
import {
  Battle,
  ground,
  river,
  bridges,
  surface,
  road,
  dist,
  slots,
  clamp,
  type Point,
  type Squad,
} from './sim'
import { tree, soldier, house } from './models'

function random(seed: number) {
  return () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
}
function earth(map: number) {
  const canvas = document.createElement('canvas'),
    s = 1536
  canvas.width = canvas.height = s
  const c = canvas.getContext('2d')!,
    im = c.createImageData(s, s),
    rand = random(492)
  for (let y = 0; y < s; y++)
    for (let i = 0; i < s; i++) {
      const x = (i / s) * 240 - 120,
        z = (y / s) * 192 - 96,
        edge = Math.abs(x - river(z, map))
      const noise =
        rand() * 24 +
        Math.sin(x * 1.7 + z) * 3 +
        Math.sin(z * 0.39 + x * 0.34) * 6 +
        Math.sin(x * 0.29 - z * 0.22) * 8
      const trail = bridges(map).some((k) => Math.abs(k - z) < 3 + rand() * 0.63)
      const field = Math.abs(Math.abs(x) - 62) < 9 && z < -23 && z > -36
      const fallow = Math.abs(Math.abs(x) - 78) < 7 && z > -34 && z < -20
      const shade = field || fallow ? Math.sin(x * 6) * 18 : 0
      const color = trail
        ? [184, 148, 101]
        : edge < 6 + rand()
          ? [145, 133, 91]
          : field
            ? [189, 142, 46]
            : fallow
              ? [126, 88, 56]
              : [100 + Math.cos(x * 0.17 + z * 0.16) * 10, 128, 60]
      for (let k = 0; k < 3; k++) im.data[4 * (y * s + i) + k] = color[k] + noise + shade
      im.data[4 * (y * s + i) + 3] = 255
    }
  c.putImageData(im, 0, 0)
  for (const z of bridges(map))
    for (const d of [-1, 1]) {
      c.strokeStyle = '#66412144'
      c.lineWidth = 2.8
      c.beginPath()
      for (let i = 0; i < s; i += 4) c.lineTo(i, (z + 96 + 1.2 * d) * 8 + Math.sin(i * 0.022) * 1.75)
      c.stroke()
    }
  for (let i = 0; i < 32000; i++) {
    c.fillStyle = rand() < 0.5 ? '#ffde8730' : '#3e432524'
    c.beginPath()
    c.arc(rand() * s, rand() * s, rand() * 3, 0, Math.PI * 2)
    c.fill()
  }
  const texture = new T.CanvasTexture(canvas)
  texture.colorSpace = T.SRGBColorSpace
  texture.anisotropy = 4
  return texture
}
const dummy = new T.Object3D()
function matrix(x: number, y: number, z: number, angle = 0, scale = 1) {
  dummy.position.set(x, y, z)
  dummy.rotation.set(0, angle, 0)
  dummy.scale.setScalar(scale)
  dummy.updateMatrix()
  return dummy.matrix
}
const mat = (color: number) => new T.MeshStandardMaterial({ color, flatShading: true })
const vertexMat = () => new T.MeshStandardMaterial({ vertexColors: true, flatShading: true })
const layouts = { line: slots('line'), column: slots('column'), square: slots('square') }
export class Field {
  scene = new T.Scene()
  camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 600)
  renderer: T.WebGLRenderer
  center = { x: -59, z: 1 }
  span = 59
  yaw = 0.33
  map: number
  buildings: T.Mesh[] = []
  units = new Map<string, T.InstancedMesh>()
  flash = new T.InstancedMesh(
    new T.IcosahedronGeometry(1, 0),
    new T.MeshBasicMaterial({ color: 0xffcb65 }),
    128,
  )
  marks: T.InstancedMesh
  smoke: T.InstancedMesh
  ghost = new T.Mesh(new T.RingGeometry(5.5, 6, 40), new T.MeshBasicMaterial({ side: T.DoubleSide }))
  goal = new T.Mesh(
    new T.RingGeometry(1.6, 1.96, 32),
    new T.MeshBasicMaterial({ color: 0xffe185, side: T.DoubleSide }),
  )
  light = new T.DirectionalLight(0xffefd0, 2.1)
  poses = new Map<number, T.Vector3[]>()
  terrain: T.Mesh
  water: T.Mesh
  workerId = -1
  elapsed = 0
  constructor(
    public battle: Battle,
    public quality: number,
  ) {
    this.renderer = new T.WebGLRenderer({ antialias: quality > 0 })
    this.map = battle.config.map
    const r = this.renderer,
      sc = this.scene
    r.shadowMap.enabled = quality > 0
    r.shadowMap.type = T.PCFShadowMap
    sc.background = new T.Color(0x9dab87)
    sc.add(new T.HemisphereLight(0xfff8eb, 0xb7bdca, 1.63), this.light, this.light.target)
    const ls = this.light.shadow
    this.light.castShadow = true
    ls.mapSize.setScalar(quality === 2 ? 2048 : 1024)
    Object.assign(ls.camera, { left: -67, right: 67, bottom: -67, top: 67, near: 1, far: 240 })
    ls.normalBias = 0.055
    ls.bias = -0.0002
    const g = new T.PlaneGeometry(240, 192, quality ? 240 : 120, quality ? 192 : 96)
    g.rotateX(-Math.PI / 2)
    const pos = g.attributes.position
    for (let i = 0; i < pos.count; i++) pos.setY(i, ground(pos.getX(i), pos.getZ(i), this.map))
    g.computeVertexNormals()
    this.terrain = new T.Mesh(
      g,
      quality
        ? new T.MeshStandardMaterial({ map: earth(this.map) })
        : new T.MeshLambertMaterial({ map: earth(this.map) }),
    )
    this.terrain.receiveShadow = true
    sc.add(this.terrain)
    const wg = new T.PlaneGeometry(240, 192)
    wg.rotateX(-Math.PI / 2)
    this.water = new T.Mesh(wg, new T.MeshPhongMaterial({ color: 0x327c8d, shininess: 30 }))
    this.water.position.y = -0.45
    sc.add(this.water)
    for (const z of bridges(this.map)) {
      const mid = river(z, this.map)
      for (let j = -12; j <= 12; j++) {
        const x = mid + j * 0.69,
          y = Math.max(0.31, ground(x, z, this.map))
        const deck = new T.Mesh(new T.BoxGeometry(0.675, 0.39, 7.6), mat(j % 2 ? 0x93633b : 0xa27b4f))
        deck.position.set(x, y - 0.2, z)
        deck.receiveShadow = true
        sc.add(deck)
        if (j % 3 === 0)
          for (const d of [-1, 1]) {
            const post = new T.Mesh(new T.BoxGeometry(0.38, 2.32, 0.38), mat(0x563c28))
            post.position.set(x, y, z + d * 3.65)
            sc.add(post)
          }
      }
    }
    this.landscape()
    this.flash.frustumCulled = false
    sc.add(this.flash)
    this.marks = new T.InstancedMesh(
      new T.RingGeometry(0.39, 0.5, 16).rotateX(-Math.PI / 2),
      new T.MeshBasicMaterial({ color: 0x89faff }),
      1300,
    )
    this.smoke = new T.InstancedMesh(
      new T.IcosahedronGeometry(1, 1),
      new T.MeshBasicMaterial({ transparent: true, opacity: 0.36, color: 0xffefdb, depthWrite: false }),
      512,
    )
    this.marks.frustumCulled = this.smoke.frustumCulled = false
    this.goal.rotation.x = this.ghost.rotation.x = -Math.PI / 2
    sc.add(this.goal, this.ghost, this.smoke, this.marks)
    this.resize()
  }
  landscape() {
    const rand = random(442 + this.map)
    const scatter = (g: T.BufferGeometry, m: T.Material, points: T.Matrix4[], cast = true) => {
      const mesh = new T.InstancedMesh(g, m, points.length)
      points.forEach((v, i) => mesh.setMatrixAt(i, v))
      mesh.castShadow = cast
      mesh.receiveShadow = cast
      this.scene.add(mesh)
    }
    for (let i = 0; i < 6; i++) {
      const ps = []
      for (let j = 0; j < (this.quality ? 320 : 150); j++) {
        const x = rand() * 214 - 107,
          z = rand() * 164 - 82
        if (road(z, this.map) || Math.abs(x - river(z, this.map)) < 7) continue
        if (Math.abs(x) > 39 && Math.abs(x) < 91 && Math.abs(z) < 38) continue
        if (Math.sin(x * 0.19 + z * 0.09) + Math.cos(z * 0.32 - x * 0.08) < 0.38) continue
        ps.push(matrix(x, ground(x, z, this.map) - 0.12, z, rand() * 6, 0.47 + rand() * 0.86).clone())
      }
      scatter(tree(i), vertexMat(), ps)
      if (this.quality > 0) {
        const shrubs = ps
          .filter((_, k) => k % 3 === 0)
          .map((m) =>
            m
              .clone()
              .multiply(new T.Matrix4().makeTranslation(2, 0.61, 1))
              .scale(new T.Vector3(1, 0.68, 1)),
          )
        scatter(new T.IcosahedronGeometry(1.13), mat(i % 2 ? 0x637b34 : 0x465f29), shrubs)
      }
    }
    const rocks = [],
      grass = [],
      wheat = [],
      shades = []
    for (let j = 0; j < 15000; j++) {
      const x = rand() * 201 - 100,
        z = rand() * 154 - 77
      const d = Math.abs(x - river(z, this.map))
      if (road(z, this.map)) continue
      if (d > 4.1 && d < 6.2)
        rocks.push(matrix(x, ground(x, z, this.map), z, x, 0.14 + rand() * 0.74).clone())
      if (d > 8 && Math.abs(z) > 4)
        grass.push(matrix(x, ground(x, z, this.map) + 0.1, z, z, 0.4 + rand()).clone())
    }
    for (let i = 0; i < (this.quality ? 1700 : 440); i++) {
      const x = (54 + rand() * 16) * (i % 2 ? 1 : -1),
        z = -24 - rand() * 11
      wheat.push(matrix(x, ground(x, z, this.map) + 0.34, z, 0, 0.7 + rand() * 0.6).clone())
    }
    scatter(new T.DodecahedronGeometry(1), mat(0x827a69), rocks)
    if (this.quality > 0) scatter(new T.ConeGeometry(0.12, 0.45, 4), mat(0x879648), grass, false)
    scatter(new T.ConeGeometry(0.105, 1.05, 5), mat(0xe4ae44), wheat, false)
    for (let i = 0; i < (this.quality ? 1500 : 260); i++) {
      const z = rand() * 180 - 90,
        x = river(z, this.map) + rand() * 7.8 - 3.9
      shades.push(matrix(x, -0.426, z, 0, rand()).clone())
    }
    scatter(new T.BoxGeometry(0.072, 0.01, 1.4), mat(0x72b5b8), shades, false)
  }
  resize() {
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, [0.8, 1.2, 1.7][this.quality]))
    this.renderer.setSize(innerWidth, innerHeight)
    this.cameraUpdate()
  }
  cameraUpdate() {
    const c = this.camera,
      w = (this.span * innerWidth) / innerHeight
    c.left = -w / 2
    c.right = w / 2
    c.bottom = -this.span / 2
    c.top = this.span / 2
    c.position.set(this.center.x + Math.sin(this.yaw) * 100, 108, this.center.z + Math.cos(this.yaw) * 100)
    c.lookAt(this.center.x, 0, this.center.z)
    c.updateProjectionMatrix()
    c.updateMatrixWorld()
    this.light.target.position.set(this.center.x, 0, this.center.z)
    this.light.position.set(this.center.x - 57 + 4 * Math.sin(this.elapsed * 0.04), 86, this.center.z + 29)
  }
  pan(x: number, z: number) {
    const c = Math.cos(this.yaw),
      s = Math.sin(this.yaw)
    this.center.x = clamp(this.center.x + c * x + s * z, -90, 90)
    this.center.z = clamp(this.center.z + c * z - s * x, -68, 68)
  }
  project(p: Point, h = 0) {
    const v = new T.Vector3(p.x, surface(p.x, p.z, this.map) + h, p.z).project(this.camera)
    return { x: ((1 + v.x) * innerWidth) / 2, z: ((1 - v.y) * innerHeight) / 2 }
  }
  pick(x: number, y: number) {
    const ray = new T.Raycaster()
    ray.setFromCamera(new T.Vector2((x * 2) / innerWidth - 1, 1 - (y * 2) / innerHeight), this.camera)
    const p = new T.Vector3()
    ray.ray.intersectPlane(new T.Plane(new T.Vector3(0, 1, 0)), p)
    const offset = surface(p.x, p.z, this.map) / ray.ray.direction.y
    p.addScaledVector(ray.ray.direction, offset)
    return { x: p.x, z: p.z }
  }
  private batch(side: number, unit: Unit, pose: number) {
    const key = side + unit + pose
    let mesh = this.units.get(key)
    if (!mesh) {
      mesh = new T.InstancedMesh(
        soldier(side, pose === 5 ? 0 : pose, pose === 5, unit),
        vertexMat(),
        Math.max(32, units[unit].size * 20),
      )
      mesh.count = 0
      mesh.castShadow = true
      mesh.frustumCulled = false
      this.scene.add(mesh)
      this.units.set(key, mesh)
    }
    return mesh
  }
  private drawSquad(t: Squad, selected: boolean, dt: number) {
    const n = Math.ceil(t.hp / 10),
      layout = t.arm === 'line' ? layouts[t.form] : slots(t.form, units[t.arm].size)
    let ps = this.poses.get(t.id)
    if (!ps) this.poses.set(t.id, (ps = []))
    const ca = Math.cos(t.angle),
      sa = Math.sin(t.angle)
    const narrow = Math.abs(t.x - river(t.z, this.map)) < 12 && road(t.z, this.map)
    for (let i = 0; i < n; i++) {
      const slot =
          units[t.arm].size === 1 ? { x: 0, z: 0 } : t.arm === 'gun' ? { x: (i - 1) * 3, z: 0 } : layout[i],
        u = slot.x * (narrow ? 0.41 : t.arm === 'horse' ? 1.5 : 1),
        v =
          t.contact && t.men[i].opponent !== undefined
            ? 1.65 - (i % 2) * 0.7 + Math.sin(i * 12 + this.elapsed * 4) * 0.36
            : slot.z
      const x = t.x + ca * u + sa * v,
        z = t.z - sa * u + ca * v
      const p = (ps[i] ??= new T.Vector3(x, 0, z))
      const d = Math.hypot(p.x - x, p.z - z),
        f = Math.min(1, (dt * 10) / (d + 0.001))
      p.x += (x - p.x) * f
      p.z += (z - p.z) * f
      p.y = surface(p.x, p.z, this.map)
      const man = t.men[i],
        remain = man.ready - this.battle.tick
      const walking = t.walking || d > 0.3
      const pose =
        this.span > 85 || (!this.quality && this.span > 45)
          ? 5
          : t.contact
            ? man.swing - this.battle.tick > 12
              ? 4
              : 0
            : walking
              ? Math.round(Math.sin(this.elapsed * 11 + i))
              : remain > units[t.arm].delay - 6
                ? 2
                : remain > 0
                  ? 3
                  : 0
      const mesh = this.batch(t.side, t.arm, pose)
      const bounce = walking ? 0.066 * Math.abs(Math.sin(this.elapsed * 11 + i)) : 0
      mesh.setMatrixAt(mesh.count++, matrix(p.x, p.y + bounce, p.z, t.angle))
      if (selected) this.marks.setMatrixAt(this.marks.count++, matrix(p.x, p.y + 0.13, p.z))
    }
  }
  draw(dt: number, ids: number[], ghost?: Point) {
    this.elapsed += dt
    this.cameraUpdate()
    this.battle.buildings.forEach((b, i) => {
      let model = this.buildings[i]
      if (!model) {
        model = new T.Mesh(house(b.kind, b.side), vertexMat())
        model.position.set(b.x, ground(b.x, b.z, this.map), b.z)
        model.castShadow = model.receiveShadow = true
        this.scene.add(model)
        this.buildings.push(model)
      }
      model.visible = b.hp > 0
      model.scale.y = 0.1 + 0.9 * b.progress
    })
    for (const m of this.units.values()) m.count = 0
    this.flash.count = 0
    this.marks.count = 0
    for (const w of this.battle.workers) {
      if (this.workerId === w.id)
        this.marks.setMatrixAt(
          this.marks.count++,
          matrix(w.x, ground(w.x, w.z, this.map) + 0.12, w.z, 0, 2.1),
        )
      const mesh = this.batch(w.side, 'worker', w.arrived ? 0 : Math.round(Math.sin(this.elapsed * 12)))
      mesh.setMatrixAt(
        mesh.count++,
        matrix(w.x, ground(w.x, w.z, this.map), w.z, Math.atan2(w.goal.x - w.x, w.goal.z - w.z)),
      )
    }
    this.smoke.count = 0
    this.goal.visible = false
    for (const t of this.battle.troops) {
      const selected = ids.includes(t.id)
      this.drawSquad(t, selected, dt)
      const target = t.path.at(-1)
      if (selected && target) {
        this.goal.visible = true
        this.goal.position.set(target.x, surface(target.x, target.z, this.map) + 0.18, target.z)
      }
    }
    this.ghost.visible = !!ghost
    if (ghost) {
      this.ghost.position.set(ghost.x, ground(ghost.x, ghost.z, this.map) + 0.27, ghost.z)
      this.ghost.material.color.setHex(this.battle.canBuild(0, ghost) ? 0x9cffac : 0xfe4737)
    }
    for (const s of this.battle.shots) {
      const t = (this.battle.tick - s.tick) / 16
      if (t < 0.25 || s.gun) {
        const x = s.from.x + (s.to.x - s.from.x) * t,
          z = s.from.z + (s.to.z - s.from.z) * t
        this.flash.setMatrixAt(
          this.flash.count++,
          matrix(
            x,
            ground(x, z, this.map) + 1.55 + (s.gun ? Math.sin(t * Math.PI) * 5 : 0),
            z,
            0,
            s.gun ? 0.68 : 0.43,
          ),
        )
      }
      for (let i = 0; i < Math.min(7, s.fired); i++) {
        const x = s.from.x + Math.sin(i * 4) * 4 + t * 2,
          z = s.from.z + Math.cos(i * 4) * 4
        this.smoke.setMatrixAt(
          this.smoke.count++,
          matrix(x, ground(x, z, this.map) + 1 + t * 4, z, i, (s.gun ? 1.5 : 0.4) + Math.sin(t * 3.14)),
        )
      }
    }
    for (const m of [...this.units.values(), this.marks, this.smoke, this.flash])
      m.instanceMatrix.needsUpdate = true
    this.renderer.render(this.scene, this.camera)
  }
  dispose() {
    this.scene.traverse((o) => {
      if (o instanceof T.Mesh) {
        o.geometry.dispose()
        o.material.map?.dispose()
        o.material.dispose()
        if (o instanceof T.InstancedMesh) o.dispose()
      }
    })
    this.light.shadow.dispose()
    this.renderer.dispose()
    this.renderer.forceContextLoss()
  }
}
