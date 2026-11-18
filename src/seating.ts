import {areas, currentTasks, dayForRoom, undoWindowMs, type Area, type Room, type Task} from './model'

/** Number of spirits drawn per area. Everything else due in that area overflows to the ledger. */
export const seatsPerArea = 2

export interface SeatKey { area: Area; seat: number }
/** Room-level display assignment, keyed by task ID. Stored next to `tasks`; never part of a backup. */
export type SeatMap = Record<string, SeatKey>
export type SeatedRoom = Room & { seats?: SeatMap }
export interface SeatedTask { task: Task; area: Area; seat: number }
export interface SeatProjection {
  /** Open tasks due on `day` that are drawn, ordered by area then seat. */
  seated: SeatedTask[]
  /** Closed tasks still inside the undo window, holding their seat for the farewell and for undo. */
  reserved: SeatedTask[]
  /** Open tasks due on `day` that have no seat, per area, oldest plan first. */
  overflow: Record<Area, Task[]>
  /** Assignment to persist. Equal to the input when nothing moved. */
  assignment: SeatMap
}

const seatId = (area: Area, seat: number) => area + ':' + seat
const byPlan = (a: Task, b: Task) =>
  a.planDate < b.planDate ? -1 : a.planDate > b.planDate ? 1 :
  a.createdAt - b.createdAt || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)

/** Validates a stored assignment. Unknown or malformed entries are dropped, never thrown. */
export function readSeatMap(value: unknown): SeatMap {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {}
  const entries: [string, SeatKey][] = []
  for (const [id, key] of Object.entries(value)) {
    if (!key || typeof key !== 'object') continue
    const {area, seat} = key as Partial<SeatKey>
    if (!areas.includes(area as Area) || !Number.isInteger(seat) || (seat as number) < 0 || (seat as number) >= seatsPerArea) continue
    entries.push([id, {area: area as Area, seat: seat as number}])
  }
  return Object.fromEntries(entries)
}

export function sameSeatMap(a: SeatMap, b: SeatMap): boolean {
  const ka = Object.keys(a), kb = Object.keys(b)
  return ka.length === kb.length && ka.every(id => Object.hasOwn(b, id) && b[id].area === a[id].area && b[id].seat === a[id].seat)
}

/**
 * Projects task records into display seats for `day`.
 *
 * 1. Due tasks and tasks closed within the undo window keep their assigned seat.
 * 2. Other assigned tasks (future, or closed earlier) keep their seat only as a preference.
 * 3. Remaining due tasks, oldest plan first, take their preferred seat or legacy `slot` if free,
 *    otherwise the lowest free seat, using a preference-held seat only as a last resort.
 *    Anything left goes to overflow.
 */
export function projectSeats(tasks: readonly Task[], day: string, previous?: unknown, now = Date.now()): SeatProjection {
  const prior = readSeatMap(previous)
  const previousSeats = Object.entries(prior)
  const byId = new Map<string, Task>()
  if (previousSeats.length) {
    for (const task of tasks) {
      if (Object.hasOwn(prior, task.id)) byId.set(task.id, task)
    }
  }
  const due = currentTasks([...tasks], day).sort(byPlan)
  const dueIds = new Set(due.map(t => t.id))
  const inUndoWindow = (t: Task) => t.status !== 'open' && t.planDate <= day && t.closedAt !== null && now - t.closedAt < undoWindowMs

  const kept = new Map<string, SeatKey>()
  const numbers = Array.from({length: seatsPerArea}, (_, index) => index)
  const freeSeats = new Map(areas.map(area => [area, new Set(numbers)]))
  const holder = new Map<string, string>()   // seat -> task ID that only prefers it
  const seated: SeatedTask[] = [], reserved: SeatedTask[] = []
  const occupy = (t: Task, seat: number, list: SeatedTask[]) => {
    const key = seatId(t.category, seat)
    const held = holder.get(key)
    if (held !== undefined) { holder.delete(key); kept.delete(held) }
    freeSeats.get(t.category)!.delete(seat)
    kept.set(t.id, {area: t.category, seat})
    list.push({task: t, area: t.category, seat})
  }

  const claims = previousSeats
    .map(([id, key]) => ({task: byId.get(id), key}))
    .filter((c): c is {task: Task; key: SeatKey} => !!c.task && c.task.category === c.key.area)
    .sort((a, b) => byPlan(a.task, b.task))
  for (const {task, key} of claims) {
    if (!dueIds.has(task.id) && !inUndoWindow(task)) continue
    if (freeSeats.get(key.area)!.has(key.seat)) occupy(task, key.seat, dueIds.has(task.id) ? seated : reserved)
  }
  for (const {task, key} of claims) {
    const s = seatId(key.area, key.seat)
    if (kept.has(task.id) || !freeSeats.get(key.area)!.has(key.seat) || holder.has(s) || dueIds.has(task.id) || inUndoWindow(task)) continue
    holder.set(s, task.id)
    kept.set(task.id, key)
  }
  // Rooms saved before seat assignments existed: a just-closed task keeps its legacy slot for undo.
  for (const t of previous === undefined ? [...tasks].sort(byPlan) : []) {
    if (kept.has(t.id) || !inUndoWindow(t) || t.slot >= seatsPerArea) continue
    const s = seatId(t.category, t.slot)
    if (freeSeats.get(t.category)!.has(t.slot) && !holder.has(s)) occupy(t, t.slot, reserved)
  }

  const overflow = Object.fromEntries(areas.map(a => [a, [] as Task[]])) as Record<Area, Task[]>
  const seatedIds = new Set(seated.map(s => s.task.id))
  const newcomers = due.filter(t => !seatedIds.has(t.id))
  newcomers.forEach((t, i) => {
    const free = freeSeats.get(t.category)!
    if (!free.size) { overflow[t.category].push(t); return }
    const own = Object.hasOwn(prior, t.id) && prior[t.id].area === t.category ? prior[t.id].seat : undefined
    const preferred = own ?? t.slot
    if (free.has(preferred) && !holder.has(seatId(t.category, preferred))) return occupy(t, preferred, seated)
    const later = newcomers.slice(i + 1)
    const rank = (s: number) => holder.has(seatId(t.category, s)) ? 2 : later.some(o => o.category === t.category && o.slot === s) ? 1 : 0
    occupy(t, [...free].reduce((best, s) => rank(s) < rank(best) ? s : best), seated)
  })

  const order = (a: SeatedTask, b: SeatedTask) => areas.indexOf(a.area) - areas.indexOf(b.area) || a.seat - b.seat
  return {
    seated: seated.sort(order),
    reserved: reserved.sort(order),
    overflow,
    assignment: Object.fromEntries([...kept].sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)),
  }
}

/** Seat of a drawn or reserved task, e.g. to position its farewell. */
export function seatOf(projection: SeatProjection, id: string): SeatKey | undefined {
  const hit = projection.seated.find(s => s.task.id === id) ?? projection.reserved.find(s => s.task.id === id)
  return hit && {area: hit.area, seat: hit.seat}
}

/** Returns `room` with an up-to-date assignment, or the same object when nothing changed. */
export function seatRoom<R extends SeatedRoom>(room: R, day: string, now = Date.now()): R {
  const assignment = projectSeats(room.tasks, day, room.seats, now).assignment
  return sameSeatMap(readSeatMap(room.seats), assignment) && (room.seats !== undefined || !Object.keys(assignment).length)
    ? room : {...room, seats: assignment}
}

/**
 * Wraps a room edit so seats are recorded before and after it, inside the same storage transaction.
 * The room is projected for the day the transaction commits. A task can only
 * reserve a seat if it was due on the day its close was requested. IndexedDB
 * may queue that request behind another writer across local midnight.
 */
export function reseat<R extends SeatedRoom>(room: R, realDay: string, edit: (latest: R) => R, now = Date.now(), actionRealDay = realDay): R {
  const priorDay = dayForRoom(room, realDay)
  const before = seatRoom(room, priorDay, now)
  const after = edit(before)
  if (after === before) return before
  // Closing a future task may discard a remembered preference, but cannot turn
  // that preference into an undo reservation when the room rolls past midnight.
  let seats = after.seats
  if (seats && before.tasks !== after.tasks) {
    const actionDay = dayForRoom(room, actionRealDay)
    const futureIds = new Set(before.tasks.filter(t => t.status === 'open' && t.planDate > actionDay).map(t => t.id))
    const closedFuture = after.tasks.filter(t => t.status !== 'open' && futureIds.has(t.id) && Object.hasOwn(seats!, t.id))
    if (closedFuture.length) {
      seats = {...seats}
      for (const task of closedFuture) delete seats[task.id]
    }
  }
  return seatRoom(seats === after.seats ? after : {...after, seats}, dayForRoom(after, realDay), now)
}
