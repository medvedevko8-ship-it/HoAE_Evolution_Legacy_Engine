import { Battle, type Settings } from './sim'
import { prices, units, type Order, type Side } from './rules'
export type Seat = { player: string; side: Side; bot: boolean }
type Input = { player: string; seq: number; tick: number; order: Order }

function valid(o: Order) {
  if (!o || typeof o !== 'object') return false
  if (
    'at' in o &&
    o.at &&
    !(
      Number.isFinite(o.at.x) &&
      Number.isFinite(o.at.z) &&
      Math.abs(o.at.x) <= 100 &&
      Math.abs(o.at.z) <= 76
    )
  )
    return false
  if (o.type === 'train') return o.unit === undefined || Object.hasOwn(units, o.unit)
  if (o.type === 'build') return !!o.at && Object.hasOwn(prices, o.kind)
  if (o.type === 'work')
    return (
      Number.isSafeInteger(o.id) &&
      (['idle', 'build', 'repair'].includes(String(o.job)) || Number.isInteger(o.job)) &&
      (o.site === undefined || Number.isSafeInteger(o.site))
    )
  if (!Array.isArray(o.ids) || o.ids.length > 18 || !o.ids.every(Number.isSafeInteger)) return false
  switch (o.type) {
    case 'move':
      return !!o.at && typeof o.append === 'boolean'
    case 'form':
      return ['line', 'column', 'square'].includes(o.form)
    case 'fire':
      return ['auto', 'hold', 0, 1, 2].includes(o.rank)
    case 'charge':
    case 'retreat':
    case 'stop':
      return true
    default:
      return false
  }
}
// Transport-independent room. The host chooses the roster and authenticates player IDs.
export class Room {
  readonly world: Battle
  private pending: Input[] = []
  private lastSeq = new Map<string, number>()
  readonly roster: Seat[]
  constructor(
    readonly id: string,
    settings: Settings,
    seats: Seat[],
  ) {
    if (
      seats.length < 2 ||
      seats.length > 8 ||
      new Set(seats.map((s) => s.player)).size !== seats.length ||
      !seats.some((s) => s.side === 0) ||
      !seats.some((s) => s.side === 1)
    )
      throw Error('Неверный состав комнаты')
    this.roster = structuredClone(seats)
    this.world = new Battle({ ...settings, humanOpponent: !seats.some((s) => s.bot && s.side === 1) })
  }
  submit(player: string, seq: number, order: Order) {
    const seat = this.roster.find((s) => s.player === player)
    if (
      !seat ||
      seat.bot ||
      !Number.isSafeInteger(seq) ||
      seq <= (this.lastSeq.get(player) ?? -1) ||
      !valid(order) ||
      this.pending.length >= 128 ||
      this.world.winner !== -1
    )
      return false
    this.lastSeq.set(player, seq)
    this.pending.push({ player, seq, tick: this.world.tick + 1, order: structuredClone(order) })
    return true
  }
  advance() {
    for (const seat of this.roster)
      for (const cmd of this.pending) {
        if (cmd.player === seat.player) this.world.issue(seat.side, cmd.order)
      }
    this.pending = []
    this.world.step()
  }
  snapshot() {
    return structuredClone({ id: this.id, roster: this.roster, world: { ...this.world } })
  }
}
