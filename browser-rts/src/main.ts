import { units, ranks, type Unit } from './rules'
import { ready } from './economy'
import { Plus, Factory, Warehouse, Wind, Tent, Footprints, ChevronLeft, ChevronRight } from 'lucide'
import '@fontsource/pt-serif/400.css'

import '@fontsource/pt-sans/400.css'
import '@fontsource/pt-sans/700.css'
import './style.css'
import {
  Swords,
  Settings,
  BookOpen,
  Volume2,
  VolumeX,
  Maximize,
  Minimize,
  X,
  Play,
  ArrowLeft,
  Flag,
  Pause,
  House,
  Castle,
  TreePine,
  Mountain,
  Pickaxe,
  Boxes,
  Coins,
  Wheat,
  Hammer,
  ShieldPlus,
  Hand,
  LocateFixed,
  Rows3,
  Columns3,
  SquareDashed,
  Undo2,
  Users,
  createElement,
  type IconNode,
} from 'lucide'
import {
  Battle,
  STEP,
  clamp,
  dist,
  river,
  bridges,
  names,
  prices,
  type Order,
  type Point,
  type Kind,
  type Form,
} from './sim'
import type { Field } from './view'

const app = document.querySelector<HTMLElement>('#app')!
const icon = (i: IconNode) => createElement(i).outerHTML
const el = (id: string) => document.getElementById(id)!
const button = (id: string, i: IconNode, text: string, css = '', title = '') =>
  `<button data-action="${id}" class="${css}" title="${title || text}" aria-label="${title || text}">${icon(i)}${text ? '<span>' + text + '</span>' : ''}</button>`
const storage = {
  get(key: string) {
    try {
      return localStorage.getItem(key)
    } catch {
      return null
    }
  },
  set(key: string, value: string) {
    try {
      localStorage.setItem(key, value)
    } catch {
      /* Storage may be disabled in local files. */
    }
  },
}
const config = { strategy: 0, map: 0, difficulty: 1, rich: 1 }
let quality = Number(storage.get('quality') ?? 1),
  sound = storage.get('sound') !== '0'
let field: Field | undefined, game: Battle | undefined
let mode = 'menu',
  loading = false,
  audio: AudioContext | undefined
function tone(frequency = 370, duration = 0.11) {
  if (!sound || !window.AudioContext) return
  audio ??= new AudioContext()
  const osc = audio.createOscillator(),
    amp = audio.createGain()
  osc.frequency.value = frequency
  osc.type = 'triangle'
  osc.connect(amp)
  amp.connect(audio.destination)
  amp.gain.setValueAtTime(0.13, audio.currentTime)
  amp.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + duration)
  osc.start()
  osc.stop(audio.currentTime + duration)
}
const crest = `<svg class="crest" viewBox="0 0 160 76" fill="currentColor">
${[1, -1]
  .map(
    (s) => `<g transform="translate(80 2) scale(${s} 1)">
<path d="M-12 72Q55 56 48 9Q56 55 -12 74"/>
${Array.from({ length: 10 }, (_, i) => `<g transform="translate(0 13) rotate(${-i * 8.6}) translate(-46 0)"><path d="M0 1 Q-10 -6 -11 -15 Q-2 -10 0 1M1 0Q0 -11 8 -17 Q8 -7 1 0"/></g>`).join('')}</g>`,
  )
  .join('')}
<path d="M49 25L65 37L67 19L78 35L80 12L84 35L96 19L95 37L111 25L102 49H58Z M59 52H101V56H59Z"/>
<circle cx="80" cy="8" r="3"/><circle cx="47" cy="22" r="2"/><circle cx="113" cy="22" r="2"/>
<path d="M80 34l4 7-4 5-4-5Z" fill="#332616"/></svg>`
function front() {
  app.innerHTML = `<div class="art"></div><div class="frame"><i></i><i></i><i></i><i></i></div>
 <section class="front">${crest}<h1>Сталь<small><em>и</em></small>Порох</h1>
 <nav>${button('setup', Swords, 'Новое сражение', 'primary')}${button('help', BookOpen, 'Управление')}${button('settings', Settings, 'Настройки')}</nav></section>
 <div class="edition">ВЕРСИЯ 0.2</div><div id="utilities"></div><div id="overlay"></div>`
  utilities()
  mode = 'menu'
}
function utilities() {
  el('utilities').innerHTML =
    button('sound', sound ? Volume2 : VolumeX, '', 'round', sound ? 'Выключить звук' : 'Включить звук') +
    button('full', document.fullscreenElement ? Minimize : Maximize, '', 'round', 'Полный экран')
}
document.onfullscreenchange = () => {
  if (!game) utilities()
}
function options(k: string, title: string, labels: string[], values: number[], active: number) {
  return (
    '<label>' +
    title +
    '</label><div class="options">' +
    labels
      .map(
        (v, i) =>
          `<button class="${values[i] === active ? 'active' : ''}" data-action="opt:${k}:${values[i]}">${v}</button>`,
      )
      .join('') +
    '</div>'
  )
}
function modal(title: string, html: string, close = true) {
  el('overlay').innerHTML =
    `<div class="veil"><section class="window panel">${close ? button('back', X, '', 'close', 'Закрыть') : ''}<h2>${title}</h2><div class="rule">◆</div>${html}</section></div>`
}
function dialog(which: string) {
  mode = which
  if (which === 'setup')
    modal(
      'Новое сражение',
      '<div class="sides"><b>⚑　Вы</b><span>против</span><b>⚑　Компьютер</b></div>' +
        options('map', 'Карта', ['Три моста', 'Речные холмы'], [0, 1], config.map) +
        options(
          'difficulty',
          'Сложность противника',
          ['Новичок', 'Офицер', 'Генерал'],
          [0, 1, 2],
          config.difficulty,
        ) +
        options('strategy', 'Стратегия ИИ', ['Баланс', 'Натиск', 'Оборона'], [0, 1, 2], config.strategy) +
        options('rich', 'Начальные ресурсы', ['Мало', 'Обычно', 'Много'], [0.5, 1, 2], config.rich) +
        '<p>Разрушьте ратушу противника и защитите свою. При наступлении отряды останавливаются и стреляют автоматически.</p>' +
        button('start', Swords, 'Начать сражение', 'primary'),
    )
  if (which === 'settings')
    modal(
      'Настройки',
      options('quality', 'Качество графики', ['Низкое', 'Среднее', 'Высокое'], [0, 1, 2], quality) +
        options('sound', 'Звуковые эффекты', ['Выкл.', 'Вкл.'], [0, 1], Number(sound)) +
        '<p>Настройки сохраняются в этом браузере.</p>' +
        button('back', ArrowLeft, 'Готово', 'primary'),
    )
  if (which === 'help')
    modal(
      'Управление',
      [
        ['ЛКМ / рамка', 'Выбрать отряд или несколько'],
        ['ПКМ', 'Идти к цели, по пути атаковать'],
        ['Shift + ПКМ', 'Добавить точку маршрута'],
        ['1 / 2 / 3', 'Линия, колонна, каре'],
        ['Огонь', 'Ожидание → залп I, II или III шеренги. Авто возвращает свободный огонь.'],
        ['Штыки', 'Сближение с ближайшим противником'],
        ['Рабочие', 'Выберите крестьянина и задачу. ПКМ по зданию — стройка или ремонт.'],
        ['Пробел', 'Остановить отряд'],
        ['WASD / стрелки', 'Перемещать камеру'],
        ['Q / E / колесо', 'Повернуть / изменить масштаб'],
        ['ЛКМ на мини-карте', 'Перейти к точке'],
        ['Esc', 'Отменить стройку или открыть паузу'],
      ]
        .map(([a, b]) => '<div class="key"><b>' + a + '</b>' + b + '</div>')
        .join('') +
        '<p>Добыча идёт автоматически. Стройте здания рядом с ратушей, набирайте пехоту и ведите её через мосты к красной ратуше.</p>' +
        button('back', ArrowLeft, 'Назад', 'primary'),
    )
  if (which === 'pause')
    modal(
      'Пауза',
      button('back', Play, 'Продолжить', 'primary') +
        button('help', BookOpen, 'Управление') +
        button('home', House, 'В главное меню'),
    )
}
function back() {
  if (mode === 'help' && game) {
    dialog('pause')
    return
  }
  el('overlay').replaceChildren()
  mode = game ? 'play' : 'menu'
}
front()
const resources = ['Дерево', 'Камень', 'Железо', 'Уголь', 'Золото', 'Продовольствие']
const forms: Form[] = ['line', 'column', 'square']
const formNames = ['Линия', 'Колонна', 'Каре']
const buildKinds = ['farm', 'mill', 'mine', 'barracks', 'stable', 'foundry', 'windmill', 'store'] as const
const descriptions = [
  '+8 еды/с',
  '+7 дерева/с',
  'Камень и руда',
  'Набор пехоты',
  'Кавалерия',
  'Артиллерия',
  '+5 еды/с',
  '+1 каждого ресурса/с',
]
let drawer = ''
let worker = 0
const menuUnits = Object.keys(units) as Unit[]
const resourcesIcon = [TreePine, Mountain, Pickaxe, Boxes, Coins, Wheat]
let selection: number[] = [],
  place: Exclude<Kind, 'town'> | undefined,
  buildingMenu = false
let mouse: Point = { x: 0, z: 0 },
  down: Point | undefined
let frame = 0,
  last = 0,
  acc = 0,
  noticeUntil = 0,
  commandKey = ''
const keys = new Set<string>()
function notify(str: string) {
  el('notice').textContent = str
  noticeUntil = performance.now() + 3200
}
async function start() {
  if (loading) return
  loading = true
  modal('Подготовка поля боя', '<p>Разворачиваем войска…</p>', false)
  try {
    const { Field } = await import('./view')
    const b = new Battle({ ...config, strategy: (['balanced', 'rush', 'guard'] as const)[config.strategy] })
    field = new Field(b, quality)
    game = b
    selection = [1]
    drawer = ''
    worker = 0
    buildingMenu = false
    place = undefined
    down = undefined
    commandKey = ''
    app.innerHTML = `<div id="labels"></div><div id="rect"></div>
  <div class="bar panel"><div class="stocks">${[TreePine, Mountain, Pickaxe, Boxes, Coins, Wheat].map((i, n) => `<div title="${resources[n]}">${icon(i)}<strong id="r${n}"></strong><small id="g${n}"></small></div>`).join('')}</div>
  <span id="time"></span>${button('pause', Pause, '', 'round', 'Пауза (Esc)')}</div>
  <div id="mission">Уничтожьте вражескую ратушу</div>
  <div class="radar panel"><canvas id="map" width="300" height="228"></canvas></div>
  <div id="commands" class="panel"></div><div id="drawer" class="panel"></div><div id="queue"></div>
  <div id="side">${button('base', LocateFixed, '', 'round', 'К ратуше')}${button('select', Users, '', 'round', 'Выбрать все отряды')}${button('workers', Footprints, 'Рабочие')}${button('recruit', ShieldPlus, 'Армия')}${button('build', Hammer, 'Строить', 'primary')}</div>
  <div id="notice"></div><div id="overlay"></div>`
    app.prepend(field.renderer.domElement)
    bindCanvas(field.renderer.domElement)
    back()
    last = performance.now()
    acc = 0
    frame = requestAnimationFrame(loop)
  } catch (e) {
    console.error(e)
    game = undefined
    if (!document.getElementById('overlay')) front()
    modal(
      'Ошибка запуска',
      '<p>Для игры нужен браузер с поддержкой WebGL 2 и включённым аппаратным ускорением.</p>',
    )
  } finally {
    loading = false
  }
}
function issue(o: Order) {
  game?.issue(0, o)
}
function cancel() {
  drawer = ''
  place = undefined
  buildingMenu = false
}
function activate(a: string) {
  if (loading) return
  tone()
  const [, k, v] = a.split(':')
  if (a.startsWith('opt:')) {
    if (k === 'quality') {
      quality = +v
      storage.set(k, v)
    } else if (k === 'sound') {
      sound = !!+v
      storage.set(k, v)
      utilities()
    } else config[k as keyof typeof config] = +v
    dialog(mode)
    return
  }
  if (a === 'sound') {
    sound = !sound
    storage.set('sound', String(+sound))
    utilities()
    if (sound) tone()
    return
  }
  if (a === 'full') {
    if (document.fullscreenElement) document.exitFullscreen()
    else document.documentElement.requestFullscreen().catch(() => {})
    return
  }
  if (a === 'back') {
    back()
    return
  }
  if (a === 'home') {
    cancelAnimationFrame(frame)
    field?.dispose()
    game = undefined
    field = undefined
    front()
    return
  }
  if (a === 'start') {
    void start()
    return
  }
  if (['pause', 'setup', 'help', 'settings'].includes(a)) {
    keys.clear()
    down = undefined
    if (game) el('rect').style.display = 'none'
    dialog(a)
    return
  }
  if (!game || !field || mode !== 'play') return
  if (a === 'recruit' || a === 'workers') {
    const prior = drawer
    cancel()
    drawer = prior === a ? '' : a
    return
  }
  if (a === 'prev' || a === 'next') {
    const n = game.workers.filter((w) => !w.side).length
    worker = (worker + (a === 'next' ? 1 : -1) + n) % n
    return
  }
  if (a.startsWith('hire:')) issue({ type: 'train', unit: k as Unit })
  if (a.startsWith('work:')) {
    const id = game.workers.filter((w) => !w.side)[worker].id
    issue({ type: 'work', id, job: k === 'idle' ? 'idle' : +k })
  }
  if (a.startsWith('rank:'))
    issue({ type: 'fire', ids: selection, rank: k === 'auto' || k === 'hold' ? k : (+k as 0 | 1 | 2) })
  if (a === 'charge' || a === 'retreat') issue({ type: a, ids: selection })
  if (a === 'base') {
    field.center = { x: -66, z: 0 }
    cancel()
  }
  if (a === 'select') {
    selection = game.troops.filter((t) => !t.side).map((t) => t.id)
    cancel()
  }
  if (a === 'build') {
    drawer = ''
    buildingMenu = !buildingMenu
    place = undefined
  }
  if (a === 'cancel') cancel()
  if (a === 'train') issue({ type: 'train' })
  if (a === 'stop') issue({ type: 'stop', ids: selection })
  if (a.startsWith('form:')) issue({ type: 'form', ids: selection, form: forms[+k] })
  if (a.startsWith('place:')) place = buildKinds[+k]
  if (a.startsWith('pick:')) {
    selection = [+k]
    cancel()
  }
}
app.onclick = (e) => {
  const b = (e.target as Element).closest('button')
  if (b?.dataset.action) activate(b.dataset.action)
}
window.onkeydown = (e) => {
  if (loading || mode === 'end') return
  if (e.code === 'Escape') {
    if (mode === 'play') {
      if (buildingMenu || drawer) cancel()
      else activate('pause')
    } else if (mode !== 'menu') back()
    return
  }
  if (mode !== 'play') return
  keys.add(e.code)
  if (e.code === 'Space') {
    e.preventDefault()
    activate('stop')
  }
  if (/^Digit[123]$/.test(e.code)) activate('form:' + Number(+e.code.slice(-1) - 1))
}
window.onkeyup = (e) => keys.delete(e.code)
window.onblur = () => {
  keys.clear()
  down = undefined
  if (mode === 'play') activate('pause')
}
window.onresize = () => field?.resize()
function bindCanvas(c: HTMLCanvasElement) {
  el('map').onpointerdown = (e) => {
    const r = el('map').getBoundingClientRect()
    field!.center = {
      x: (200 * (e.clientX - r.left)) / r.width - 100,
      z: (152 * (e.clientY - r.top)) / r.height - 76,
    }
  }
  el('labels').oncontextmenu = (e) => {
    e.preventDefault()
    if (mode === 'play') cancel()
  }
  c.oncontextmenu = (e) => e.preventDefault()
  c.onwheel = (e) => {
    if (mode === 'play') field!.span = clamp(field!.span * Math.exp(e.deltaY * 0.001), 19, 120)
  }
  c.onpointermove = (e) => {
    mouse = { x: e.clientX, z: e.clientY }
    if (!down) return
    const x = down.x,
      z = down.z
    el('rect').style.cssText =
      `display:block;left:${Math.min(x, mouse.x)}px;top:${Math.min(z, mouse.z)}px;width:${Math.abs(x - mouse.x)}px;height:${Math.abs(z - mouse.z)}px`
  }
  c.onpointerdown = (e) => {
    if (mode !== 'play') return
    const at = field!.pick(e.clientX, e.clientY)
    if (e.button === 2) {
      if (drawer === 'workers') {
        const id = game!.workers.filter((w) => !w.side)[worker].id
        const site = game!.buildings.findIndex((o) => !o.side && o.hp && dist(o, at) < 7)
        if (site >= 0)
          issue({ type: 'work', id, site, job: game!.buildings[site].progress < 1 ? 'build' : 'repair' })
        else issue({ type: 'work', id, job: 'idle', at })
        return
      }
      if (buildingMenu) {
        cancel()
        return
      }
      if (selection.length) issue({ type: 'move', at, ids: selection, append: e.shiftKey })
      else notify('Выберите отряд левой кнопкой мыши')
      return
    }
    if (e.button !== 0) return
    if (place) {
      if (!game!.canBuild(0, at)) {
        notify('Поставьте здание на свободной земле рядом с ратушей')
        return
      }
      issue({ type: 'build', kind: place, at })
      cancel()
      return
    }
    c.setPointerCapture(e.pointerId)
    down = mouse = { x: e.clientX, z: e.clientY }
  }
  c.onpointerup = (e) => {
    if (!down || e.button !== 0) return
    const a = down,
      b = { x: e.clientX, z: e.clientY }
    down = undefined
    el('rect').style.display = 'none'
    const at = field!.pick(b.x, b.z)
    const click = dist(a, b) < 6
    if (click) {
      const idx = game!.workers.filter((w) => !w.side).findIndex((w) => dist(w, at) < 1.4)
      if (idx !== -1) {
        cancel()
        drawer = 'workers'
        worker = idx
        return
      }
    }
    const picked = game!.troops.filter((t) => {
      const p = field!.project(t, 1)
      return (
        !t.side &&
        (click ? dist(t, at) < 7 : (p.x - a.x) * (p.x - b.x) <= 0 && (p.z - a.z) * (p.z - b.z) <= 0)
      )
    })
    if (click) picked.sort((u, v) => dist(u, at) - dist(v, at)).splice(1)
    selection = picked.map((t) => t.id)
    cancel()
    if (selection.length) tone(460)
    else if (click && game!.buildings.some((o) => !o.side && o.hp && dist(o, at) < 7)) buildingMenu = true
  }
}
function radar(b: Battle, f: Field) {
  const c = (el('map') as HTMLCanvasElement).getContext('2d')!
  c.setTransform(1.5, 0, 0, 1.5, 150, 114)
  c.fillStyle = '#737c4b'
  c.fillRect(-100, -76, 200, 152)
  c.fillStyle = '#486e84'
  for (let i = -76; i <= 76; i++) c.fillRect(river(i, b.config.map) - 5, i, 10, 1.5)
  c.fillStyle = '#af9561'
  for (const z of bridges(b.config.map)) c.fillRect(-100, z - 2, 200, 4)
  for (const p of [...b.buildings, ...b.troops]) {
    if (!p.hp) continue
    c.fillStyle = p.side ? '#ef5d41' : '#76bfff'
    c.strokeStyle = '#18273b'
    c.lineWidth = 1
    c.beginPath()
    if ('kind' in p) c.rect(p.x - 4, p.z - 4, 8, 8)
    else c.arc(p.x, p.z, 3.8, 0, Math.PI * 2)
    c.fill()
    c.stroke()
  }
  c.beginPath()
  for (const [x, y] of [
    [0, 0],
    [1, 0],
    [1, 1],
    [0, 1],
  ]) {
    const p = f.pick(innerWidth * x, innerHeight * y)
    c.lineTo(p.x, p.z)
  }
  c.closePath()
  c.strokeStyle = '#fff7da'
  c.stroke()
}
function ui(b: Battle, f: Field) {
  const rates = b.income(0)
  b.stock[0].forEach((value, i) => {
    el('r' + i).textContent = String(value)
    el('g' + i).textContent = '+' + rates[i]
  })
  const time = Math.floor(b.tick * STEP)
  el('time').textContent = [Math.floor(time / 60), time % 60]
    .map((v) => String(v).padStart(2, '0'))
    .join(':')
  if (b.notice) {
    notify(b.notice)
    b.notice = ''
  }
  el('notice').classList.toggle('show', performance.now() < noticeUntil)
  const live = b.troops.filter((t) => selection.includes(t.id))
  selection = live.map((t) => t.id)
  const count = live.reduce((s, t) => s + Math.ceil(t.hp / 10), 0)
  const training = Math.ceil(b.training[0] * STEP)
  const q = b.production[0]
  el('queue').textContent = q.length
    ? 'Набор · ' + training + ' с   ' + q.map((k) => units[k].name).join(' → ')
    : ''
  const crew = b.workers.filter((w) => !w.side)
  const w = crew[worker]
  const orderState = [
    w.job,
    w.arrived,
    worker,
    crew.length,
    q.join(),
    b.buildings.filter((o) => !o.side && o.progress === 1 && o.hp).length,
  ]
  const key = [
    drawer,
    buildingMenu,
    place,
    selection.join(','),
    count,
    live.map((t) => [t.form, t.manual]),
    training,
    ...orderState,
  ].join('/')
  if (key !== commandKey) {
    commandKey = key
    const head = (a: string, d: string) =>
      '<div class="summary"><b>' + a + '</b><small>' + d + '</small></div>'
    const train = button(
      'train',
      ShieldPlus,
      training ? 'Набор · ' + training + ' с' : 'Нанять',
      '',
      '36 пехотинцев за 100 еды, 35 золота, 20 железа и 15 угля',
    )
    const close = button('cancel', X, '', 'close', 'Закрыть')
    const d = el('drawer')
    const action = (a: string, text: string, active = false) =>
      '<button data-action="' + a + '" class="' + (active ? 'active' : '') + '">' + text + '</button>'
    if (drawer === 'recruit') {
      d.innerHTML =
        close +
        '<h3>Набор войск</h3>' +
        menuUnits
          .map((k) => {
            const u = units[k],
              cost = u.cost
                .map((n, i) => (n ? n + ' ' + ['дер.', 'кам.', 'жел.', 'уг.', 'зол.', 'еды'][i] : ''))
                .filter(Boolean)
                .join(' · ')
            return (
              '<button data-action="hire:' +
              k +
              '" title="' +
              u.role +
              '"><b>' +
              u.name +
              ' × ' +
              u.size +
              '</b><small>' +
              (ready(b, 0, k) ? cost : 'Нужно здание «' + names[u.site] + '»') +
              '</small></button>'
            )
          })
          .join('')
    } else if (drawer === 'workers') {
      const job =
        typeof w.job === 'number'
          ? resources[w.job]
          : { idle: 'Свободен', build: 'Стройка', repair: 'Ремонт' }[w.job]
      d.innerHTML =
        close +
        '<h3>Крестьяне</h3><div class="turn">' +
        button('prev', ChevronLeft, '', '', 'Предыдущий') +
        '<b>№ ' +
        (worker + 1) +
        ' / ' +
        crew.length +
        ' · ' +
        (w.arrived ? job : 'В пути') +
        '</b>' +
        button('next', ChevronRight, '', '', 'Следующий') +
        '</div><p>Добыча приносит +2 в секунду. ПКМ по зданию — стройка или ремонт, по земле — перейти.</p><div class="tasks">' +
        resources
          .map((r, i) => button('work:' + i, resourcesIcon[i], r, w.job === i ? 'active' : ''))
          .join('') +
        button('work:idle', Hand, 'Отдых') +
        button('hire:worker', Plus, 'Нанять · 35 еды') +
        '</div>'
    } else if (buildingMenu && !place) {
      d.innerHTML =
        close +
        '<h3>Строительство</h3>' +
        buildKinds
          .map((k, i) =>
            button(
              'place:' + i,
              [Wheat, TreePine, Pickaxe, Castle, Tent, Factory, Wind, Warehouse][i],
              names[k] + '<small>' + prices[k][0] + ' дерева · ' + prices[k][1] + ' камня</small>',
              '',
              descriptions[i],
            ),
          )
          .join('')
    } else d.replaceChildren()
    const title =
      live.length === 1
        ? units[live[0].arm].name
        : live.every((t) => t.arm === 'line')
          ? 'Пехота'
          : 'Войска'
    const basic =
      head(title + ' · ' + count, '<span id="condition"></span>') +
      forms
        .map((form, i) =>
          button(
            'form:' + i,
            [Rows3, Columns3, SquareDashed][i],
            formNames[i],
            live.every((t) => t.form === form) ? 'active' : '',
          ),
        )
        .join('') +
      button('stop', Hand, 'Стоп') +
      train
    const fire =
      action(
        'rank:auto',
        'Авто',
        live.every((t) => !t.manual),
      ) +
      action(
        'rank:hold',
        'Ждать',
        live.every((t) => t.manual),
      ) +
      ['I', 'II', 'III']
        .map((r, i) => action('rank:' + i, 'Залп ' + r + ' <span id="rank' + i + '"></span>'))
        .join('')
    el('commands').innerHTML = place
      ? head(names[place], 'ЛКМ — поставить, ПКМ — отменить') + button('cancel', X, 'Отмена')
      : live.length
        ? '<div><div class="formation">' +
          basic +
          '</div><div class="fire">' +
          fire +
          action('charge', 'Штыки') +
          action('retreat', 'Отход') +
          '</div></div>'
        : head('Поселение', 'ЛКМ или рамка — выбор войск') + button('select', Users, 'Все отряды') + train
  }
  if (live.length && !place) {
    const min = (k: 'morale' | 'stamina') => Math.round(Math.min(...live.map((t) => t[k])))
    el('condition').textContent = live.some((t) => t.panic)
      ? 'Паника · отход'
      : 'Дух ' + min('morale') + ' · Силы ' + min('stamina')
    for (let rank = 0; rank < 3; rank++) {
      let total = 0,
        n = 0
      for (const t of live)
        if (units[t.arm].range)
          for (const [i, m] of t.men.entries()) {
            if (Math.floor(i / ranks(t)) === rank) {
              total++
              if (m.ready <= b.tick) n++
            }
          }
      el('rank' + rank).textContent = n + '/' + total
    }
  }
  f.workerId = drawer === 'workers' ? w.id : -1
  const labels = el('labels')
  for (const t of [...b.troops, ...b.buildings]) {
    if (!t.hp) continue
    const squad = 'id' in t
    if (!squad && t.progress === 1 && t.hp === 250) continue
    const id = squad ? 'unit' + t.id : 'house' + b.buildings.indexOf(t)
    const p = f.project(t, squad ? 3.9 : t.kind === 'town' ? 13 : 7)
    let tag = document.getElementById(id)
    if (!tag) {
      tag = document.createElement('div')
      tag.id = id
      labels.append(tag)
      if (squad && !t.side) tag.onclick = () => activate('pick:' + t.id)
    }
    tag.dataset.used = '1'
    tag.className =
      'tag ' +
      (t.side ? 'red' : 'blue') +
      (squad && selection.includes(t.id) ? ' chosen' : '') +
      (squad && !t.side ? ' pick' : '')
    tag.style.transform =
      'translate(-50%,-50%) translate(' + Math.round(p.x) + 'px,' + Math.round(p.z) + 'px)'
    const text = squad
      ? (t.panic ? '! ' : t.arm === 'line' ? '⚑ ' : units[t.arm].name + ' ') + Math.ceil(t.hp / 10)
      : t.progress < 1
        ? Math.floor(t.progress * 100) + '%'
        : names[t.kind] + ' · ' + t.hp
    if (tag.textContent !== text) tag.textContent = text
  }
  for (const tag of Array.from(labels.children) as HTMLElement[]) {
    if (!tag.dataset.used) tag.remove()
    else delete tag.dataset.used
  }
  radar(b, f)
}
function loop(now: number) {
  if (!field || !game) return
  frame = requestAnimationFrame(loop)
  if (mode !== 'play') {
    last = now
    return
  }
  const dt = Math.min(0.5, (now - last) / 1000)
  last = now
  acc += dt
  const held = (...keysToCheck: string[]) => Number(keysToCheck.some((k) => keys.has(k)))
  const speed = field.span * Math.min(0.12, dt) * 0.74
  field.yaw += (held('KeyE') - held('KeyQ')) * dt * 1.35
  field.pan(
    (held('KeyD', 'ArrowRight') - held('KeyA', 'ArrowLeft')) * speed,
    (held('KeyS', 'ArrowDown') - held('KeyW', 'ArrowUp')) * speed,
  )
  const tick = game.tick
  while (acc >= STEP) {
    game.step()
    acc -= STEP
  }
  if (game.shots.some((s) => s.tick > tick)) tone(68, 0.36)
  field.draw(dt, selection, place ? field.pick(mouse.x, mouse.z) : undefined)
  ui(game, field)
  if (game.winner !== -1) {
    mode = 'end'
    modal(
      game.winner ? 'Поражение' : 'Победа',
      '<p>' +
        (game.winner ? 'Ваша ратуша разрушена.' : 'Вражеская ратуша разрушена.') +
        '</p>' +
        button('home', Flag, 'В главное меню', 'primary'),
      false,
    )
  }
}
