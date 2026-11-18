import { describe, expect, it } from 'vitest'
import {
  areas, createTask, currentTasks, editTask, exportRoom, readBackup, sampleRoom, setStatus, shiftDay, undoWindowMs,
  type Area, type Draft, type Room, type Task,
} from '../src/model'
import { projectSeats, readSeatMap, reseat, seatOf, seatRoom, seatsPerArea, type SeatMap, type SeatProjection, type SeatedRoom } from '../src/seating'

const today = '2026-03-10', tomorrow = shiftDay(today, 1)
const desk = (title: string, planDate: string, category: Area = 'study'): Draft => ({title, category, planDate})
const reload = (m: SeatMap): unknown => JSON.parse(JSON.stringify(m))

function build(...drafts: [string, Draft][]): Task[] {
  const tasks: Task[] = []
  drafts.forEach(([id, d], i) => tasks.push(createTask(tasks, d, 1_000 + i, id)))
  return tasks
}
const seats = (p: SeatProjection) => Object.fromEntries(p.seated.map(s => [s.task.id, s.area + ':' + s.seat]))
const overflowIds = (p: SeatProjection) => areas.flatMap(a => p.overflow[a].map(t => t.id))

/** The bug report: two desk tasks for tomorrow, then one for today. */
const reported = () => build(['f1', desk('Later one', tomorrow)], ['f2', desk('Later two', tomorrow)], ['t', desk('Today', today)])

describe('reported bug: due spirit without a seat', () => {
  it('draws today’s single desk task even though future tasks took legacy slots 0 and 1', () => {
    const tasks = reported()
    expect(tasks.map(t => t.slot)).toEqual([0, 1, 2])
    const p = projectSeats(tasks, today, undefined, 5_000)
    expect(seats(p)).toEqual({t: 'study:0'})
    expect(overflowIds(p)).toEqual([])
    expect(p.seated.length).toBe(currentTasks(tasks, today).length)
    expect(seatOf(p, 't')).toEqual({area: 'study', seat: 0})
  })
  it('never gives a seat to a future task', () => {
    const p = projectSeats(reported(), today, {f1: {area: 'study', seat: 0}, f2: {area: 'study', seat: 1}}, 5_000)
    expect(p.seated.map(s => s.task.id)).toEqual(['t'])
  })
})

describe('date change', () => {
  it('keeps the visible spirit in place when future tasks become due', () => {
    const tasks = reported()
    const first = projectSeats(tasks, today, undefined, 5_000)
    const next = projectSeats(tasks, tomorrow, reload(first.assignment), 5_000)
    expect(seats(next)).toEqual({t: 'study:0', f1: 'study:1'})
    expect(next.overflow.study.map(t => t.id)).toEqual(['f2'])
    expect(next.seated.length + overflowIds(next).length).toBe(currentTasks(tasks, tomorrow).length)
  })
  it('does not displace two visible neighbours', () => {
    const tasks = build(['c', desk('Future', tomorrow)], ['a', desk('A', today)], ['b', desk('B', today)])
    const first = projectSeats(tasks, today, undefined, 5_000)
    const firstSeats = seats(first)
    const next = projectSeats(tasks, tomorrow, reload(first.assignment), 5_000)
    expect(seats(next)).toEqual(firstSeats)
    expect(next.overflow.study.map(t => t.id)).toEqual(['c'])
  })
})

describe('complete, undo and reload', () => {
  const pair = () => [...reported().slice(0, 2), ...build(['a', desk('A', today)], ['b', desk('B', today)]).map((t, i) => ({...t, slot: 2 + i}))]

  it('settles A without moving B, and undo returns A to its seat', () => {
    const tasks = pair()
    const start = projectSeats(tasks, today, undefined, 5_000)
    expect(seats(start)).toEqual({a: 'study:0', b: 'study:1'})

    const closed = setStatus(tasks, 'a', 'done', 10_000)
    const during = projectSeats(closed, today, reload(start.assignment), 10_001)
    expect(seats(during)).toEqual({b: 'study:1'})
    expect(seatOf(during, 'a')).toEqual({area: 'study', seat: 0})

    const later = 10_000 + undoWindowMs + 1
    const afterReload = projectSeats(closed, today, reload(during.assignment), later)
    expect(seats(afterReload)).toEqual({b: 'study:1'})
    expect(afterReload.reserved).toEqual([])

    const restored = setStatus(closed, 'a', 'open', later)
    const back = projectSeats(restored, today, reload(afterReload.assignment), later)
    expect(seats(back)).toEqual({a: 'study:0', b: 'study:1'})
    expect(seats(projectSeats(restored, today, reload(back.assignment), later + 1))).toEqual(seats(back))
  })

  it('undo inside the window restores the same seat', () => {
    const tasks = pair()
    const start = projectSeats(tasks, today, undefined, 5_000)
    const closed = setStatus(tasks, 'b', 'cancelled', 10_000)
    const mid = projectSeats(closed, today, reload(start.assignment), 10_500)
    const restored = setStatus(closed, 'b', 'open', 11_000)
    expect(seats(projectSeats(restored, today, reload(mid.assignment), 11_000))).toEqual({a: 'study:0', b: 'study:1'})
  })

  it('reserves the vacated seat during the undo window, then lets overflow use it', () => {
    const tasks = build(['a', desk('A', today)], ['b', desk('B', today)], ['c', desk('C', today)])
    const start = projectSeats(tasks, today, undefined, 5_000)
    expect(seats(start)).toEqual({a: 'study:0', b: 'study:1'})
    expect(start.overflow.study.map(t => t.id)).toEqual(['c'])

    const closed = setStatus(tasks, 'a', 'done', 10_000)
    const during = projectSeats(closed, today, reload(start.assignment), 10_000 + undoWindowMs - 1)
    expect(seats(during)).toEqual({b: 'study:1'})
    expect(during.overflow.study.map(t => t.id)).toEqual(['c'])

    const later = 10_000 + undoWindowMs
    const after = projectSeats(closed, today, reload(during.assignment), later)
    expect(seats(after)).toEqual({c: 'study:0', b: 'study:1'})

    const restored = setStatus(closed, 'a', 'open', later + 1)
    const back = projectSeats(restored, today, reload(after.assignment), later + 1)
    expect(seats(back)).toEqual({c: 'study:0', b: 'study:1'})
    expect(back.overflow.study.map(t => t.id)).toEqual(['a'])
  })
})

describe('capacity and overflow', () => {
  it('draws at most two spirits per area and accounts for every due task once', () => {
    const drafts: [string, Draft][] = []
    areas.forEach((area, ai) => {
      for (let i = 0; i < 2 + ai * 2; i++) drafts.push([`${area}-${i}`, desk(area + i, shiftDay(today, (i % 3) - 1), area)])
    })
    const tasks = build(...drafts)
    let previous: unknown
    for (const day of [shiftDay(today, -1), today, tomorrow]) {
      const p = projectSeats(tasks, day, previous, 5_000)
      previous = reload(p.assignment)
      const due = currentTasks(tasks, day)
      const shown = p.seated.map(s => s.task.id), hidden = overflowIds(p)
      expect([...shown, ...hidden].sort()).toEqual(due.map(t => t.id).sort())
      for (const area of areas) {
        const inArea = p.seated.filter(s => s.area === area)
        expect(inArea.length).toBeLessThanOrEqual(seatsPerArea)
        expect(new Set(inArea.map(s => s.seat)).size).toBe(inArea.length)
        inArea.forEach(s => expect(s.seat).toBeLessThan(seatsPerArea))
        expect(p.overflow[area].length).toBe(due.filter(t => t.category === area).length - inArea.length)
        if (p.overflow[area].length) expect(inArea.length).toBe(seatsPerArea)
      }
    }
  })
})

describe('moving and editing tasks', () => {
  it('a task moved to the future gives up its seat and returns to it on the new day', () => {
    const tasks = build(['a', desk('A', today)], ['b', desk('B', today)])
    const start = projectSeats(tasks, today, undefined, 5_000)
    const moved = editTask(tasks, 'b', desk('B', tomorrow), 6_000)
    const now = projectSeats(moved, today, reload(start.assignment), 6_000)
    expect(seats(now)).toEqual({a: 'study:0'})
    const next = projectSeats(moved, tomorrow, reload(now.assignment), 6_000)
    expect(seats(next)).toEqual({a: 'study:0', b: 'study:1'})
  })
  it('a newcomer may take a seat only remembered by a future task', () => {
    const tasks = build(['a', desk('A', today)], ['b', desk('B', today)])
    const start = projectSeats(tasks, today, undefined, 5_000)
    const moved = editTask(tasks, 'b', desk('B', tomorrow), 6_000)
    const added = [...moved, createTask(moved, desk('C', today), 7_000, 'c')]
    const now = projectSeats(added, today, reload(start.assignment), 7_000)
    expect(seats(now)).toEqual({a: 'study:0', c: 'study:1'})
    const next = projectSeats(added, tomorrow, reload(now.assignment), 7_000)
    expect(seats(next)).toEqual({a: 'study:0', c: 'study:1'})
    expect(next.overflow.study.map(t => t.id)).toEqual(['b'])
  })
  it('changing area moves the spirit to a seat in the new area', () => {
    const tasks = build(['a', desk('A', today)], ['h', desk('H', today, 'home')])
    const start = projectSeats(tasks, today, undefined, 5_000)
    const edited = editTask(tasks, 'a', desk('A', today, 'home'), 6_000)
    const p = projectSeats(edited, today, reload(start.assignment), 6_000)
    expect(seats(p)).toEqual({h: 'home:0', a: 'home:1'})
  })
})

describe('compatibility', () => {
  it('keeps every demo fixture at its original position', () => {
    for (const scene of ['three', 'eight', 'backlog'] as const) {
      const room = sampleRoom(scene, today)
      const p = projectSeats(room.tasks, today, undefined, Date.parse(today + 'T12:00:00Z'))
      expect(overflowIds(p)).toEqual([])
      expect(p.seated).toHaveLength(room.tasks.length)
      for (const s of p.seated) expect(s.seat).toBe(s.task.slot)
    }
  })
  it('works on legacy rooms and ignores malformed stored assignments', () => {
    const tasks = reported()
    expect(readSeatMap({x: {area: 'attic', seat: 0}, y: {area: 'study', seat: 5}, z: null, w: {area: 'study', seat: 0.5}})).toEqual({})
    expect(readSeatMap('nope')).toEqual({})
    for (const junk of [undefined, null, 42, [], {t: {area: 'home', seat: 1}}, {gone: {area: 'study', seat: 0}}]) {
      expect(seats(projectSeats(tasks, today, junk, 5_000))).toEqual({t: 'study:0'})
    }
  })
  it('does not change task IDs, seeds, slots or the backup format', () => {
    const tasks = reported()
    const snapshot = structuredClone(tasks)
    const room = seatRoom<SeatedRoom>({space: 'personal', tasks}, today, 5_000)
    expect(room.tasks).toEqual(snapshot)
    expect(room.seats).toEqual({t: {area: 'study', seat: 0}})
    const backup = exportRoom(room)
    expect(Object.keys(backup).sort()).toEqual(['decor', 'schemaVersion', 'tasks', 'timeZone'])
    expect(readBackup(JSON.parse(JSON.stringify(backup)))).toEqual(snapshot)
  })
  it('seatRoom returns the same object when nothing changed', () => {
    const empty: Room = {space: 'personal', tasks: []}
    expect(seatRoom(empty, today, 5_000)).toBe(empty)
    const seated = seatRoom<SeatedRoom>({space: 'personal', tasks: reported()}, today, 5_000)
    expect(seatRoom(seated, today, 5_000)).toBe(seated)
  })
})

describe('reseat around room edits', () => {
  it.each(['done','cancelled'] as const)('does not reserve a remembered future seat when a %s write crosses midnight', status => {
    const midnight = Date.parse(tomorrow + 'T00:00:00+08:00')
    const original = build(['moved',desk('Moved',today)],['first',desk('First tomorrow',tomorrow)],['second',desk('Second tomorrow',tomorrow)])
    let room = seatRoom<SeatedRoom>({space:'personal',tasks:original},today,midnight-10_000)
    room = reseat(room,today,r=>({...r,tasks:editTask(r.tasks,'moved',desk('Moved',tomorrow),midnight-8_000)}),midnight-8_000)
    expect(room.seats?.moved).toEqual({area:'study',seat:0})

    const saved = reseat(room,tomorrow,r=>({...r,tasks:setStatus(r.tasks,'moved',status,midnight-3_000)}),midnight+1_000,today)
    const projection = projectSeats(saved.tasks,tomorrow,reload(saved.seats!),midnight+1_000)
    expect(projection.reserved).toHaveLength(0)
    expect(projection.seated.map(s=>s.task.id).sort()).toEqual(['first','second'])
    expect(projection.overflow.study).toHaveLength(0)
  })
  it('retains a real farewell and undo seat when an already-visible task closes across midnight',()=>{
    const midnight = Date.parse(tomorrow + 'T00:00:00+08:00')
    const tasks = build(['here',desk('Here',today)],['other',desk('Other',today)],['new',desk('New tomorrow',tomorrow)])
    const room = seatRoom<SeatedRoom>({space:'personal',tasks},today,midnight-5_000)
    const saved = reseat(room,tomorrow,r=>({...r,tasks:setStatus(r.tasks,'here','done',midnight-3_000)}),midnight+1_000,today)
    const projection = projectSeats(saved.tasks,tomorrow,saved.seats,midnight+1_000)
    expect(projection.reserved.map(s=>[s.task.id,s.seat])).toEqual([['here',0]])
    expect(seats(projection)).toEqual({other:'study:1'})
    expect(projection.overflow.study.map(t=>t.id)).toEqual(['new'])
  })
  it('reproduces the bug flow through storage-style edits and keeps seats across a day change', () => {
    let room: SeatedRoom = {space: 'personal', tasks: []}
    const add = (id: string, d: Draft, at: number) => {
      room = reseat(room, today, r => ({...r, tasks: [...r.tasks, createTask(r.tasks, d, at, id)]}), at)
    }
    add('f1', desk('Later one', tomorrow), 1_000)
    add('f2', desk('Later two', tomorrow), 2_000)
    add('t', desk('Today', today), 3_000)
    room = JSON.parse(JSON.stringify(room))
    expect(seats(projectSeats(room.tasks, today, room.seats, 4_000))).toEqual({t: 'study:0'})

    const dayChanged = reseat(room, tomorrow, r => r, 5_000)
    expect(seats(projectSeats(dayChanged.tasks, tomorrow, dayChanged.seats, 5_000))).toEqual({t: 'study:0', f1: 'study:1'})
    expect(reseat(dayChanged, tomorrow, r => r, 5_000)).toBe(dayChanged)
  })
  it('uses the demo day for demo rooms', () => {
    const demo = sampleRoom('three', today)
    const moved = reseat<SeatedRoom>(demo, '2020-01-01', r => r, Date.parse(today + 'T12:00:00Z'))
    expect(Object.keys(moved.seats ?? {}).sort()).toEqual(demo.tasks.map(t => t.id).sort())
  })
})
